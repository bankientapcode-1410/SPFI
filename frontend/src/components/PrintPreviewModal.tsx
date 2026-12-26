import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';

let activePrintModalsCount = 0;

export interface PrintPreviewModalProps {
  isOpen: boolean;
  title: string;
  printButtonLabel: string;
  closeAriaLabel: string;
  documentTitle?: string;
  sheetId?: string;
  titleId?: string;
  maxWidthClassName?: string;
  modalTestId?: string;
  printButtonTestId?: string;
  closeButtonTestId?: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  isOpen,
  title,
  printButtonLabel,
  closeAriaLabel,
  documentTitle,
  sheetId,
  titleId = 'smartpc-print-dialog-title',
  maxWidthClassName = 'max-w-4xl',
  modalTestId,
  printButtonTestId,
  closeButtonTestId,
  onClose,
  children,
}) => {
  const originalTitleRef = useRef<string | null>(null);

  const applyDocumentTitle = useCallback(() => {
    if (typeof document === 'undefined' || !documentTitle) return;
    if (originalTitleRef.current === null) {
      originalTitleRef.current = document.title;
    }
    document.title = documentTitle;
  }, [documentTitle]);

  const restoreDocumentTitle = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (originalTitleRef.current !== null) {
      document.title = originalTitleRef.current;
      originalTitleRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;

    activePrintModalsCount += 1;
    document.body.classList.add('smartpc-print-active');

    return () => {
      activePrintModalsCount = Math.max(0, activePrintModalsCount - 1);
      if (activePrintModalsCount === 0) {
        document.body.classList.remove('smartpc-print-active');
      }
      restoreDocumentTitle();
    };
  }, [isOpen, restoreDocumentTitle]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('beforeprint', applyDocumentTitle);
    window.addEventListener('afterprint', restoreDocumentTitle);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('beforeprint', applyDocumentTitle);
      window.removeEventListener('afterprint', restoreDocumentTitle);
    };
  }, [isOpen, onClose, applyDocumentTitle, restoreDocumentTitle]);

  const handlePrint = () => {
    applyDocumentTitle();
    try {
      window.print();
    } finally {
      restoreDocumentTitle();
    }
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="smartpc-print-portal fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid={modalTestId}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        id={sheetId}
        className={`smartpc-print-dialog w-full ${maxWidthClassName} max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl`}
      >
        <div className="smartpc-print-toolbar no-print px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 z-10">
          <div className="flex items-center gap-2 min-w-0">
            <Printer className="w-4 h-4 text-smart-blue flex-shrink-0" />
            <span className="text-sm font-extrabold text-smart-navy truncate">
              {title}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              data-testid={printButtonTestId}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-blue hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{printButtonLabel}</span>
            </button>

            <button
              type="button"
              data-testid={closeButtonTestId}
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="smartpc-print-sheet p-6 sm:p-8">{children}</div>
      </div>
    </div>,
    document.body
  );
};
