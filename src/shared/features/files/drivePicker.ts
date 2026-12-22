// Google's file picker: on the web in a helper window (pick.html), because Google's picker can't run in the app's
// cross-origin isolated pages, and on Android as Google Play services' own screen. Both return the picked files' IDs.
import { registerPlugin } from '@capacitor/core';
import * as v from 'valibot';
import type { GoogleGrant } from '../../sync/google/credentials';
import { attachmentMimeTypes } from './domain/attachment';

export interface DrivePicker {
  /** Empty when the user picks nothing. On the web, call it straight from a press, before any wait.
   *  Aborting signal stops waiting for a window left open. */
  pick(grant: GoogleGrant, signal?: AbortSignal): Promise<string[]>;
}

export class DrivePickerError extends Error {
  constructor(readonly reason: 'blocked' | 'failed') { super(`Google Drive picker ${reason}`); }
}

const helperMessageSchema = v.variant('type', [
  v.object({ type: v.literal('ready') }),
  v.object({ type: v.literal('picked'), ids: v.array(v.pipe(v.string(), v.nonEmpty())) }),
  v.object({ type: v.picklist(['cancelled', 'failed']) }),
]);
const appMessageSchema = v.variant('type', [
  v.object({ type: v.literal('token'), accessToken: v.pipe(v.string(), v.nonEmpty()) }),
  v.object({ type: v.literal('received') }),
]);
export type PickOutcome = { type: 'picked'; ids: string[] } | { type: 'cancelled' | 'failed' };

function openChannel(nonce: string): BroadcastChannel {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(nonce)) throw new Error('Invalid picker session');
  return new BroadcastChannel(`moddue-pick:${nonce}`);
}

type PickSessionOptions = {
  onToken(accessToken: string): void;
  /** Moddue has the picked files. */
  onReceived(): void;
  /** Moddue no longer listens: its page or this window was reloaded or closed, or the add was cancelled there. */
  onNoReply(): void;
  replyMs?: number;
};

/** The helper window's side: says it is ready, receives the token over the channel and reports one outcome. */
export function openPickSession(nonce: string, { onToken, onReceived, onNoReply, replyMs = 5_000 }: PickSessionOptions) {
  const channel = openChannel(nonce);
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const close = () => { clearTimeout(waiting); channel.close(); };
  const expectReply = () => { waiting = setTimeout(() => { close(); onNoReply(); }, replyMs); };
  channel.onmessage = event => {
    const message = v.safeParse(appMessageSchema, event.data);
    if (!message.success) return;
    clearTimeout(waiting);
    if (message.output.type === 'token') onToken(message.output.accessToken);
    else { close(); onReceived(); }
  };
  let finished = false;
  return {
    ready() { channel.postMessage({ type: 'ready' }); expectReply(); },
    finish(outcome: PickOutcome) {
      if (finished) return;
      finished = true;
      channel.postMessage(outcome);
      if (outcome.type === 'picked') expectReply();
      else close();
    },
    close,
  };
}

export function createWebDrivePicker(options: { openWindow?: (url: string) => unknown; baseUrl?: string } = {}): DrivePicker {
  const openWindow = options.openWindow ?? ((url: string) => window.open(url, '_blank', 'popup,width=1080,height=720'));
  return {
    pick(grant, signal) {
      const nonce = crypto.randomUUID();
      const channel = openChannel(nonce);
      const helper = new URL('/pick.html', options.baseUrl ?? location.origin);
      helper.hash = nonce;
      if (openWindow(helper.href) === null) {
        channel.close();
        return Promise.reject(new DrivePickerError('blocked'));
      }
      return new Promise((resolve, reject) => {
        const stopWaiting = () => { channel.close(); resolve([]); };
        signal?.addEventListener('abort', stopWaiting, { once: true });
        channel.onmessage = event => {
          const parsed = v.safeParse(helperMessageSchema, event.data);
          if (!parsed.success) return;
          const message = parsed.output;
          if (message.type === 'ready') { channel.postMessage({ type: 'token', accessToken: grant.accessToken }); return; }
          if (message.type === 'picked') channel.postMessage({ type: 'received' });
          signal?.removeEventListener('abort', stopWaiting);
          channel.close();
          if (message.type === 'picked') resolve(message.ids);
          else if (message.type === 'cancelled') resolve([]);
          else reject(new DrivePickerError('failed'));
        };
      });
    },
  };
}

export function createNativeDrivePicker(): DrivePicker {
  const authorization = registerPlugin<{
    pickDriveFiles(options: { email: string; mimeTypes: string[] }): Promise<{ fileIds: string[] }>;
  }>('GoogleAuthorization');
  return {
    async pick(grant) {
      try {
        return (await authorization.pickDriveFiles({ email: grant.account.email, mimeTypes: [...attachmentMimeTypes] })).fileIds;
      } catch {
        throw new DrivePickerError('failed');
      }
    },
  };
}
