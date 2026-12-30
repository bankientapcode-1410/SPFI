import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';

interface ExportReportMenuProps {
  disabled: boolean;
  isExporting: boolean;
  onExportExcel: () => void;
  onOpenPdf: () => void;
}

export const ExportReportMenu: React.FC<ExportReportMenuProps> = ({
  disabled,
  isExporting,
  onExportExcel,
  onOpenPdf,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const choose = (action: () => void) => {
    setIsOpen(false);
    action();
  };

  const itemClass =
    'flex w-full items-center gap-2 px-3.5 py-2 text-left text-ink-primary hover:bg-ink-bg transition-colors duration-150 ease-smooth';

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        disabled={disabled || isExporting}
        onClick={() => setIsOpen((value) => !value)}
        className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-smart-blue px-3.5 text-xs font-medium text-white hover:bg-smart-blue-hover transition-colors duration-150 ease-smooth disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isExporting ? (
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
        ) : (
          <Download className="h-4 w-4" strokeWidth={1.5} />
        )}
        <span>{isExporting ? 'Đang tạo file...' : 'Xuất báo cáo'}</span>
        <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
      </button>

      {isOpen && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-2 w-44 rounded-xl border border-slate-900/[0.08] bg-white py-1.5 text-xs shadow-ink-float"
        >
          <button type="button" role="menuitem" className={itemClass} onClick={() => choose(onExportExcel)}>
            <FileSpreadsheet className="h-4 w-4 text-ink-muted" strokeWidth={1.5} />
            Excel (.xlsx)
          </button>
          <button type="button" role="menuitem" className={itemClass} onClick={() => choose(onOpenPdf)}>
            <FileText className="h-4 w-4 text-ink-muted" strokeWidth={1.5} />
            PDF
          </button>
        </div>
      )}
    </div>
  );
};
