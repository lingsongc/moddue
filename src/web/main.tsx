// Mounts the web view and loads the fonts and theme.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '@fontsource-variable/google-sans/full.css';
import '@fontsource-variable/urbanist';
import '../shared/theme.css';
import '../shared/fonts.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
