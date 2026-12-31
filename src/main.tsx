import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/styles.css';

// The 3D view paints jersey numbers with this font, so it has to be ready first.
await Promise.race([
  document.fonts.load("700 40px 'Barlow Condensed'"),
  new Promise((resolve) => setTimeout(resolve, 1500)),
]).catch(() => {});
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
