// Android Google credentials through the installed sign-in plugin, plus the app's own native plugin that forgets a rejected token and renews access silently.
import { registerPlugin } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { GoogleSignInError, googleScopes, googleWebClientId, probeFileAccess, readGoogleAccount, renewalScopes, signInFailureReason, type GoogleAccount, type GoogleCredentials } from './credentials';

// The plugin reports no expiry; Google access tokens last about an hour, so the app assumes slightly less.
const assumedLifetime = 55 * 60_000;
const authorization = registerPlugin<{
  clear(options: { token: string }): Promise<void>;
  authorizeSilently(options: { email: string; scopes: string[] }): Promise<{ accessToken: string }>;
}>('GoogleAuthorization');

export function createNativeCredentials(): GoogleCredentials {
  let initialized: Promise<void> | undefined;
  const silently = (account: GoogleAccount) => (scopes: string[]) => authorization.authorizeSilently({ email: account.email, scopes });
  const logout = () => SocialLogin.logout({ provider: 'google' }).catch(() => {});

  return {
    async signIn() {
      initialized ??= SocialLogin.initialize({ google: { webClientId: googleWebClientId, mode: 'online' } })
        .catch(error => { initialized = undefined; throw error; });
      let accessToken: string;
      try {
        await initialized;
        // Signing out first makes the plugin ask Google again instead of returning a remembered session.
        await logout();
        const result = await SocialLogin.login({ provider: 'google', options: { scopes: [...googleScopes], style: 'standard' } });
        if (result.result.responseType !== 'online' || !result.result.accessToken?.token) throw new Error('No access token');
        accessToken = result.result.accessToken.token;
      } catch (error) {
        await logout();
        throw new GoogleSignInError(signInFailureReason(error, navigator.onLine !== false));
      }
      try {
        const expiresAt = Date.now() + assumedLifetime;
        const account = await readGoogleAccount(accessToken);
        const fileAccess = await probeFileAccess(silently(account));
        return { accessToken, expiresAt, account, ...(fileAccess !== undefined && { fileAccess }) };
      } finally {
        await logout();
      }
    },
    signOut: logout,
    rejectGrant: grant => authorization.clear({ token: grant.accessToken }).catch(() => {}),
    async renewSilently(account, previousToken) {
      // Clearing the old token first makes Google issue a new one, so the assumed lifetime holds.
      if (previousToken) await authorization.clear({ token: previousToken }).catch(() => {});
      let accessToken: string;
      let fileAccess: boolean;
      try {
        ({ accessToken, fileAccess } = await renewalScopes(silently(account)));
      } catch {
        throw new GoogleSignInError(navigator.onLine === false ? 'offline' : 'failed');
      }
      const expiresAt = Date.now() + assumedLifetime;
      const renewed = await readGoogleAccount(accessToken);
      if (renewed.sub !== account.sub) throw new GoogleSignInError('failed');
      return { accessToken, expiresAt, account: renewed, fileAccess };
    },
  };
}
