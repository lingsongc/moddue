// Mounts the web view's Google sign-in helper page, opened by the Connect Google button.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConnectHelperPage } from './ConnectHelperPage';
import '@fontsource-variable/google-sans/full.css';
import '@fontsource-variable/urbanist';
import '../../../shared/theme.css';
import '../../../shared/fonts.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConnectHelperPage nonce={location.hash.slice(1)} />
  </StrictMode>,
);
