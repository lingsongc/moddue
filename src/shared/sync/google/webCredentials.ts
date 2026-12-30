// Browser Google credentials: opens the sign-in helper page and receives its token over a per-attempt BroadcastChannel.
import * as v from 'valibot';
import { driveAppDataScope, driveFileScope, GoogleSignInError, readGoogleAccount, type GoogleCredentials, type SignInFailure } from './credentials';

export type HelperMessage =
  | { type: 'grant'; accessToken: string; expiresAt: number; scope: string }
  // A blocked window is detected here, so the helper page never reports it.
  | { type: 'error'; reason: Exclude<SignInFailure, 'blocked'> };

interface WebCredentialsOptions {
  // Returns null when the browser blocked the window.
  openWindow?: (url: string) => unknown;
  send?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}

const helperMessageSchema = v.variant('type', [
  v.object({ type: v.literal('grant'), accessToken: v.pipe(v.string(), v.nonEmpty()), expiresAt: v.pipe(v.number(), v.finite()), scope: v.string() }),
  v.object({ type: v.literal('error'), reason: v.picklist(['cancelled', 'offline', 'failed']) }),
]);

export function parseHelperMessage(value: unknown, now: number): HelperMessage | null {
  const result = v.safeParse(helperMessageSchema, value);
  if (!result.success) return null;
  const message = result.output;
  if (message.type === 'grant' && (message.expiresAt <= now || !message.scope.split(' ').includes(driveAppDataScope))) {
    return { type: 'error', reason: 'cancelled' };
  }
  return message;
}

export function helperChannelName(nonce: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(nonce)) throw new Error('Invalid sign-in session');
  return `moddue-connect:${nonce}`;
}

export function sendHelperMessage(nonce: string, message: HelperMessage): void {
  const channel = new BroadcastChannel(helperChannelName(nonce));
  channel.postMessage(message);
  channel.close();
}

export function createWebCredentials(options: WebCredentialsOptions = {}): GoogleCredentials {
  const openWindow = options.openWindow ?? ((url: string) => window.open(url, '_blank', 'popup,width=500,height=640'));
  const timeoutMs = options.timeoutMs ?? 5 * 60_000;

  return {
    signIn() {
      const nonce = crypto.randomUUID();
      const channel = new BroadcastChannel(helperChannelName(nonce));
      const helper = new URL('/connect.html', options.baseUrl ?? location.origin);
      helper.hash = nonce;
      // Opened before any await, so the browser still treats it as part of the user's click.
      if (openWindow(helper.href) === null) {
        channel.close();
        return Promise.reject(new GoogleSignInError('blocked'));
      }
      return new Promise((resolve, reject) => {
        let settled = false;
        const finish = () => { settled = true; clearTimeout(timer); channel.close(); };
        const timer = setTimeout(() => { finish(); reject(new GoogleSignInError('cancelled')); }, timeoutMs);
        channel.onmessage = event => {
          if (settled) return;
          const message = parseHelperMessage(event.data, Date.now());
          if (!message) return;
          finish();
          if (message.type === 'error') { reject(new GoogleSignInError(message.reason)); return; }
          readGoogleAccount(message.accessToken, options.send)
            .then(account => resolve({ accessToken: message.accessToken, expiresAt: message.expiresAt, account,
              fileAccess: message.scope.split(' ').includes(driveFileScope) }), reject);
        };
      });
    },
    // The browser token simply leaves memory; consent is not revoked.
    signOut: () => Promise.resolve(),
    rejectGrant: () => Promise.resolve(),
  };
}
