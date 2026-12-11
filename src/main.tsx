import { createRoot } from 'react-dom/client';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/lora/latin-500.css';
import '@fontsource/lora/latin-600.css';
import '@fontsource/lora/latin-600-italic.css';
import '@fontsource/caveat/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/noto-sans-arabic/arabic-400.css';
import 'katex/dist/katex.min.css';
import './styles.css';
import './workspace.css';
import './polish.css';
import './phone.css';
import App from './App';
import './install-app';
import { isMobileApp, isWindowsApp } from './native';

createRoot(document.getElementById('root')!).render(<App />);
if (import.meta.env.PROD && !isMobileApp && !isWindowsApp && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register(import.meta.env.BASE_URL + 'sw.js')
      .catch((error) => console.error('Offline cache registration failed', error));
  });
}
