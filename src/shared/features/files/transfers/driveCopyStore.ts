// The app-wide save to and add from Google Drive, sharing one job so only one runs at a time, with the platform's picker.
import { Capacitor } from '@capacitor/core';
import { getLocalTimeZone, today } from '@internationalized/date';
import { showToast } from '../../../components/Toast/toastQueue';
import { transferPreference } from '../../../shell/devicePreferences';
import { createDriveTransport } from '../../../sync/drive/driveTransport';
import { accountConnection } from '../../account/accountConnectionStore';
import { annotationRepository } from '../../pdf/data-access/annotationStore';
import { attachmentContents, attachmentRepository } from '../data-access/attachmentStore';
import { createNativeDrivePicker, createWebDrivePicker } from '../drivePicker';
import { ensureContents } from '../openFile';
import { connectionType, transferAllowed } from './connection';
import type { CopyGuardOptions } from './copyGuard';
import { createDriveActions } from './driveActions';
import { createDriveCopies } from './driveCopies';
import { createDriveImports } from './driveImports';
import { createDriveJob } from './driveJob';
import { createRenewingConnect } from './renewingDrive';

const connect = createRenewingConnect({
  grant: () => accountConnection.grant(),
  reportRejected: accessToken => accountConnection.reportRejected(accessToken),
  reportNoFileAccess: accessToken => accountConnection.reportNoFileAccess(accessToken),
  open: (grant, signal) => createDriveTransport(grant, grant.account.sub, { signal }),
});

// Two tabs saving the same folder would each find a file not there yet and save it twice.
async function oneTab<T>(work: () => Promise<T>): Promise<T | null> {
  return navigator.locks.request('moddue-drive-save', { ifAvailable: true }, async lock => lock ? work() : null);
}

const allowance = async () => transferAllowed(transferPreference(), await connectionType());

const guard: CopyGuardOptions = {
  currentAccount() {
    const state = accountConnection.getState();
    return 'account' in state ? state.account.sub : null;
  },
  async mayTransfer(confirmed) {
    const allowed = await allowance();
    if (allowed === 'offline') return 'offline';
    return allowed === 'ask' && !confirmed ? 'mobile-data' : null;
  },
};

export const driveJob = createDriveJob();
export const driveActions = createDriveActions({
  job: driveJob,
  grant: () => accountConnection.grant(),
  allowFiles: () => accountConnection.allowFiles(),
  online: () => navigator.onLine !== false,
  oneTab,
  allowance,
  picker: Capacitor.isNativePlatform() ? createNativeDrivePicker() : createWebDrivePicker(),
  copies: createDriveCopies({ ...guard, contents: attachmentContents, connect, ensure: ensureContents,
    annotationsOf: id => annotationRepository.list(id),
    async draw({ id }, annotations, { confirmed }) {
      const stored = await attachmentRepository.contents(id, { countsAsOpened: false });
      if (stored.status !== 'ok') return { outcome: 'failed' };
      // Loaded when needed, because it brings the PDF library with it.
      const { copyWithAnnotations } = await import('../../pdf/annotatedPdf');
      const made = await copyWithAnnotations(stored.source, annotations, { form: 'drawn', confirmed });
      // The device moved to mobile data since the save was allowed.
      return made.outcome === 'confirm' ? { outcome: 'no-picture' } : made;
    },
    today: () => today(getLocalTimeZone()).toString() }),
  imports: createDriveImports({ ...guard, connect, add: file => attachmentRepository.add({ id: crypto.randomUUID(), ...file }) }),
  say: showToast,
});
