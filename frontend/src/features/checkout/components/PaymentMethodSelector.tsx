import React from 'react';
import { QrCode, CreditCard, Truck, CalendarClock, Lock, AlertTriangle } from 'lucide-react';
import type { PaymentChannel, PaymentMethod } from '../types/checkout.types';
import { VNPaySandboxGuideCard } from './VNPaySandboxGuideCard';

export interface PaymentMethodSelectorProps {
  selectedMethod: PaymentMethod;
  selectedChannel: PaymentChannel;
  gatewayError?: string | null;
  onSelect: (method: PaymentMethod, channel: PaymentChannel) => void;
}

export const PaymentMethodSelector: React.FC<PaymentMethodSelectorProps> = ({
  selectedMethod,
  selectedChannel,
  gatewayError,
  onSelect,
}) => {
  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-lg bg-smart-navy text-white text-xs font-black flex items-center justify-center">
            3
          </span>
          <h2 className="text-base sm:text-lg font-black text-smart-navy">
            Phương thức thanh toán
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
          <Lock className="w-3.5 h-3.5" />
          <span>BẢO MẬT MÃ HÓA</span>
        </span>
      </div>

      {gatewayError && (
        <div
          data-testid="payment-gateway-error"
          className="bg-red-50 border border-red-200 text-smart-red text-xs font-semibold rounded-xl p-3 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div>
            <div>{gatewayError}</div>
            <div className="text-[11px] text-red-700 mt-0.5">
              Bạn có thể cấu hình VNPAY_TMN_CODE & VNPAY_HASH_SECRET trong file .env hoặc chọn COD để tiếp tục.
            </div>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {/* 1. TRANSFER -> VNPAY-QR Sandbox */}
        <div
          className={`rounded-2xl border p-4 transition ${
            selectedMethod === 'TRANSFER'
              ? 'border-smart-blue bg-blue-50/40 ring-1 ring-smart-blue/20'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <label className="flex items-start justify-between gap-3 cursor-pointer">
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="payment_method"
                aria-label="Quét mã QR qua VNPAY-QR (Sandbox)"
                checked={selectedMethod === 'TRANSFER'}
                onChange={() => onSelect('TRANSFER', 'VNPAYQR')}
                className="mt-1 text-smart-blue focus:ring-smart-blue"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <QrCode className="w-4 h-4 text-smart-blue" />
                  <span className="font-extrabold text-sm text-slate-900">
                    Quét mã QR qua VNPAY-QR (Sandbox)
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-blue-100 text-smart-blue text-[10px] font-black uppercase">
                    KHUYẾN NGHỊ
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Chuyển hướng sang cổng VNPAY Sandbox hiển thị mã VNPAY-QR. Thời hạn giữ hàng & thanh toán: 15 phút.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold text-emerald-600 whitespace-nowrap">
              MIỄN PHÍ GIAO DỊCH
            </span>
          </label>

          {selectedMethod === 'TRANSFER' && (
            <div
              data-testid="vnpay-qr-panel"
              className="mt-3 pt-3 border-t border-blue-200/70 space-y-2.5 pl-6"
            >
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { val: 'VNPAYQR' as const, label: 'Mở thẳng VNPAY-QR' },
                    { val: 'ALL' as const, label: 'Chọn linh hoạt trên cổng VNPAY' },
                  ]
                ).map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => onSelect('TRANSFER', opt.val)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      selectedChannel === opt.val
                        ? 'bg-smart-blue text-white border-smart-blue'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-smart-blue'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <VNPaySandboxGuideCard />
            </div>
          )}
        </div>

        {/* 2. CARD -> ATM / Visa / MasterCard VNPAY Sandbox */}
        <div
          className={`rounded-2xl border p-4 transition ${
            selectedMethod === 'CARD'
              ? 'border-smart-blue bg-blue-50/40 ring-1 ring-smart-blue/20'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <label className="flex items-start justify-between gap-3 cursor-pointer">
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="payment_method"
                aria-label="Thẻ ATM Nội địa / Thẻ Quốc tế (VNPAY Sandbox)"
                checked={selectedMethod === 'CARD'}
                onChange={() => onSelect('CARD', 'VNBANK')}
                className="mt-1 text-smart-blue focus:ring-smart-blue"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CreditCard className="w-4 h-4 text-smart-blue" />
                  <span className="font-extrabold text-sm text-slate-900">
                    Thẻ ATM Nội địa / Thẻ Quốc tế (VNPAY Sandbox)
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Thanh toán qua cổng VNPAY Sandbox bằng thẻ Napas nội địa (NCB test) hoặc Visa / MasterCard / JCB.
                </p>
              </div>
            </div>
          </label>

          {selectedMethod === 'CARD' && (
            <div
              data-testid="vnpay-card-panel"
              className="mt-3 pt-3 border-t border-blue-200/70 space-y-2.5 pl-6"
            >
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { val: 'VNBANK' as const, label: 'Thẻ ATM Nội địa (VNBANK)' },
                    { val: 'INTCARD' as const, label: 'Thẻ Quốc tế (INTCARD)' },
                    { val: 'ALL' as const, label: 'Tất cả phương thức VNPAY' },
                  ]
                ).map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => onSelect('CARD', opt.val)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      selectedChannel === opt.val
                        ? 'bg-smart-blue text-white border-smart-blue'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-smart-blue'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <VNPaySandboxGuideCard />
            </div>
          )}
        </div>

        {/* 3. COD */}
        <label
          className={`block rounded-2xl border p-4 cursor-pointer transition ${
            selectedMethod === 'COD'
              ? 'border-smart-blue bg-blue-50/40 ring-1 ring-smart-blue/20'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="payment_method"
                aria-label="Thanh toán khi nhận hàng (COD)"
                checked={selectedMethod === 'COD'}
                onChange={() => onSelect('COD', 'ALL')}
                className="mt-1 text-smart-blue focus:ring-smart-blue"
              />
              <div>
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-slate-600" />
                  <span className="font-extrabold text-sm text-slate-900">
                    Thanh toán khi nhận hàng (COD)
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Kiểm tra ngoại quan seal linh kiện, quét mã serial với Shipper khi bàn giao tiền mặt hoặc quẹt thẻ POS.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
              Đồng kiểm ngoại quan
            </span>
          </div>
        </label>

        {/* 4. INSTALLMENT */}
        <label
          className={`block rounded-2xl border p-4 cursor-pointer transition ${
            selectedMethod === 'INSTALLMENT'
              ? 'border-smart-blue bg-blue-50/40 ring-1 ring-smart-blue/20'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="payment_method"
                aria-label="Trả góp 0% qua thẻ tín dụng / BNPL"
                checked={selectedMethod === 'INSTALLMENT'}
                onChange={() => onSelect('INSTALLMENT', 'ALL')}
                className="mt-1 text-smart-blue focus:ring-smart-blue"
              />
              <div>
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-slate-600" />
                  <span className="font-extrabold text-sm text-slate-900">
                    Trả góp 0% qua thẻ tín dụng / BNPL
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Kỳ hạn linh hoạt 3, 6, 9, 12 tháng. Thủ tục chuyển đổi tối ưu không cần thế chấp.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
              Duyệt 5 phút
            </span>
          </div>
        </label>
      </div>
    </section>
  );
};
