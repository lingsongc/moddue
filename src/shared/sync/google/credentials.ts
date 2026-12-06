// Google sign-in contract: the credentials interface each platform implements, the grant it returns and the account identity check.
import * as v from 'valibot';

export const googleWebClientId = '947249308413-fhqdu7tkp0lba5ok1g23adgnilci2pdm.apps.googleusercontent.com';
export const driveAppDataScope = 'https://www.googleapis.com/auth/drive.appdata';
export const googleScopes = ['openid', 'email', driveAppDataScope] as const;

export type GoogleAccount = { sub: string; email: string };
export type GoogleGrant = { accessToken: string; expiresAt: number; account: GoogleAccount };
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
