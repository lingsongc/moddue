// Google sign-in contract: the credentials interface each platform implements, the grant it returns and the account identity check.
import * as v from 'valibot';

// Public: the Google Cloud project, which file access given through the picker belongs to.
export const googleProjectNumber = '947249308413';
export const googleWebClientId = '947249308413-fhqdu7tkp0lba5ok1g23adgnilci2pdm.apps.googleusercontent.com';
export const driveAppDataScope = 'https://www.googleapis.com/auth/drive.appdata';
// Files the user saves to or picks from My Drive, and nothing else there.
export const driveFileScope = 'https://www.googleapis.com/auth/drive.file';
export const googleScopes = ['openid', 'email', driveAppDataScope, driveFileScope] as const;

export type GoogleAccount = { sub: string; email: string };
export type GoogleGrant = { accessToken: string; expiresAt: number; account: GoogleAccount;
  /** Whether the user allowed the files they save to or pick from My Drive; left out when that isn't known. */
  fileAccess?: boolean };
export type SignInFailure = 'cancelled' | 'offline' | 'failed' | 'blocked';

export class GoogleSignInError extends Error {
  constructor(readonly reason: SignInFailure) {
    super(`Google sign-in ${reason}`);
  }
}

// Plugin errors carry no stable codes, so a cancel is recognised by its wording.
export function signInFailureReason(error: unknown, online: boolean): SignInFailure {
  if (error instanceof GoogleSignInError) return error.reason;
  if (!online) return 'offline';
  return error instanceof Error && /cancel/i.test(error.message) ? 'cancelled' : 'failed';
}

export interface GoogleCredentials {
  signIn(): Promise<GoogleGrant>;
  signOut(): Promise<void>;
  rejectGrant(grant: GoogleGrant): Promise<void>;
  // Android only: a fresh token for the remembered account without showing any Google screen; rejects when that isn't possible.
  renewSilently?(account: GoogleAccount, previousToken?: string): Promise<GoogleGrant>;
}

// Someone who declined file access would otherwise be asked for it at every silent renewal, so only that refusal is retried without it.
export async function renewalScopes(attempt: SilentAttempt): Promise<{ accessToken: string; fileAccess: boolean }> {
  try {
    return { ...await attempt([...googleScopes]), fileAccess: true };
  } catch (error) {
    if (!needsConsent(error)) throw error;
    return { ...await attempt(googleScopes.filter(scope => scope !== driveFileScope)), fileAccess: false };
  }
}

/** Android sign-in doesn't say what the user allowed, so this asks silently for everything; undefined when that settles nothing. */
export async function probeFileAccess(attempt: SilentAttempt): Promise<boolean | undefined> {
  try {
    await attempt([...googleScopes]);
    return true;
  } catch (error) {
    return needsConsent(error) ? false : undefined;
  }
}

type SilentAttempt = (scopes: string[]) => Promise<{ accessToken: string }>;
const needsConsent = (error: unknown) => (error as { code?: unknown } | null)?.code === 'NEEDS_CONSENT';

const userInfoSchema = v.object({
  sub: v.pipe(v.string(), v.nonEmpty()),
  email: v.pipe(v.string(), v.nonEmpty()),
  email_verified: v.literal(true),
});

export async function readGoogleAccount(accessToken: string, send: typeof fetch = fetch): Promise<GoogleAccount> {
  let response: Response;
  try {
    response = await send('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new GoogleSignInError('offline');
  }
  if (!response.ok) throw new GoogleSignInError('failed');
  try {
    const profile = v.parse(userInfoSchema, await response.json());
    return { sub: profile.sub, email: profile.email };
  } catch {
    throw new GoogleSignInError('failed');
  }
}

// Loads a platform adapter on first use and forwards every call to it, silent renewal included.
export function lazyCredentials(load: () => Promise<GoogleCredentials>): GoogleCredentials {
  let loaded: Promise<GoogleCredentials> | undefined;
  const get = () => loaded ??= load();
  return {
    signIn: async () => (await get()).signIn(),
    signOut: async () => (await get()).signOut(),
    rejectGrant: async grant => (await get()).rejectGrant(grant),
    async renewSilently(account, previousToken) {
      const credentials = await get();
      if (!credentials.renewSilently) throw new GoogleSignInError('failed');
      return credentials.renewSilently(account, previousToken);
    },
  };
}
