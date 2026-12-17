import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { BudgetProvider } from './store';
import './styles.css';

if ('serviceWorker' in navigator) {
  // a new build took over an already-controlled page → offer a refresh
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || document.getElementById('sw-update')) return;
    const el = document.createElement('div');
    el.id = 'sw-update';
    el.className = 'sw-banner';
    el.innerHTML =
      '<span>New version ready — tap to refresh</span>';
    el.addEventListener('click', () => location.reload());
    document.body.appendChild(el);
  });
  // updateViaCache: 'none' → always fetch sw.js fresh, bypass HTTP cache
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .catch(() => {});
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BudgetProvider>
      <App />
    </BudgetProvider>
  </StrictMode>
);
