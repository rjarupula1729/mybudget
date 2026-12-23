import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { BudgetProvider } from './store';
import './styles.css';

declare const __APP_VERSION__: string;

// first load of a new build → one-time "updated" toast
{
  const seen = localStorage.getItem('app-version');
  if (seen && seen !== __APP_VERSION__) {
    const el = document.createElement('div');
    el.className = 'sw-banner sw-toast';
    el.textContent = 'App updated to the latest version';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }
  localStorage.setItem('app-version', __APP_VERSION__);
}

// ask the browser to keep IndexedDB under storage pressure — without this a
// phone can silently evict months of records
navigator.storage?.persist?.().catch(() => {});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // a new build took over an already-controlled page → offer a refresh
  const hadController = !!navigator.serviceWorker.controller;
  const showUpdateBanner = () => {
    if (document.getElementById('sw-update')) return;
    const el = document.createElement('div');
    el.id = 'sw-update';
    el.className = 'sw-banner';
    el.innerHTML =
      '<span>New version ready</span><button class="sw-banner-btn">Refresh</button>';
    el
      .querySelector('button')!
      .addEventListener('click', () => location.reload());
    document.body.appendChild(el);
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) showUpdateBanner();
  });
  // updateViaCache: 'none' → always fetch sw.js fresh, bypass HTTP cache
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      // poll for new builds: every return to foreground, plus hourly while
      // the app stays open (installed PWAs can stay alive for days)
      const check = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      setInterval(check, 60 * 60 * 1000);
    })
    .catch(() => {});
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BudgetProvider>
      <App />
    </BudgetProvider>
  </StrictMode>
);
