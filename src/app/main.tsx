// Mounts the app view and loads the fonts and theme.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from 'react-aria-components';
import App from './App';
import { LocalQueryProvider } from '../shared/data/localQueries';
import { AcademicTerminologyProvider } from '../shared/features/handbooks/academicTerminology';
import { applyStoredTheme } from '../shared/shell/themePreference';
import { dateLocale } from '../shared/shell/dateLocale';
import '@fontsource-variable/google-sans/full.css';
import '@fontsource-variable/urbanist';
import '../shared/theme.css';
import '../shared/fonts.css';

applyStoredTheme();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider locale={dateLocale}>
      <LocalQueryProvider><AcademicTerminologyProvider><App /></AcademicTerminologyProvider></LocalQueryProvider>
    </I18nProvider>
  </StrictMode>,
);
