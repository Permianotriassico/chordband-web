/**
 * Apply a decoded share/JSON document (score + practice settings + mixer)
 * to the global app store in one place.
 */
import type { SharedDoc } from '../exporters/share';
import { useAppStore } from './useAppStore';

export function applySharedDoc(doc: SharedDoc, toast?: string): void {
  const st = useAppStore.getState();
  st.loadDocument(doc.score, { mixer: doc.mixer, toast: toast ?? '已载入共享曲谱与练习设置' });
  const next = useAppStore.getState();
  next.setKeyOffset(doc.keyOffset);
  next.setView(doc.view);
  next.setSwing(doc.swing);
  next.setPushScope(doc.pushScope);
  next.setBarLength(doc.barLength);
  next.setLoopCount(doc.loopCount);
  next.setPractice(doc.practice);
}
