// What kind of connection the device has, and whether a file transfer may use it under the File transfers setting. Android
// reports Wi‑Fi or mobile data; the web view can't tell them apart, so it only knows online or offline.
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';

export type ConnectionType = 'wifi' | 'cellular' | 'none' | 'unknown';
export type TransferPreference = 'wifi' | 'any';

export async function connectionType(): Promise<ConnectionType> {
  if (!Capacitor.isNativePlatform()) return navigator.onLine === false ? 'none' : 'unknown';
  const status = await Network.getStatus();
  return status.connected ? status.connectionType : 'none';
}

export function onConnectionChange(listener: (type: ConnectionType) => void): () => void {
  if (!Capacitor.isNativePlatform()) {
    const online = () => listener('unknown');
    const offline = () => listener('none');
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }
  const handle = Network.addListener('networkStatusChange', status => listener(status.connected ? status.connectionType : 'none'));
  return () => { void handle.then(registered => registered.remove()); };
}

// 'ask' means mobile data under Wi‑Fi only: uploads wait for Wi‑Fi, and a download the person started asks first.
export function transferAllowed(preference: TransferPreference, type: ConnectionType): 'yes' | 'ask' | 'offline' {
  if (type === 'none') return 'offline';
  if (type === 'cellular' && preference === 'wifi') return 'ask';
  return 'yes';
}
