import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepFocus } from '@/hooks/useFieldErrors';
import { Lock, Tag, AlertTriangle, X, LogIn, Award } from 'lucide-react';
import type { StoredCartItem } from '@/stores/useCartStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type { PaymentMethod } from '../types/checkout.types';
import { calculateLoyaltyPoints } from '@/features/personalization/utils/loyaltyPoints';
import { getProductImageFallback } from '@/utils/productImageFallback';

export interface CheckoutSummaryCardProps {
  selectedItems: StoredCartItem[];
  subtotalAmount: number;
  appliedVoucherCode: string | null;
  discountAmount: number;
  paymentMethod: PaymentMethod;
  stockErrors: Record<string, string>;
  isSubmitting: boolean;
  onApplyVoucher: (code: string) => Promise<void>;
  onRemoveVoucher: () => void;
  onSubmit: () => void;
}

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);

export const CheckoutSummaryCard: React.FC<CheckoutSummaryCardProps> = ({
  selectedItems,
  subtotalAmount,
  appliedVoucherCode,
  discountAmount,
  paymentMethod,
  stockErrors,
  isSubmitting,
  onApplyVoucher,
  onRemoveVoucher,
  onSubmit,
}) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [voucherCodeInput, setVoucherCodeInput] = useState(
    appliedVoucherCode || ''
  );
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  const effectiveDiscount =
    isAuthenticated && appliedVoucherCode
      ? Math.min(discountAmount, subtotalAmount)
      : 0;
  const totalAmount = Math.max(0, subtotalAmount - effectiveDiscount);
  const expectedPoints = calculateLoyaltyPoints(totalAmount);
  const hasStockShortage = Object.keys(stockErrors).length > 0;
  const isVNPay = paymentMethod === 'TRANSFER' || paymentMethod === 'CARD';

  const handleVoucherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = voucherCodeInput.trim().toUpperCase();
    if (!clean) {
      setVoucherError('Vui lòng nhập mã giảm giá.');
      return;
    }
    setIsApplying(true);
    setVoucherError(null);
    try {
      await onApplyVoucher(clean);
      setVoucherCodeInput(clean);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setVoucherError(msg || 'Mã giảm giá không hợp lệ hoặc hết lượt.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-sm sticky top-28">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <h2 className="text-base font-black text-smart-navy">
          Giỏ hàng của bạn ({selectedItems.length} món)
        </h2>
        <Link
          to="/cart"
          className="text-xs font-bold text-smart-blue hover:underline"
        >
          Chỉnh sửa
        </Link>
      </div>

      {/* Selected Items */}
      <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
        {selectedItems.map((item) => {
          const shortageMsg = stockErrors[item.product_id];
          return (
            <div
              key={item.product_id}
              data-testid={`checkout-item-${item.product_id}`}
              className={`p-2.5 rounded-xl border transition ${
                shortageMsg
                  ? 'border-smart-red bg-red-50/70'
                  : 'border-slate-100 bg-slate-50/60'
              }`}
            >
              <div className="flex items-center gap-3">
                <img
                  src={
                    item.image_url ||
                    getProductImageFallback(item.category_code)
                  }
                  alt={item.name}
                  className="w-12 h-12 rounded-lg bg-white border border-slate-200 object-contain p-1 flex-shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-slate-900 line-clamp-1">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    SL: {item.quantity} × {formatVND(item.unit_price)}
                  </div>
                </div>
                <div className="text-xs font-black text-slate-800 whitespace-nowrap">
                  {formatVND(item.line_total)}
                </div>
              </div>
              {shortageMsg && (
                <div className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-smart-red">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{shortageMsg}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {hasStockShortage && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-2">
          <div className="text-xs font-bold text-smart-red">
            Một hoặc nhiều sản phẩm trong đơn không đủ tồn kho tại thời điểm đặt hàng.
          </div>
          <Link
            to="/cart"
            className="inline-block text-xs font-black text-white bg-smart-red px-3 py-1.5 rounded-lg hover:bg-red-700 transition"
          >
            Quay lại Giỏ hàng để điều chỉnh
          </Link>
        </div>
      )}

      {/* Voucher Gate */}
      {isAuthenticated ? (
        <form onSubmit={(e) => void handleVoucherSubmit(e)} className="space-y-2">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={voucherCodeInput}
                onChange={(e) =>
                  setVoucherCodeInput(e.target.value.toUpperCase())
                }
                placeholder="Mã giảm giá..."
                className="w-full pl-8 pr-2 py-2 text-xs font-bold uppercase border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue"
              />
            </div>
            <button
              type="submit"
              disabled={isApplying}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
            >
              {isApplying ? '...' : 'ÁP DỤNG'}
            </button>
          </div>
          {voucherError && (
            <p className="text-xs font-semibold text-smart-red">{voucherError}</p>
          )}
          {appliedVoucherCode && (
            <div className="flex items-center justify-between text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg font-bold">
              <span>Đã áp dụng mã {appliedVoucherCode}</span>
              <button
                type="button"
                onClick={() => {
                  setVoucherCodeInput('');
                  onRemoveVoucher();
                }}
                aria-label="Xóa voucher"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </form>
      ) : (
        <div
          data-testid="checkout-voucher-login-prompt"
          className="rounded-xl border border-blue-200/80 bg-blue-50/70 p-3 space-y-1.5"
        >
          <p className="text-xs text-slate-700 leading-snug">
            Đăng nhập để áp dụng mã giảm giá &amp; tích điểm thưởng SmartPC.
          </p>
          <Link
            to="/login?redirect=/checkout"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-smart-blue hover:text-blue-800"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Đăng nhập ngay</span>
          </Link>
        </div>
      )}

      {/* Totals */}
      <div className="border-t border-slate-100 pt-4 space-y-2 text-xs sm:text-sm">
        <div className="flex justify-between text-slate-600">
          <span>Tạm tính</span>
          <span className="font-bold text-slate-800">
            {formatVND(subtotalAmount)}
          </span>
        </div>
        {effectiveDiscount > 0 && (
          <div className="flex justify-between text-emerald-700 font-semibold">
            <span>Giảm giá voucher</span>
            <span>-{formatVND(effectiveDiscount)}</span>
          </div>
        )}
        <div className="flex justify-between text-slate-600">
          <span>Phí vận chuyển</span>
          <span className="font-bold text-emerald-600">MIỄN PHÍ</span>
        </div>
        <div className="border-t border-slate-100 pt-3 flex items-baseline justify-between">
          <span className="font-extrabold text-slate-800">Tổng thanh toán</span>
          <span
            data-testid="checkout-total-amount"
            className="text-xl font-black text-smart-red"
          >
            {formatVND(totalAmount)}
          </span>
        </div>
        {isAuthenticated && expectedPoints > 0 && (
          <div
            data-testid="checkout-expected-points"
            className="flex items-center justify-between text-xs text-emerald-700 bg-emerald-50/80 border border-emerald-200 rounded-lg px-2.5 py-1.5 font-semibold"
          >
            <span className="inline-flex items-center gap-1">
              <Award className="w-3.5 h-3.5" />
              <span>Điểm thưởng dự kiến</span>
            </span>
            <span className="font-mono font-bold tabular-nums">
              +{expectedPoints.toLocaleString('vi-VN')} điểm
            </span>
          </div>
        )}
      </div>

      <button
        type="button"
        data-testid="checkout-submit-btn"
        disabled={isSubmitting}
        onMouseDown={keepFocus}
        onClick={onSubmit}
        className="w-full py-3.5 px-4 rounded-xl bg-smart-red hover:bg-red-700 disabled:bg-slate-300 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-500/20 transition"
      >
        <Lock className="w-4 h-4" />
        <span>
          {isSubmitting
            ? 'Đang xử lý đơn hàng...'
            : isVNPay
              ? 'THANH TOÁN QUA VNPAY'
              : 'ĐẶT HÀNG NGAY'}
        </span>
      </button>
    </div>
  );
};
