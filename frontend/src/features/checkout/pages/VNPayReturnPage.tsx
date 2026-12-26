import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  ArrowRight,
  Loader2,
  AlertTriangle,
  QrCode,
  CreditCard,
} from 'lucide-react';
import { CheckoutStepper } from '../components/CheckoutStepper';
import { paymentService } from '@/services/paymentService';
import { orderService } from '@/services/orderService';
import { useCartStore } from '@/stores/useCartStore';
import type {
  PaymentChannel,
  VNPayCallbackResultDTO,
} from '../types/checkout.types';

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);

const RETRY_CHANNELS: Array<{
  value: PaymentChannel;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { value: 'VNPAYQR', label: 'VNPAY-QR', Icon: QrCode },
  { value: 'VNBANK', label: 'Thẻ ATM (NCB)', Icon: CreditCard },
  { value: 'INTCARD', label: 'Thẻ Quốc tế', Icon: CreditCard },
  { value: 'ALL', label: 'Chọn trên VNPAY', Icon: CreditCard },
];

const IPN_POLL_INTERVAL_MS = 3000;
const IPN_POLL_MAX_ATTEMPTS = 10;

export const VNPayReturnPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const fetchCart = useCartStore((s) => s.fetchCart);

  const [isLoading, setIsLoading] = useState(true);
  const [result, setResult] = useState<VNPayCallbackResultDTO | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [retryChannel, setRetryChannel] = useState<PaymentChannel>('VNBANK');
  const [isRetrying, setIsRetrying] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [ipnTimedOut, setIpnTimedOut] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: number | undefined;
    setIsLoading(true);
    setVerifyError(null);
    setIpnTimedOut(false);

    // Đơn chỉ chuyển PAID khi IPN về; Return URL có thể đến trước nên hỏi lại vài lần.
    const pollUntilIpnArrives = (attempt: number) => {
      if (attempt > IPN_POLL_MAX_ATTEMPTS) {
        setIpnTimedOut(true);
        return;
      }
      pollTimer = window.setTimeout(() => {
        void paymentService
          .verifyVNPayReturn(location.search)
          .then((res) => {
            if (cancelled) return;
            setResult(res.data);
            if (res.data.awaiting_ipn) {
              pollUntilIpnArrives(attempt + 1);
            }
          })
          .catch(() => {
            if (!cancelled) {
              pollUntilIpnArrives(attempt + 1);
            }
          });
      }, IPN_POLL_INTERVAL_MS);
    };

    void paymentService
      .verifyVNPayReturn(location.search)
      .then((res) => {
        if (cancelled) return;
        setResult(res.data);
        if (res.data.payment_succeeded) {
          void fetchCart().catch(() => {});
        }
        if (res.data.awaiting_ipn) {
          pollUntilIpnArrives(1);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = (err as { response?: { data?: { message?: string } } })
          ?.response?.data?.message;
        setVerifyError(
          msg ||
            'Không thể xác thực chữ ký giao dịch VNPAY. Vui lòng kiểm tra lại đơn hàng của bạn.'
        );
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
      window.clearTimeout(pollTimer);
    };
  }, [location.search, fetchCart]);

  const handleRetryPayment = async () => {
    if (!result?.order_id) return;
    setIsRetrying(true);
    setActionMsg(null);
    try {
      const res = await paymentService.retryVNPayPayment(
        result.order_id,
        retryChannel
      );
      if (res.data?.payment_url) {
        paymentService.redirectToGateway(res.data.payment_url);
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setActionMsg(msg || 'Không thể khởi tạo lại thanh toán VNPAY.');
    } finally {
      setIsRetrying(false);
    }
  };

  const handleCancelUnpaid = async () => {
    if (!result?.order_id) return;
    setIsCancelling(true);
    setActionMsg(null);
    try {
      await orderService.cancelUnpaidOrder(result.order_id);
      navigate(`/orders/${result.order_id}/confirmation`);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setActionMsg(msg || 'Không thể hủy đơn hàng chưa thanh toán.');
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <CheckoutStepper currentStep={3} />

      {isLoading ? (
        <div
          data-testid="vnpay-return-loading"
          className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3 shadow-sm"
        >
          <Loader2 className="w-10 h-10 text-smart-blue animate-spin mx-auto" />
          <h1 className="text-lg font-black text-smart-navy">
            Đang xác thực giao dịch VNPAY...
          </h1>
          <p className="text-xs text-slate-500">Vui lòng chờ trong giây lát.</p>
        </div>
      ) : verifyError || !result ? (
        <div
          data-testid="vnpay-return-error"
          className="bg-white rounded-3xl border border-red-200 p-8 text-center space-y-4 shadow-sm"
        >
          <div className="w-14 h-14 rounded-2xl bg-red-50 text-smart-red mx-auto flex items-center justify-center">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-black text-smart-red">
            Xác thực giao dịch không thành công
          </h1>
          <p className="text-sm text-slate-600">{verifyError}</p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              to="/cart"
              className="px-5 py-2.5 rounded-xl bg-smart-blue text-white text-sm font-bold hover:bg-blue-700 transition"
            >
              Quay lại Giỏ hàng
            </Link>
          </div>
        </div>
      ) : result.payment_succeeded ? (
        <div
          data-testid="vnpay-return-success"
          className="bg-white rounded-3xl border border-emerald-200 p-8 space-y-6 shadow-sm"
        >
          <div className="text-center space-y-2">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h1 className="text-2xl font-black text-emerald-700">
              Thanh toán VNPAY thành công!
            </h1>
            <p className="text-sm text-slate-600">{result.response_message}</p>
          </div>

          {result.awaiting_ipn && (
            <div
              data-testid="vnpay-awaiting-ipn"
              className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-2.5 text-xs sm:text-sm text-amber-900"
            >
              {ipnTimedOut ? (
                <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0" />
              ) : (
                <Loader2 className="w-5 h-5 text-amber-600 animate-spin flex-shrink-0" />
              )}
              <p>
                {ipnTimedOut
                  ? 'Xác nhận từ VNPAY đến chậm hơn bình thường. Đơn hàng sẽ tự cập nhật khi có xác nhận, vui lòng không thanh toán lại.'
                  : 'Đang chờ VNPAY gửi xác nhận để cập nhật đơn hàng. Vui lòng không thanh toán lại.'}
              </p>
            </div>
          )}

          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
            <div>
              <span className="text-slate-500 block text-xs">Mã đơn hàng</span>
              <span className="font-black text-smart-navy">
                #{result.order_code}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Số tiền đã thanh toán</span>
              <span className="font-black text-smart-blue">
                {result.amount != null ? formatVND(result.amount) : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Mã giao dịch VNPAY</span>
              <span className="font-bold text-slate-800">
                {result.vnp_transaction_no || result.vnp_txn_ref || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Ngân hàng / Loại thẻ</span>
              <span className="font-bold text-slate-800">
                {[result.vnp_bank_code, result.vnp_card_type]
                  .filter(Boolean)
                  .join(' • ') || 'VNPAY'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            {result.order_id && (
              <Link
                to={`/orders/${result.order_id}/confirmation`}
                state={{ awaitingIpn: result.awaiting_ipn }}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-smart-blue hover:bg-blue-700 text-white font-bold text-sm transition"
              >
                <span>Xem chi tiết đơn hàng</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
            <Link
              to="/products"
              className="px-5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition"
            >
              Tiếp tục mua sắm
            </Link>
          </div>
        </div>
      ) : !result.payment_succeeded && result.order_status === 'CANCELLED' ? (
        <div
          data-testid="vnpay-return-cancelled"
          className="bg-white rounded-3xl border border-red-200 p-8 space-y-6 shadow-sm"
        >
          <div className="text-center space-y-2">
            <div className="w-16 h-16 rounded-2xl bg-red-50 text-smart-red mx-auto flex items-center justify-center">
              <XCircle className="w-10 h-10" />
            </div>
            <h1 className="text-2xl font-black text-smart-navy">
              Đơn hàng đã bị hủy
            </h1>
            <p className="text-sm font-semibold text-smart-red">
              {result.response_message}
            </p>
            {result.order_code && (
              <p className="text-xs text-slate-500">
                Mã đơn hàng: <strong>#{result.order_code}</strong>
              </p>
            )}
          </div>

          {result.order_id && (
            <div className="flex justify-center">
              <Link
                to={`/orders/${result.order_id}/confirmation`}
                className="px-5 py-2.5 rounded-xl bg-smart-blue text-white text-sm font-bold hover:bg-blue-700 transition"
              >
                Xem trạng thái đơn hàng
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div
          data-testid="vnpay-return-failed"
          className="bg-white rounded-3xl border border-amber-200 p-8 space-y-6 shadow-sm"
        >
          <div className="text-center space-y-2">
            <div className="w-16 h-16 rounded-2xl bg-red-50 text-smart-red mx-auto flex items-center justify-center">
              <XCircle className="w-10 h-10" />
            </div>
            <h1 className="text-2xl font-black text-smart-navy">
              Thanh toán VNPAY chưa hoàn tất
            </h1>
            <p className="text-sm font-semibold text-smart-red">
              {result.response_message}
            </p>
            {result.order_code && (
              <p className="text-xs text-slate-500">
                Đơn hàng <strong>#{result.order_code}</strong> hiện vẫn giữ hàng cho bạn trong thời hạn thanh toán.
              </p>
            )}
          </div>

          {actionMsg && (
            <div className="bg-red-50 border border-red-200 text-smart-red text-xs font-semibold px-4 py-2.5 rounded-xl">
              {actionMsg}
            </div>
          )}

          {result.can_retry && result.order_id && (
            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="text-xs font-bold text-slate-700">
                Chọn kênh thanh toán VNPAY để thử lại:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {RETRY_CHANNELS.map(({ value, label, Icon }) => {
                  const active = retryChannel === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRetryChannel(value)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                        active
                          ? 'bg-smart-blue text-white border-smart-blue'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-smart-blue'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  data-testid="vnpay-retry-btn"
                  disabled={isRetrying}
                  onClick={() => void handleRetryPayment()}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-smart-red hover:bg-red-700 disabled:opacity-50 text-white font-black text-sm transition"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`}
                  />
                  <span>Thanh toán lại qua VNPAY</span>
                </button>

                <button
                  type="button"
                  data-testid="vnpay-cancel-order-btn"
                  disabled={isCancelling}
                  onClick={() => void handleCancelUnpaid()}
                  className="px-5 py-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-sm transition"
                >
                  {isCancelling ? 'Đang hủy đơn...' : 'Hủy đơn hàng'}
                </button>
              </div>
            </div>
          )}

          {!result.can_retry && result.order_id && (
            <div className="flex justify-center">
              <Link
                to={`/orders/${result.order_id}/confirmation`}
                className="px-5 py-2.5 rounded-xl bg-smart-blue text-white text-sm font-bold hover:bg-blue-700 transition"
              >
                Xem trạng thái đơn hàng
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
