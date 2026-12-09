import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initCloud } from './cloud/sync';
import { initTheme } from './state/theme';

initTheme();
initCloud();

// Errors outside React (a failed voice request, a timer) are logged, never shown as a blank screen.
window.addEventListener('unhandledrejection', (e) => console.error('[BillFlow] unhandled', e.reason));
window.addEventListener('error', (e) => console.error('[BillFlow] error', e.error ?? e.message));

// Installable, offline-capable app (production builds only; dev keeps hot reload simple).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}

// The app's plain link always opens the landing page first. Done before the first render so the router sees it.
if (!window.location.hash || window.location.hash === '#') window.history.replaceState(null, '', '#/welcome');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary scope="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
