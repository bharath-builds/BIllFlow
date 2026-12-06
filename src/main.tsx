import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './App';
import { initCloud } from './cloud/sync';

initCloud();

// Installable, offline-capable app (production builds only; dev keeps hot reload simple).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}

// The app's plain link always opens the landing page first. Done before the first render so the router sees it.
if (!window.location.hash || window.location.hash === '#') window.history.replaceState(null, '', '#/welcome');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
