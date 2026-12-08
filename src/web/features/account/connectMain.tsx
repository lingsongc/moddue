// Mounts the web view's Google sign-in helper page, opened by the Connect Google button.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from 'react-aria-components';
import { applyStoredTheme } from '../../../shared/shell/themePreference';
import { dateLocale } from '../../../shared/shell/dateLocale';
import { ConnectHelperPage } from './ConnectHelperPage';
import '@fontsource-variable/google-sans/full.css';
import '@fontsource-variable/urbanist';
import '../../../shared/theme.css';
import '../../../shared/fonts.css';

applyStoredTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider locale={dateLocale}>
      <ConnectHelperPage nonce={location.hash.slice(1)} />
    </I18nProvider>
  </StrictMode>,
);
