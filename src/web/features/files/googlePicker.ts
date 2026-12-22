// Google Picker for the helper window: loads Google's script and shows the picker for the files Moddue can add.
import { attachmentMimeTypes } from '../../../shared/features/files/domain/attachment';
import type { PickOutcome } from '../../../shared/features/files/drivePicker';
import { googleProjectNumber } from '../../../shared/sync/google/credentials';

type PickerData = { action: string; docs?: { id: string }[] };
type View = { setMimeTypes(types: string): View; setMode(mode: string): View };
type Builder = {
  setOAuthToken(token: string): Builder; setAppId(id: string): Builder; addView(view: View): Builder;
  enableFeature(feature: string): Builder; setCallback(callback: (data: PickerData) => void): Builder;
  build(): { setVisible(visible: boolean): void };
};
type PickerApi = {
  PickerBuilder: new () => Builder; DocsView: new () => View;
  DocsViewMode: { LIST: string }; Feature: { MULTISELECT_ENABLED: string }; Action: { PICKED: string; CANCEL: string; ERROR?: string };
};
type Gapi = { load(name: string, options: { callback(): void; onerror(): void }): void };

export function loadGooglePicker(timeoutMs = 20_000): Promise<PickerApi> {
  return new Promise((resolve, reject) => {
    const fail = () => { clearTimeout(timer); reject(new Error('Google Picker did not load')); };
    const timer = setTimeout(fail, timeoutMs);
    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      const page = window as unknown as { gapi?: Gapi; google?: { picker?: PickerApi } };
      if (!page.gapi) { fail(); return; }
      page.gapi.load('picker', { onerror: fail, callback() {
        if (!page.google?.picker) { fail(); return; }
        clearTimeout(timer);
        resolve(page.google.picker);
      } });
    };
    document.head.append(script);
  });
}

export function showGooglePicker(api: PickerApi, accessToken: string, onDone: (outcome: PickOutcome) => void): void {
  // Google recommends the list, because file access alone gives the picker no thumbnails.
  const view = new api.DocsView().setMimeTypes(attachmentMimeTypes.join(',')).setMode(api.DocsViewMode.LIST);
  new api.PickerBuilder().setOAuthToken(accessToken).setAppId(googleProjectNumber).addView(view)
    .enableFeature(api.Feature.MULTISELECT_ENABLED)
    .setCallback(data => {
      if (data.action === api.Action.PICKED) onDone({ type: 'picked', ids: (data.docs ?? []).map(file => file.id) });
      else if (data.action === api.Action.CANCEL) onDone({ type: 'cancelled' });
      else if (api.Action.ERROR && data.action === api.Action.ERROR) onDone({ type: 'failed' });
    })
    .build().setVisible(true);
}
