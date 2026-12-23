import React from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, AlertTriangle, CheckCircle2, Wrench } from 'lucide-react';
import type { CartEvaluationResponseDTO } from '../types/cart.types';

export interface CartCompatibilityBannerProps {
  evaluation: CartEvaluationResponseDTO | null;
  isEvaluating: boolean;
}

export const CartCompatibilityBanner: React.FC<CartCompatibilityBannerProps> = ({
  evaluation,
  isEvaluating,
}) => {
  if (isEvaluating) {
    return (
      <div
        data-testid="cart-compat-loading"
        className="bg-white border border-slate-200 rounded-2xl p-4 text-xs font-semibold text-slate-500 animate-pulse"
      >
        Đang kiểm tra tương thích phần cứng cho các linh kiện đã chọn...
      </div>
    );
  }

  if (!evaluation || !evaluation.has_hardware_items) {
    return null;
  }

  const errors = evaluation.compatibility?.errors ?? [];
  const warnings = evaluation.compatibility?.warnings ?? [];

  if (errors.length > 0) {
    return (
      <div
        data-testid="cart-compat-banner-error"
        className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertOctagon className="w-5 h-5 text-smart-red flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-black text-smart-red">
                Phát hiện {errors.length} xung đột tương thích phần cứng nghiêm trọng
              </h3>
              <p className="text-xs text-red-700 mt-0.5">
                Một số linh kiện trong giỏ không lắp vừa với nhau. Bạn có thể sửa nhanh trong PC Builder hoặc xác nhận mua lẻ ở bước thanh toán.
              </p>
            </div>
          </div>
          <Link
            to={evaluation.builder_fix_url || '/builder'}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-smart-red hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap transition self-start sm:self-center"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Chỉnh sửa trong PC Builder</span>
          </Link>
        </div>

        <ul className="space-y-1.5 pl-7 list-disc text-xs text-red-800 font-medium">
          {errors.map((err, idx) => (
            <li key={`${err.rule_id || 'err'}-${idx}`}>{err.message}</li>
          ))}
        </ul>
      </div>
    );
  }

  if (warnings.length > 0) {
    return (
      <div
        data-testid="cart-compat-banner-warning"
        className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-black text-amber-900">
                Có {warnings.length} lưu ý kỹ thuật về cấu hình ({warnings[0]?.rule_name})
              </h3>
              <ul className="mt-1 space-y-1 text-xs text-amber-800 list-disc pl-4">
                {warnings.map((w, idx) => (
                  <li key={`${w.rule_id || 'warn'}-${idx}`}>{w.message}</li>
                ))}
              </ul>
            </div>
          </div>
          <Link
            to={evaluation.builder_fix_url || '/builder'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold whitespace-nowrap transition self-start sm:self-center"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Tối ưu trong PC Builder</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="cart-compat-banner-ok"
      className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5 text-emerald-800 text-xs sm:text-sm font-bold">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
        <span>
          Các linh kiện đã chọn tương thích phần cứng hoàn toàn theo Rule Engine.
        </span>
      </div>
    </div>
  );
};
