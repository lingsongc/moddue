// Google Identity Services token client for the sign-in helper page: loads Google's script and requests one access token.
import { googleScopes, googleWebClientId } from './credentials';
import type { HelperMessage } from './webCredentials';

type TokenResponse = { access_token?: string; expires_in?: number | string; scope?: string; error?: string };
export type GoogleOAuth = {
  initTokenClient(options: {
    client_id: string; scope: string; include_granted_scopes: boolean;
    callback(response: TokenResponse): void;
    error_callback(response: { type: string }): void;
  }): { requestAccessToken(options: { prompt: string }): void };
};

export function loadGoogleOAuth(timeoutMs = 20_000): Promise<GoogleOAuth> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = setTimeout(() => reject(new Error('Google did not load')), timeoutMs);
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      const api = (window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth } } }).google?.accounts?.oauth2;
      if (api) resolve(api); else reject(new Error('Google did not load'));
    };
    script.onerror = () => { clearTimeout(timer); reject(new Error('Google could not load')); };
    document.head.append(script);
  });
}

// Must be called from a click so Google's own popup is allowed. Always resolves with a message for the app.
export function requestGoogleToken(api: GoogleOAuth): Promise<HelperMessage> {
  return new Promise(resolve => {
    const client = api.initTokenClient({
      client_id: googleWebClientId, scope: googleScopes.join(' '), include_granted_scopes: false,
      callback(response) {
        const seconds = Number(response.expires_in);
        if (response.error || !response.access_token || !Number.isFinite(seconds) || seconds <= 0) {
          resolve({ type: 'error', reason: 'cancelled' });
          return;
        }
        resolve({ type: 'grant', accessToken: response.access_token, expiresAt: Date.now() + seconds * 1000, scope: response.scope ?? '' });
      },
      error_callback(response) {
        resolve({ type: 'error', reason: response.type === 'popup_closed' ? 'cancelled' : 'failed' });
      },
    });
    try {
      client.requestAccessToken({ prompt: 'select_account' });
    } catch {
      resolve({ type: 'error', reason: 'failed' });
    }
  });
}
