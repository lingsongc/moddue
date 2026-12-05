// Mounts the Google sign-in helper page opened by the app's Connect Google button.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConnectHelperPage } from './pages/ConnectHelperPage';
import '@fontsource-variable/google-sans/full.css';
import '@fontsource-variable/urbanist';
import '../../theme.css';
import '../../fonts.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConnectHelperPage nonce={location.hash.slice(1)} />
  </StrictMode>,
);
