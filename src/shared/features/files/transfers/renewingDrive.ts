// A Drive connection for saves and adds, which can outlast its access: when Google refuses the access, the account hears of it,
// as a sync does, and if it can be renewed for the same account the refused request is sent once more with the new access.
// The account also hears when Drive refuses files because the user hasn't allowed them.
import type { GoogleGrant } from '../../../sync/google/credentials';
import { DriveTransportError, isMissingFileAccess } from '../../../sync/drive/driveTransport';

type RenewingConnectOptions<T> = {
  grant(): GoogleGrant | null;
  /** Renews the access where the platform can; grant() has the result once it resolves. */
  reportRejected(accessToken: string): Promise<void>;
  reportNoFileAccess(accessToken: string): void;
  open(grant: GoogleGrant, signal: AbortSignal): Promise<T>;
};

/** connect gives null without usable access. */
export function createRenewingConnect<T extends object>({ grant, reportRejected, reportNoFileAccess, open }: RenewingConnectOptions<T>) {
  return async (signal: AbortSignal): Promise<T | null> => {
    const first = grant();
    if (!first) return null;
    let used = first;

    const afterRenewal = async <R>(request: () => Promise<R>, reopen: () => Promise<void>): Promise<R> => {
      try {
        return await request();
      } catch (error) {
        if (isMissingFileAccess(error)) reportNoFileAccess(used.accessToken);
        if (!(error instanceof DriveTransportError) || error.status !== 401 || signal.aborted) throw error;
        await reportRejected(used.accessToken);
        const next = grant();
        if (!next || next.account.sub !== first.account.sub || next.accessToken === used.accessToken) throw error;
        used = next;
        await reopen();
        return request();
      }
    };

    let drive = await afterRenewal(() => open(used, signal), async () => {});
    const reopen = async () => { drive = await open(used, signal); };
    // Every method of a transport returns a promise, so each can be sent again.
    return new Proxy(drive, { get(_, key) {
      const value = Reflect.get(drive, key) as unknown;
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => afterRenewal(async () => (Reflect.get(drive, key) as (...args: unknown[]) => unknown).apply(drive, args), reopen);
    } });
  };
}
