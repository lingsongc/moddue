// Google account connection state for the page: connect, reconnect, disconnect, the in-memory grant, its expiry and, where the platform allows, silent renewal.
import type { ConnectedAccountStore } from './connectedAccountStore';
import { GoogleSignInError, type GoogleAccount, type GoogleCredentials, type GoogleGrant } from './credentials';

export type AccountState =
  | { status: 'loading' }
  | { status: 'disconnected'; error?: string }
  | { status: 'connected'; account: GoogleAccount; error?: string }
  | { status: 'reconnect'; account: GoogleAccount; error?: string };

export interface AccountConnection {
  getState(): AccountState;
  subscribe(listener: () => void): () => void;
  load(): Promise<void>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  grant(): GoogleGrant | null;
  reportRejected(): Promise<void>;
  renewIfNeeded(): Promise<void>;
}

interface AccountConnectionOptions {
  credentials: GoogleCredentials;
  store: ConnectedAccountStore;
  now?: () => number;
  isOnline?: () => boolean;
}

// Access is treated as ended this long before Google's expiry, so a request never starts on a dying token.
const expiryMargin = 60_000;
// Silent renewal starts this long before access is treated as ended.
const renewLead = 5 * 60_000;
const messages = {
  offline: "You're offline. Connect to the internet and try again.",
  cancelled: "Google sign-in was cancelled or access wasn't allowed. Nothing on this device changed.",
  failed: "Couldn't connect to Google. Try again.",
  differentAccount: "That's a different Google account from the one connected here. Disconnect first to switch accounts.",
  disconnectFailed: "Couldn't disconnect. Try again.",
  loadFailed: "Couldn't check the Google account saved on this device. Try reopening the app.",
};

export function createAccountConnection(options: AccountConnectionOptions): AccountConnection {
  const { credentials, store } = options;
  const now = options.now ?? (() => Date.now());
  const isOnline = options.isOnline ?? (() => globalThis.navigator?.onLine !== false);
  const listeners = new Set<() => void>();
  let state: AccountState = { status: 'loading' };
  let current: GoogleGrant | null = null;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  let renewTimer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> | null = null;
  let renewing: Promise<boolean> | null = null;
  // Bumped by disconnect, so a sign-in that finishes afterwards cannot bring the account back.
  let epoch = 0;

  function setState(next: AccountState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function account(): GoogleAccount | null {
    return state.status === 'connected' || state.status === 'reconnect' ? state.account : null;
  }

  function withError(error: string): AccountState {
    const known = account();
    return known ? { status: 'reconnect', account: known, error } : { status: 'disconnected', error };
  }

  function dropGrant() {
    clearTimeout(expiryTimer);
    clearTimeout(renewTimer);
    current = null;
  }

  function accept(grant: GoogleGrant) {
    dropGrant();
    current = grant;
    expiryTimer = setTimeout(() => {
      if (current !== grant) return;
      dropGrant();
      if (!credentials.renewSilently) { setState({ status: 'reconnect', account: grant.account }); return; }
      const started = epoch;
      void renewQuietly(grant.account).then(renewed => {
        if (!renewed && started === epoch && current === null) setState({ status: 'reconnect', account: grant.account });
      });
    }, Math.max(0, grant.expiresAt - expiryMargin - now()));
    if (credentials.renewSilently) {
      renewTimer = setTimeout(() => { if (current === grant) void renewQuietly(grant.account, grant); },
        Math.max(0, grant.expiresAt - expiryMargin - renewLead - now()));
    }
    setState({ status: 'connected', account: grant.account });
  }

  // Tries a silent renewal, sharing one in flight; a result for another account, or one arriving after a disconnect or a newer grant, is dropped.
  function renewQuietly(known: GoogleAccount, previous: GoogleGrant | null = null): Promise<boolean> {
    const renew = credentials.renewSilently;
    if (!renew || !isOnline()) return Promise.resolve(false);
    renewing ??= (async () => {
      const started = epoch;
      let grant: GoogleGrant;
      try {
        grant = await renew(known, previous?.accessToken);
      } catch {
        return false;
      }
      if (started !== epoch || (current !== previous && current !== null)) return false;
      if (grant.account.sub !== known.sub) {
        await credentials.signOut().catch(() => {});
        return false;
      }
      accept(grant);
      return true;
    })().finally(() => { renewing = null; });
    return renewing;
  }

  async function signIn() {
    const known = account();
    if (!isOnline()) { setState(withError(messages.offline)); return; }
    const started = epoch;
    let grant: GoogleGrant;
    try {
      grant = await credentials.signIn();
    } catch (error) {
      if (started !== epoch) return;
      const reason = error instanceof GoogleSignInError ? error.reason : 'failed';
      setState(withError(messages[reason]));
      return;
    }
    if (started !== epoch) return;
    let saved: boolean;
    try {
      saved = (!known || known.sub === grant.account.sub) && await store.save(grant.account);
    } catch {
      setState(withError(messages.failed));
      return;
    }
    if (!saved) {
      await credentials.signOut().catch(() => {});
      // Another tab may have connected an account since this page loaded; show the one actually stored.
      const stored = await store.read().catch(() => null) ?? known;
      setState(stored ? { status: 'reconnect', account: stored, error: messages.differentAccount } : withError(messages.differentAccount));
      return;
    }
    accept(grant);
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    async load() {
      const started = epoch;
      let stored: GoogleAccount | null;
      try {
        stored = await store.read();
      } catch {
        setState({ status: 'disconnected', error: messages.loadFailed });
        return;
      }
      if (stored && await renewQuietly(stored)) return;
      if (started !== epoch) return;
      setState(stored ? { status: 'reconnect', account: stored } : { status: 'disconnected' });
    },

    connect() {
      pending ??= signIn().finally(() => { pending = null; });
      return pending;
    },

    async disconnect() {
      try {
        await store.clear();
      } catch {
        setState(withError(messages.disconnectFailed));
        return;
      }
      epoch += 1;
      dropGrant();
      await credentials.signOut().catch(() => {});
      setState({ status: 'disconnected' });
    },

    grant() {
      if (state.status !== 'connected' || !current || now() >= current.expiresAt - expiryMargin) return null;
      return current;
    },

    async reportRejected() {
      const rejected = current;
      if (!rejected) return;
      dropGrant();
      setState({ status: 'reconnect', account: rejected.account });
      await credentials.rejectGrant(rejected).catch(() => {});
      await renewQuietly(rejected.account);
    },

    async renewIfNeeded() {
      if (state.status === 'reconnect') await renewQuietly(state.account);
    },
  };
}
