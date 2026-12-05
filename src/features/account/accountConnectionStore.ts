// The page's one Google account connection, using the web or Android credentials for the current platform.
import { Capacitor } from '@capacitor/core';
import { createAccountConnection } from '../../sync/google/accountConnection';
import { connectedAccountStore } from '../../sync/google/connectedAccountStore';
import type { GoogleCredentials } from '../../sync/google/credentials';
import { createWebCredentials } from '../../sync/google/webCredentials';

// Web credentials load eagerly: the helper popup must open directly from the click, before any await.
const credentials: GoogleCredentials = Capacitor.isNativePlatform() ? lazyNativeCredentials() : createWebCredentials();

export const accountConnection = createAccountConnection({ credentials, store: connectedAccountStore });
void accountConnection.load();

function lazyNativeCredentials(): GoogleCredentials {
  let loaded: Promise<GoogleCredentials> | undefined;
  const load = () => loaded ??= import('../../sync/google/nativeCredentials').then(module => module.createNativeCredentials());
  return {
    signIn: async () => (await load()).signIn(),
    signOut: async () => (await load()).signOut(),
    rejectGrant: async grant => (await load()).rejectGrant(grant),
  };
}
