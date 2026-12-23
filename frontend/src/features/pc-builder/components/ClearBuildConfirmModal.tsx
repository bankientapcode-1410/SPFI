import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

export interface ClearBuildConfirmModalProps {
  isOpen: boolean;
  totalItemsCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ClearBuildConfirmModal: React.FC<ClearBuildConfirmModalProps> = ({
  isOpen,
  totalItemsCount,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      data-testid="builder-clear-confirm-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clear-build-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px] animate-in fade-in duration-150"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-red-50/80 border-b border-red-200/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-100 text-smart-red flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h2
              id="clear-build-modal-title"
              className="text-base font-extrabold text-slate-900"
            >
              Xóa tất cả thiết bị đã chọn?
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Đóng hộp thoại"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/80 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
          <p>
            Bạn sắp gỡ bỏ toàn bộ{' '}
            <strong className="text-smart-navy font-extrabold">
              {totalItemsCount} thiết bị
            </strong>{' '}
            đã chọn (bao gồm linh kiện cốt lõi, ổ lưu trữ và thiết bị ngoại vi) khỏi cấu hình PC Builder hiện tại.
          </p>
          <p className="text-xs text-slate-500">
            Cấu hình sau khi xóa sẽ trở về trạng thái trống để bạn bắt đầu chọn lại từ đầu.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            data-testid="builder-clear-cancel-btn"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition"
          >
            Hủy
          </button>
          <button
            type="button"
            data-testid="builder-clear-confirm-btn"
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-red hover:bg-red-700 text-white text-xs font-extrabold transition shadow-sm"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa tất cả</span>
          </button>
        </div>
      </div>
    </div>
  );
};
