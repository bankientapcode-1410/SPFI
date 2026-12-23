import React, { useEffect, useState } from 'react';
import { AlertOctagon, X } from 'lucide-react';
import type { ApiErrorDetail } from '@/features/product-catalog/types/product.types';

export interface CompatibilityBlockerModalProps {
  isOpen: boolean;
  errors: ApiErrorDetail[];
  isSubmitting: boolean;
  onBackToCart: () => void;
  onConfirmBuySeparately: () => void;
}

export const CompatibilityBlockerModal: React.FC<
  CompatibilityBlockerModalProps
> = ({
  isOpen,
  errors,
  isSubmitting,
  onBackToCart,
  onConfirmBuySeparately,
}) => {
  const [ackChecked, setAckChecked] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAckChecked(false);
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      data-testid="compatibility-blocker-modal"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-3xl border border-red-200 max-w-lg w-full p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-red-100 text-smart-red flex items-center justify-center flex-shrink-0">
              <AlertOctagon className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-black text-smart-red">
                Phát hiện linh kiện không tương thích!
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Hệ thống Rule Engine phát hiện xung đột phần cứng trong giỏ hàng của bạn. Bạn có chắc chắn muốn mua lẻ không?
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToCart}
            aria-label="Đóng cảnh báo"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-2 max-h-52 overflow-y-auto">
          {errors.map((err, idx) => (
            <div
              key={`${err.field || 'err'}-${idx}`}
              className="text-xs font-semibold text-red-900 flex items-start gap-2"
            >
              <span className="text-smart-red font-black">•</span>
              <span>{err.message}</span>
            </div>
          ))}
        </div>

        <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={ackChecked}
            onChange={(e) => setAckChecked(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-slate-300 text-smart-red focus:ring-smart-red"
          />
          <span>
            Tôi hiểu các linh kiện này không tương thích và xác nhận mua lẻ
          </span>
        </label>

        <div className="flex flex-col sm:flex-row justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onBackToCart}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold transition"
          >
            Quay lại Giỏ hàng
          </button>
          <button
            type="button"
            data-testid="confirm-buy-separately-btn"
            disabled={!ackChecked || isSubmitting}
            onClick={onConfirmBuySeparately}
            className="px-5 py-2.5 rounded-xl bg-smart-red hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs sm:text-sm font-black transition"
          >
            {isSubmitting ? 'Đang xử lý...' : 'Xác nhận mua lẻ'}
          </button>
        </div>
      </div>
    </div>
  );
};
