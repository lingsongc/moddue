// Whether tasks have an Ongoing status on this device. While it is off, ongoing tasks are shown as Pending and keep
// their stored status.
import { devicePreference } from './devicePreference';

const preference = devicePreference<'on' | 'off'>('moddue-ongoing-status', ['on', 'off']);

export const setOngoingStatus = (isOn: boolean) => preference.set(isOn ? 'on' : 'off');
export const useOngoingStatus = () => preference.use() === 'on';
