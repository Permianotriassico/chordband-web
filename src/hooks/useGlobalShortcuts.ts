import { useEffect } from 'react';
import { togglePlayback } from '../audio/transport';
import { useAppStore } from '../store/useAppStore';

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/**
 * Document-level keyboard flow:
 *  - Space (not typing) toggles playback
 *  - Printable key starts chord entry; Enter/F2 edits selected cell; Delete clears it
 *  - Ctrl/⌘ + Z/Y undo/redo; Ctrl/⌘ + C/V copy/paste bars
 * Cell inputs handle their own Space/Tab/Enter/Arrows/^ handling and stop propagation.
 */
export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const st = useAppStore.getState();
      const target = e.target;
      const editable = isEditableTarget(target);
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key;

      if (st.modal) return; // dialogs own the keyboard (and handle Escape themselves)

      if (mod && !e.altKey && !editable) {
        const lower = key.toLowerCase();
        if (lower === 'z') {
          e.preventDefault();
          if (e.shiftKey) st.redo();
          else st.undo();
          return;
        }
        if (lower === 'y') {
          e.preventDefault();
          st.redo();
          return;
        }
        if (lower === 'c') {
          e.preventDefault();
          st.copyBars();
          return;
        }
        if (lower === 'v') {
          e.preventDefault();
          st.pasteBars();
          return;
        }
      }

      if (editable) return;

      if (key === ' ' || e.code === 'Space') {
        e.preventDefault();
        togglePlayback();
        return;
      }
      if (key === 'Enter' || key === 'F2') {
        if (st.selected) {
          e.preventDefault();
          st.startEditExisting();
        }
        return;
      }
      if (key === 'Escape') {
        if (st.editing || st.selected || st.barRange) {
          e.preventDefault();
          st.cancelEdit();
        }
        return;
      }
      if ((key === 'Delete' || key === 'Backspace') && st.selected && !st.editing) {
        e.preventDefault();
        st.clearSelectedCell();
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;

      if (key === '^' && st.selected) {
        e.preventDefault();
        st.cyclePush();
        return;
      }
      if (key.length === 1 && /[A-Za-z0-9#b/.\-%]/.test(key)) {
        e.preventDefault();
        st.beginTyping(key);
        return;
      }
      if (key === '♭' || key === '♯') {
        e.preventDefault();
        st.beginTyping(key);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
