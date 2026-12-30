// Whether a copy to or from My Drive may still go on. Checked before every piece, so cancelling, disconnecting, switching
// account or moving to mobile data stops it partway through a file, not only between files.
import { CancelledError, type DriveJobRun } from './driveJob';
import { StoppedError, type DriveCopyFailure } from './driveMessages';

export type CopyGuardOptions = {
  /** The linked account, or null without one. It stays while its access is only being renewed. */
  currentAccount(): string | null;
  /** Why files may not move over the present connection. confirmed: the user agreed to mobile data for this copy. */
  mayTransfer(confirmed: boolean): Promise<DriveCopyFailure | null>;
};

export function createCopyGuard({ currentAccount, mayTransfer }: CopyGuardOptions, run: DriveJobRun, confirmed: boolean) {
  const account = currentAccount();
  const stillAllowed = () => {
    if (run.cancelled()) throw new CancelledError();
    if (account === null || currentAccount() !== account) throw new StoppedError('reconnect');
  };
  return {
    account,
    stillAllowed,
    async beforeTransfer() {
      stillAllowed();
      const reason = await mayTransfer(confirmed);
      if (reason) throw new StoppedError(reason);
      stillAllowed();
    },
  };
}
export type CopyGuard = ReturnType<typeof createCopyGuard>;
