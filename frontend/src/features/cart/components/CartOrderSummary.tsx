import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Tag, X, Zap, ShieldCheck, LogIn } from 'lucide-react';
import type { CartEvaluationResponseDTO } from '../types/cart.types';
import { voucherService } from '@/services/voucherService';
import { useCartStore } from '@/stores/useCartStore';
import { useAuthStore } from '@/stores/useAuthStore';

export interface CartOrderSummaryProps {
  selectedItemsCount: number;
  selectedSubtotal: number;
  hasStockIssues: boolean;
  evaluation: CartEvaluationResponseDTO | null;
  onProceedToCheckout: () => void;
}

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);

export const CartOrderSummary: React.FC<CartOrderSummaryProps> = ({
  selectedItemsCount,
  selectedSubtotal,
  hasStockIssues,
  evaluation,
  onProceedToCheckout,
}) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const appliedVoucherCode = useCartStore((s) => s.appliedVoucherCode);
  const appliedDiscountAmount = useCartStore((s) => s.appliedDiscountAmount);
  const setAppliedVoucher = useCartStore((s) => s.setAppliedVoucher);

  const [voucherInput, setVoucherInput] = useState(appliedVoucherCode || '');
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [voucherDescription, setVoucherDescription] = useState<string | null>(
    null
  );
  const [isApplying, setIsApplying] = useState(false);

  const effectiveDiscount =
    isAuthenticated && appliedVoucherCode
      ? Math.min(appliedDiscountAmount, selectedSubtotal)
      : 0;
  const finalTotal = Math.max(0, selectedSubtotal - effectiveDiscount);

  const handleApplyVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = voucherInput.trim().toUpperCase();
    if (!code) {
      setVoucherError('Vui lòng nhập mã giảm giá.');
      return;
    }
    setIsApplying(true);
    setVoucherError(null);
    try {
      const res = await voucherService.previewVoucher(code, selectedSubtotal);
      setAppliedVoucher(res.data.voucher_code, res.data.discount_amount);
      setVoucherDescription(res.data.description);
      setVoucherInput(res.data.voucher_code);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setVoucherError(msg || 'Mã giảm giá không hợp lệ hoặc chưa đủ điều kiện.');
      setAppliedVoucher(null, 0);
      setVoucherDescription(null);
    } finally {
      setIsApplying(false);
    }
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucher(null, 0);
    setVoucherDescription(null);
    setVoucherError(null);
    setVoucherInput('');
  };

  const telemetry = evaluation?.power_telemetry;
  const psuLoad = telemetry?.psu_load_percent ?? null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-sm sticky top-28">
      <h2 className="text-base font-black text-smart-navy">
        Tóm tắt giỏ hàng & Thanh toán
      </h2>

      {/* Power Budget Telemetry */}
      {evaluation?.has_hardware_items && telemetry && (
        <div
          data-testid="cart-power-telemetry"
          className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 space-y-2"
        >
          <div className="flex items-center justify-between text-xs font-bold text-slate-700">
            <span className="flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              <span>Công suất ước tính (TDP)</span>
            </span>
            <span className="text-smart-navy">{telemetry.estimated_tdp_w}W</span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Nguồn khuyến nghị tối thiểu</span>
            <span className="font-bold text-slate-700">
              {telemetry.recommended_psu_w}W
            </span>
          </div>
          {telemetry.selected_psu_wattage_w != null && psuLoad != null ? (
            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-[11px] font-semibold">
                <span>Nguồn đã chọn: {telemetry.selected_psu_wattage_w}W</span>
                <span
                  className={
                    telemetry.power_status === 'OVERLOAD'
                      ? 'text-smart-red'
                      : telemetry.power_status === 'TIGHT'
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                  }
                >
                  Tải {psuLoad}% ({telemetry.power_status})
                </span>
              </div>
              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    telemetry.power_status === 'OVERLOAD'
                      ? 'bg-smart-red'
                      : telemetry.power_status === 'TIGHT'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(4, psuLoad))}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-amber-700 font-medium">
              Chưa chọn nguồn (PSU) trong giỏ hàng.
            </div>
          )}
        </div>
      )}

      {/* Voucher Gate */}
      {isAuthenticated ? (
        <form onSubmit={(e) => void handleApplyVoucher(e)} className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            Mã giảm giá / Voucher SmartPC
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={voucherInput}
                onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                placeholder="VD: SMARTAI500, SMARTPC10..."
                className="w-full pl-8 pr-3 py-2 text-xs font-bold uppercase border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue"
              />
            </div>
            <button
              type="submit"
              disabled={isApplying || selectedItemsCount === 0}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold transition whitespace-nowrap"
            >
              {isApplying ? 'Đang kiểm...' : 'Áp dụng'}
            </button>
          </div>

          {voucherError && (
            <p className="text-xs font-semibold text-smart-red">{voucherError}</p>
          )}

          {appliedVoucherCode && (
            <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl text-xs">
              <div className="min-w-0">
                <div className="font-black">Đã áp dụng {appliedVoucherCode}</div>
                {voucherDescription && (
                  <div className="text-[11px] truncate">{voucherDescription}</div>
                )}
              </div>
              <button
                type="button"
                onClick={handleRemoveVoucher}
                aria-label="Gỡ mã giảm giá"
                className="p-1 hover:bg-emerald-100 rounded-lg"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </form>
      ) : (
        <div
          data-testid="cart-voucher-login-prompt"
          className="rounded-xl border border-blue-200/80 bg-blue-50/70 p-3.5 space-y-2"
        >
          <div className="flex items-start gap-2 text-xs text-slate-700">
            <Tag className="w-4 h-4 text-smart-blue flex-shrink-0 mt-0.5" />
            <p className="leading-snug">
              Đăng nhập để áp dụng mã giảm giá &amp; tích điểm thưởng SmartPC cho đơn hàng này.
            </p>
          </div>
          <Link
            to="/login?redirect=/cart"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-smart-blue hover:text-blue-800"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Đăng nhập ngay</span>
          </Link>
        </div>
      )}

      {/* Price Breakdown */}
      <div className="border-t border-slate-100 pt-4 space-y-2.5 text-xs sm:text-sm">
        <div className="flex justify-between text-slate-600">
          <span>Tạm tính ({selectedItemsCount} sản phẩm)</span>
          <span className="font-bold text-slate-800">
            {formatVND(selectedSubtotal)}
          </span>
        </div>
        {effectiveDiscount > 0 && (
          <div className="flex justify-between text-emerald-700 font-semibold">
            <span>Giảm giá ({appliedVoucherCode})</span>
            <span>-{formatVND(effectiveDiscount)}</span>
          </div>
        )}
        <div className="flex justify-between text-slate-600">
          <span>Phí vận chuyển dự kiến</span>
          <span className="font-bold text-emerald-600">MIỄN PHÍ</span>
        </div>
        <div className="border-t border-slate-100 pt-3 flex items-baseline justify-between">
          <span className="font-extrabold text-slate-800">Tổng thanh toán</span>
          <span
            data-testid="cart-final-total"
            className="text-xl font-black text-smart-red"
          >
            {formatVND(finalTotal)}
          </span>
        </div>
      </div>

      {hasStockIssues && (
        <div className="text-xs font-semibold text-smart-red bg-red-50 border border-red-200 rounded-xl px-3 py-2">
          Vui lòng điều chỉnh hoặc bỏ chọn sản phẩm hết hàng / vượt tồn kho trước khi thanh toán.
        </div>
      )}

      <button
        type="button"
        data-testid="proceed-checkout-btn"
        disabled={selectedItemsCount === 0 || hasStockIssues}
        onClick={onProceedToCheckout}
        className="w-full py-3.5 px-4 rounded-xl bg-smart-red hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-500/20 disabled:shadow-none transition"
      >
        <span>TIẾN HÀNH THANH TOÁN</span>
        <ArrowRight className="w-4 h-4" />
      </button>

      <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
        <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
        <span>Hỗ trợ VNPAY-QR, Thẻ ATM/Quốc tế (Sandbox) & COD đồng kiểm.</span>
      </div>
    </div>
  );
};
