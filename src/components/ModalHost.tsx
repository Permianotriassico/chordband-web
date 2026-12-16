import { useAppStore } from '../store/useAppStore';
import { BarInspectorModal } from './modals/BarInspectorModal';
import { ExportModal } from './modals/ExportModal';
import { HelpModal } from './modals/HelpModal';
import { KeyPickerModal } from './modals/KeyPickerModal';
import { MixerModal } from './modals/MixerModal';
import { PracticeModal } from './modals/PracticeModal';
import { ScoreInfoModal } from './modals/ScoreInfoModal';
import { SongsModal } from './modals/SongsModal';

/**
 * Single modal host. Each dialog is mounted only while active so local form
 * state is re-initialised from the store every time it opens.
 */
export function ModalHost() {
  const modal = useAppStore((s) => s.modal);
  if (!modal) return null;

  switch (modal) {
    case 'key':
      return <KeyPickerModal />;
    case 'bar':
      return <BarInspectorModal />;
    case 'scoreInfo':
      return <ScoreInfoModal />;
    case 'help':
      return <HelpModal />;
    case 'mixer':
      return <MixerModal />;
    case 'practice':
      return <PracticeModal />;
    case 'songs':
      return <SongsModal />;
    case 'export':
      return <ExportModal />;
    default:
      return null;
  }
}
