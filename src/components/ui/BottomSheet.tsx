import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { acquireScrollLock } from '@/utils/scrollLock';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerLeft?: ReactNode;
  children: ReactNode;
  maxWidthClass?: string;
}

export function BottomSheet({
  isOpen,
  onClose,
  title,
  subtitle,
  headerLeft,
  children,
  maxWidthClass = 'sm:max-w-[440px]',
}: BottomSheetProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    const releaseScrollLock = acquireScrollLock();
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 backdrop-blur-[2px] transition-opacity"
        style={{ backgroundColor: 'var(--color-overlay-backdrop)' }}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${maxWidthClass} max-h-[92dvh] flex flex-col rounded-t-sheet sm:rounded-sheet bg-surface border border-white/10 shadow-sheet overflow-hidden`}
      >
        {/* Mobile drag handle */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-white/15" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 pt-3 pb-3.5 border-b border-white/[0.06]">
          <div className="flex items-center gap-2.5 min-w-0">
            {headerLeft}
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold tracking-tight text-white truncate">
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-lavender truncate mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lavender hover:bg-white/[0.06] hover:text-white active:scale-95 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto overscroll-contain px-5 py-4 pb-safe-or-4">{children}</div>
      </div>
    </div>
  );
}
