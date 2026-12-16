import { useEffect, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

interface ModalProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Tailwind max-width class, e.g. 'max-w-lg'. */
  widthClass?: string;
  testId?: string;
}

/** Accessible dialog shell: backdrop click + Escape close, body scroll lock friendly. */
export function Modal({ title, subtitle, icon, onClose, children, footer, widthClass = 'max-w-lg', testId }: ModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        className={`modal-panel ${widthClass}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
      >
        <div className="modal-head">
          {icon && (
            <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-accent-soft text-accent">
              <Icon name={icon} size={18} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-extrabold tracking-tight text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-[11px] text-faint">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon h-9 w-9 flex-none"
            onClick={onClose}
            aria-label="关闭"
            title="关闭 (Esc)"
            data-testid="modal-close"
          >
            <Icon name="close" size={17} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}
