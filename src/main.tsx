import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { persistAppState, useAppStore } from './store/useAppStore';
import { decodeShareHash } from './exporters/share';
import { applySharedDoc } from './store/applySharedDoc';

// Shared link support: `#s=…` carries a compressed score + settings document.
if (typeof window !== 'undefined' && /[#&]s=/.test(window.location.hash)) {
  const shared = decodeShareHash(window.location.hash);
  if (shared) {
    applySharedDoc(shared, '已从分享链接载入曲谱、混音台与练习设置');
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    } catch {
      // ignore history restrictions
    }
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}

// Debounced autosave to LocalStorage (document + musical settings).
let saveTimer: number | undefined;
useAppStore.subscribe(() => {
  if (typeof window === 'undefined') return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => persistAppState(useAppStore.getState()), 350);
});

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    window.clearTimeout(saveTimer);
    persistAppState(useAppStore.getState());
  });
  // Register the offline service worker (PWA). Failures are non-fatal (e.g. file://).
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      const swUrl = new URL('./sw.js', window.location.href).toString();
      const scope = new URL('./', window.location.href).pathname;
      navigator.serviceWorker.register(swUrl, { scope }).catch(() => undefined);
    });
  }
}
