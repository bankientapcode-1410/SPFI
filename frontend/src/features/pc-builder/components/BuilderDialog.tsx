import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';
import { keepFocus } from '@/hooks/useFieldErrors';

export interface BuilderDialogProps {
  testId: string;
  title: string;
  icon: React.ReactNode;
  onClose: () => void;
  /** Khóa đóng hộp thoại trong lúc đang gửi yêu cầu. */
  isBusy?: boolean;
  footer: React.ReactNode;
  children: React.ReactNode;
}

/** Khung hộp thoại dùng chung cho các thao tác với bản lưu và mã cấu hình. */
export const BuilderDialog: React.FC<BuilderDialogProps> = ({
  testId,
  title,
  icon,
  onClose,
  isBusy = false,
  footer,
  children,
}) => {
  const titleId = useId();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isBusy, onClose]);

  return (
    <div
      data-testid={testId}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px] animate-in fade-in duration-150"
      onClick={isBusy ? undefined : onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-smart-blue flex items-center justify-center flex-shrink-0">
              {icon}
            </div>
            <h2 id={titleId} className="text-base font-extrabold text-slate-900">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={onClose}
            disabled={isBusy}
            aria-label="Đóng hộp thoại"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3 text-xs sm:text-sm text-slate-600 leading-relaxed overflow-y-auto">
          {children}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
          {footer}
        </div>
      </div>
    </div>
  );
};

export const DIALOG_PRIMARY_BUTTON =
  'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-blue hover:bg-blue-700 text-white text-xs font-extrabold transition shadow-sm disabled:opacity-50 disabled:cursor-not-allowed';

export const DIALOG_SECONDARY_BUTTON =
  'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition disabled:opacity-50 disabled:cursor-not-allowed';
