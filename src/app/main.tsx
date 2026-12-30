// Mounts the app view and loads the fonts and theme.
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from 'react-aria-components';
import App from './App';
import { handleAndroidBack } from './androidBack';
import { LocalQueryProvider } from '../shared/data/localQueries';
import { AcademicTerminologyProvider } from '../shared/features/handbooks/academicTerminology';
import { ToastRegions } from '../shared/components/Toast/Toast';
import { setDefaultToastPosition } from '../shared/components/Toast/toastQueue';
import { applyStoredTheme } from '../shared/shell/themePreference';
import { endHoverWhenPenLeaves } from '../shared/shell/penHover';
import { dateLocale } from '../shared/shell/dateLocale';
import '@fontsource-variable/google-sans/full.css';
import '@fontsource-variable/urbanist';
import '../shared/theme.css';
import '../shared/fonts.css';

const SyncAnnouncements = lazy(() => import('../shared/features/account/components/SyncStatusIndicator').then(module => ({ default: module.SyncAnnouncements })));

applyStoredTheme();
endHoverWhenPenLeaves();
handleAndroidBack();
setDefaultToastPosition('bottom-center');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider locale={dateLocale}>
      <LocalQueryProvider><AcademicTerminologyProvider><App /></AcademicTerminologyProvider></LocalQueryProvider>
      <Suspense fallback={null}><SyncAnnouncements /></Suspense>
      <ToastRegions />
    </I18nProvider>
  </StrictMode>,
);
