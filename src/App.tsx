import { useEffect } from 'react';
import { preloadCurrentMixer } from './audio/transport';
import { Footer } from './components/Footer';
import { HarmonyHintBar } from './components/HarmonyHintBar';
import { Header } from './components/Header';
import { MobileKeypad } from './components/MobileKeypad';
import { ModalHost } from './components/ModalHost';
import { ScoreGrid } from './components/score/ScoreGrid';
import { ToastViewport } from './components/ToastViewport';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import { useAppStore } from './store/useAppStore';

export default function App() {
  const theme = useAppStore((s) => s.theme);
  const keypadOpen = useAppStore((s) => s.keypadOpen);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle('dark', theme === 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0D0F14' : '#F4EFE4');
  }, [theme]);

  // Warm up recommended sample programs for the current mixer once (non-blocking).
  useEffect(() => {
    const id = window.setTimeout(() => preloadCurrentMixer(), 350);
    return () => window.clearTimeout(id);
  }, []);

  useGlobalShortcuts();

  return (
    <div className="app-shell" data-theme={theme}>
      <Header />
      <ScoreGrid />
      <HarmonyHintBar />
      {keypadOpen && <MobileKeypad />}
      <Footer />
      <ModalHost />
      <ToastViewport />
    </div>
  );
}
