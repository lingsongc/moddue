// Mounts the web view, loads the fonts and theme, and registers the service worker that keeps the app offline.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from 'react-aria-components';
import App from './App';
import { LocalQueryProvider } from '../shared/data/localQueries';
import { AcademicTerminologyProvider } from '../shared/features/handbooks/academicTerminology';
import './features/update/appUpdate';
import { ToastRegions } from '../shared/components/Toast/Toast';
import { setDefaultToastPosition } from '../shared/components/Toast/toastQueue';
import { applyStoredTheme } from '../shared/shell/themePreference';
import { endHoverWhenPenLeaves } from '../shared/shell/penHover';
import { dateLocale } from '../shared/shell/dateLocale';
import '@fontsource-variable/google-sans/full.css';
import '@fontsource-variable/urbanist';
import '../shared/theme.css';
import '../shared/fonts.css';

applyStoredTheme();
endHoverWhenPenLeaves();
setDefaultToastPosition('bottom-right');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider locale={dateLocale}>
      <LocalQueryProvider><AcademicTerminologyProvider><App /></AcademicTerminologyProvider></LocalQueryProvider>
      <ToastRegions />
    </I18nProvider>
  </StrictMode>,
);
