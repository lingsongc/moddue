// The page's one Google account connection, using the web or Android credentials for the current platform.
import { Capacitor } from '@capacitor/core';
import { createAccountConnection } from '../../sync/google/accountConnection';
import { connectedAccountStore } from '../../sync/google/connectedAccountStore';
import { lazyCredentials, type GoogleCredentials } from '../../sync/google/credentials';
import { createWebCredentials } from '../../sync/google/webCredentials';

// Web credentials load eagerly: the helper popup must open directly from the click, before any await.
const credentials: GoogleCredentials = Capacitor.isNativePlatform()
  ? lazyCredentials(() => import('../../sync/google/nativeCredentials').then(module => module.createNativeCredentials()))
  : createWebCredentials();

export const accountConnection = createAccountConnection({ credentials, store: connectedAccountStore });
void accountConnection.load();

