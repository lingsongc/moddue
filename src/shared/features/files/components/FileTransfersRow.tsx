// The File transfers setting on the Account page: whether uploads wait for Wi‑Fi and downloads on mobile data ask first.
// Only Android can tell Wi‑Fi from mobile data, so the web view doesn't show it.
import { Capacitor } from '@capacitor/core';
import { Wifi } from '@keyline-icons/react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { setTransferPreference, useTransferPreference } from '../../../shell/devicePreferences';
import { ChoiceRow } from '../../account/components/ChoiceRow';
import type { TransferPreference } from '../transfers/connection';

const options: { value: TransferPreference; label: string }[] = [{ value: 'wifi', label: 'Wi‑Fi only' }, { value: 'any', label: 'Any connection' }];

export function FileTransfersRow({ presentation }: { presentation: Presentation }) {
  const preference = useTransferPreference();
  if (!Capacitor.isNativePlatform()) return null;
  return <ChoiceRow icon={<Wifi size={20} />} label="File transfers" options={options} value={preference} onChange={setTransferPreference}
    presentation={presentation} />;
}
