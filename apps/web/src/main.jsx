import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StoreProvider } from './state/store.jsx';
import { App } from './App.jsx';
import './styles.css';
import { installBusyTracking } from './lib/busy.js';

installBusyTracking();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);

// installable app (phones, iPad, desktop): cache the shell for offline use. The Android and
// iPhone apps already carry the whole app inside them, so they skip it (and never serve a stale copy).
const nativeApp = !!window.Capacitor?.isNativePlatform?.();
if ('serviceWorker' in navigator && import.meta.env.PROD && !nativeApp && !new URLSearchParams(location.search).has('nosw')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((e) => console.warn('service worker', e));
  });
}
