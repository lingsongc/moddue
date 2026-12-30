// A picture copied in another app. In the Android app the web page can't read one, so the app's own native plugin does.
import { Capacitor, registerPlugin } from '@capacitor/core';

const plugin = registerPlugin<{ read(): Promise<{ data?: string; mimeType?: string }> }>('CopiedPicture');

export const readsCopiedPictures = Capacitor.isNativePlatform();

/** Null when what was copied isn't a picture. */
export async function readCopiedPicture(): Promise<Blob | null> {
  const { data, mimeType } = await plugin.read();
  return data ? new Blob([Uint8Array.from(atob(data), letter => letter.charCodeAt(0))], { type: mimeType }) : null;
}
