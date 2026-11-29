import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

      declare global {
        interface Window {
          __deferredInstallPrompt?: { prompt: () => Promise<void> } | null;
        }
      }

      // Capture beforeinstallprompt early (before React mounts) so mobile Chrome install never gets missed
      if (typeof window !== 'undefined') {
        window.addEventListener('beforeinstallprompt', (e) => {
          e.preventDefault();
          window.__deferredInstallPrompt = e as unknown as { prompt: () => Promise<void> };
        });

        if ('serviceWorker' in navigator && import.meta.env.PROD) {
          window.addEventListener('load', () => {
            void navigator.serviceWorker.register('/sw.js').catch(() => { });
          });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
