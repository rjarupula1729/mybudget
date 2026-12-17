import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { BudgetProvider } from './store';
import './styles.css';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    if (document.getElementById('sw-update')) return;
    const el = document.createElement('div');
    el.id = 'sw-update';
    el.className = 'sw-banner';
    el.innerHTML =
      '<span>New version available</span>' +
      '<button class="sw-banner-btn" data-act="reload">Reload</button>' +
      '<button class="sw-banner-btn ghost" data-act="later">Later</button>';
    document.body.appendChild(el);
    el.querySelector('[data-act="reload"]')!.addEventListener(
      'click',
      () => updateSW(true)
    );
    el.querySelector('[data-act="later"]')!.addEventListener(
      'click',
      () => el.remove()
    );
  },
  onOfflineReady() {
    const el = document.createElement('div');
    el.className = 'sw-banner sw-toast';
    el.textContent = 'App ready to work offline';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BudgetProvider>
      <App />
    </BudgetProvider>
  </StrictMode>
);
