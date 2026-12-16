import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';

export function ToastViewport() {
  const toast = useAppStore((s) => s.toast);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => {
      const cur = useAppStore.getState().toast;
      if (cur && cur.id === toast.id) useAppStore.getState().dismissToast();
    }, 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  if (!toast) return null;

  return (
    <div className={`toast is-${toast.kind}`} role="status" aria-live="polite" data-testid="toast">
      <span className="toast-dot" />
      <span className="min-w-0">{toast.message}</span>
      <button
        type="button"
        className="ml-1 rounded p-0.5 text-faint transition-colors hover:text-ink"
        onClick={() => useAppStore.getState().dismissToast()}
        aria-label="关闭提示"
      >
        ×
      </button>
    </div>
  );
}
