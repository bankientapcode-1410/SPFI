import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Printer,
  Wrench,
  ShoppingBag,
  AlertTriangle,
  Clock,
  RefreshCw,
  Mail,
  ShieldCheck,
  Loader2,
  UserPlus,
  Award,
} from 'lucide-react';
import { CheckoutStepper } from '../components/CheckoutStepper';
import { OrderPrintInvoiceModal } from '../components/OrderPrintInvoiceModal';
import { orderService } from '@/services/orderService';
import { paymentService } from '@/services/paymentService';
import { useAuthStore } from '@/stores/useAuthStore';
import { calculateLoyaltyPoints } from '@/features/personalization/utils/loyaltyPoints';
import { isBuilderSlotCode } from '@/features/pc-builder/constants/slotConfig';
import { getProductImageFallback } from '@/utils/productImageFallback';
import {
  getOrderStatusMeta,
  getPaymentMethodLabel,
  getPaymentStatusMeta,
} from '@/utils/orderLabels';
import type { OrderResponseDTO } from '../types/checkout.types';

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);

export const OrderConfirmationPage: React.FC = () => {
  const { orderId } = useParams<{ orderId: string }>();
  const location = useLocation();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [order, setOrder] = useState<OrderResponseDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    void orderService
      .getOrderById(orderId)
      .then((res) => {
        if (!cancelled) {
          setOrder(res.data);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const msg = (err as { response?: { data?: { message?: string } } })
            ?.response?.data?.message;
          setError(msg || 'Không thể tải thông tin đơn hàng.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const builderUrl = useMemo(() => {
    if (!order?.items?.length) return '/builder';
    const parts = order.items
      .filter((item) => isBuilderSlotCode(item.category_code))
      .map((item) => `${item.product_id}:${item.quantity}`);
    return parts.length > 0 ? `/builder?items=${parts.join(',')}` : '/builder';
  }, [order]);

  const handleRetryVNPay = async () => {
    if (!order) return;
    setIsActionLoading(true);
    setActionError(null);
    try {
      const res = await paymentService.retryVNPayPayment(order.order_id);
      if (res.data?.payment_url) {
        paymentService.redirectToGateway(res.data.payment_url);
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setActionError(msg || 'Không thể khởi tạo lại thanh toán VNPAY.');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRefreshStatus = async () => {
    if (!order) return;
    setIsActionLoading(true);
    setActionError(null);
    try {
      const res = await orderService.getOrderById(order.order_id);
      setOrder(res.data);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setActionError(msg || 'Không thể cập nhật trạng thái đơn hàng.');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleCancelUnpaid = async () => {
    if (!order) return;
    setIsActionLoading(true);
    setActionError(null);
    try {
      const res = await orderService.cancelUnpaidOrder(order.order_id);
      setOrder(res.data);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setActionError(msg || 'Không thể hủy đơn hàng.');
    } finally {
      setIsActionLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center space-y-3">
        <Loader2 className="w-10 h-10 text-smart-blue animate-spin mx-auto" />
        <p className="text-sm font-semibold text-slate-500">
          Đang tải chi tiết đơn hàng...
        </p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="bg-white rounded-3xl border border-red-200 p-8 text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-smart-red mx-auto" />
          <h1 className="text-xl font-black text-smart-navy">
            Không tìm thấy đơn hàng
          </h1>
          <p className="text-sm text-slate-600">{error}</p>
          <Link
            to="/products"
            className="inline-block px-5 py-2.5 rounded-xl bg-smart-blue text-white text-sm font-bold hover:bg-blue-700"
          >
            Quay lại trang sản phẩm
          </Link>
        </div>
      </div>
    );
  }

  const isVNPayOrder = order.payment_gateway === 'VNPAY';
  const isUnpaidPendingVNPay =
    isVNPayOrder &&
    order.status === 'PENDING' &&
    order.payment_status === 'UNPAID';
  // VNPayReturnPage báo khách đã trả tiền nhưng IPN chưa về: không mời thanh toán lại.
  const isAwaitingIpn =
    isUnpaidPendingVNPay &&
    (location.state as { awaitingIpn?: boolean } | null)?.awaitingIpn === true;
  const orderStatusMeta = getOrderStatusMeta(order.status);
  const paymentStatusMeta = getPaymentStatusMeta(order.payment_status);
  const bannerTitle =
    order.status === 'PENDING'
      ? 'Đặt hàng thành công!'
      : order.status === 'CANCELLED'
      ? 'Đơn hàng đã bị hủy'
      : orderStatusMeta.label;

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
      <CheckoutStepper currentStep={3} />

      {/* Header Confirmation Banner */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                order.status === 'CANCELLED'
                  ? 'bg-red-50 text-smart-red'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              {order.status === 'CANCELLED' ? (
                <AlertTriangle className="w-7 h-7" />
              ) : (
                <CheckCircle2 className="w-7 h-7" />
              )}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-smart-navy">
                {bannerTitle}
              </h1>
              {order.status === 'PENDING' && (
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-smart-blue" />
                  <span>
                    Email xác nhận sẽ được gửi tới{' '}
                    <strong>{order.recipient_email}</strong>
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="open-print-invoice-btn"
              onClick={() => setIsPrintModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 transition"
            >
              <Printer className="w-4 h-4" />
              <span>In hóa đơn / Đơn hàng</span>
            </button>
            <Link
              to={builderUrl}
              data-testid="open-in-builder-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-smart-cyan text-xs font-bold transition"
            >
              <Wrench className="w-4 h-4" />
              <span>Xem cấu hình trong PC Builder</span>
            </Link>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 rounded-2xl border border-slate-200 p-4 text-xs">
          <div>
            <span className="text-slate-500 block">Mã đơn hàng</span>
            <span
              data-testid="confirm-order-code"
              className="font-black text-smart-navy text-sm"
            >
              #{order.order_code}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Thời gian đặt</span>
            <span className="font-bold text-slate-800">{order.created_at}</span>
          </div>
          <div>
            <span className="text-slate-500 block">Tổng thanh toán</span>
            <span className="font-black text-smart-red text-sm">
              {formatVND(order.total_amount)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Phương thức</span>
            <span className="font-bold text-slate-800">
              {getPaymentMethodLabel(order.payment_method)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Trạng thái</span>
            <span className="inline-flex flex-wrap items-center gap-1 font-black text-smart-blue">
              <span>{orderStatusMeta.label}</span>
              <span>•</span>
              <span>{paymentStatusMeta.label}</span>
            </span>
          </div>
        </div>

        {/* VNPAY Status / Retry Banner */}
        {isVNPayOrder && order.payment_status === 'PAID' && (
          <div
            data-testid="confirm-vnpay-paid-badge"
            className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-emerald-800"
          >
            <div className="flex items-center gap-2 font-bold">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <span>Đã thanh toán thành công qua VNPAY</span>
              {order.vnp_transaction_no && (
                <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200 font-mono text-xs">
                  Mã GD: {order.vnp_transaction_no}
                </span>
              )}
            </div>
            {order.paid_at && (
              <span className="text-xs text-emerald-700">
                Thời điểm: {order.paid_at}
              </span>
            )}
          </div>
        )}

        {isAwaitingIpn && (
          <div
            data-testid="confirm-vnpay-awaiting-ipn-box"
            className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-amber-900">
                <Clock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-black">
                    Đang chờ VNPAY xác nhận thanh toán
                  </div>
                  <div className="text-xs text-amber-800">
                    Giao dịch của bạn đã thành công. Vui lòng không thanh toán lại.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={isActionLoading}
                onClick={() => void handleRefreshStatus()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-amber-300 text-amber-900 text-xs font-bold transition"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isActionLoading ? 'animate-spin' : ''}`}
                />
                <span>Cập nhật trạng thái</span>
              </button>
            </div>
            {actionError && (
              <p className="text-xs font-semibold text-smart-red">
                {actionError}
              </p>
            )}
          </div>
        )}

        {isUnpaidPendingVNPay && !isAwaitingIpn && (
          <div
            data-testid="confirm-vnpay-pending-box"
            className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-amber-900">
                <Clock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-black">
                    Chờ thanh toán VNPAY Sandbox
                  </div>
                  <div className="text-xs text-amber-800">
                    Đơn hàng đang giữ hàng cho bạn
                    {order.payment_expires_at
                      ? ` đến ${order.payment_expires_at}`
                      : ''}
                    .
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => void handleRetryVNPay()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-red hover:bg-red-700 text-white text-xs font-black transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Thanh toán lại qua VNPAY</span>
                </button>
                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => void handleCancelUnpaid()}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-amber-300 text-amber-900 text-xs font-bold transition"
                >
                  Hủy đơn hàng
                </button>
              </div>
            </div>
            {actionError && (
              <p className="text-xs font-semibold text-smart-red">
                {actionError}
              </p>
            )}
          </div>
        )}

        {order.status === 'CANCELLED' && order.cancel_reason && (
          <div
            data-testid="confirm-cancel-reason-box"
            className="bg-red-50 border border-red-200 rounded-2xl p-3.5 text-xs text-red-900 font-semibold"
          >
            Lý do hủy đơn: {order.cancel_reason}
          </div>
        )}

        {order.compatibility_bypassed && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-3.5 text-xs text-red-900 font-semibold">
            Lưu ý kỹ thuật: Đơn hàng này đã được xác nhận mua lẻ với cấu hình có cảnh báo không tương thích phần cứng.
          </div>
        )}

        {isAuthenticated &&
          order.status !== 'CANCELLED' &&
          (order.points_earned ?? 0) > 0 && (
          <div
            data-testid="confirm-loyalty-earned-badge"
            className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-800"
          >
            <div className="flex items-center gap-2 font-bold">
              <Award className="w-4 h-4 text-emerald-600" />
              <span>
                +{(order.points_earned ?? 0).toLocaleString('vi-VN')} điểm SmartPC đã được cộng vào tài khoản
              </span>
            </div>
            <Link
              to="/account?tab=loyalty"
              className="text-xs font-bold text-emerald-700 hover:underline"
            >
              Xem điểm thưởng
            </Link>
          </div>
        )}

        {isAuthenticated &&
          isUnpaidPendingVNPay &&
          calculateLoyaltyPoints(order.total_amount) > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 text-xs text-blue-900 font-semibold flex items-center gap-2">
              <Award className="w-4 h-4 text-smart-blue flex-shrink-0" />
              <span>
                Bạn sẽ nhận +{calculateLoyaltyPoints(order.total_amount).toLocaleString('vi-VN')} điểm sau khi thanh toán thành công.
              </span>
            </div>
          )}

        {!isAuthenticated && (
          <div
            data-testid="confirm-guest-login-banner"
            className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-800">
              <UserPlus className="w-5 h-5 text-smart-blue flex-shrink-0 mt-0.5" />
              <p className="leading-snug">
                Đăng ký / Đăng nhập SmartPC để lưu lịch sử mua hàng, dùng mã giảm giá và tích điểm thưởng cho đơn tiếp theo.
              </p>
            </div>
            <Link
              to="/register"
              className="px-4 py-2 rounded-xl bg-smart-blue hover:bg-blue-700 text-white text-xs font-bold whitespace-nowrap transition self-start sm:self-center"
            >
              Đăng ký ngay
            </Link>
          </div>
        )}
      </div>

      {/* Items & Shipping */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-sm">
          <h2 className="text-base font-black text-smart-navy">
            Linh kiện trong đơn ({order.items.length} dòng)
          </h2>
          <div className="divide-y divide-slate-100">
            {order.items.map((item) => (
              <div
                key={item.order_detail_id}
                className="py-3 flex items-center gap-3.5"
              >
                <img
                  src={
                    item.image_url ||
                    getProductImageFallback(item.category_code)
                  }
                  alt={item.product_name}
                  className="w-14 h-14 rounded-xl bg-slate-50 border border-slate-200 object-contain p-1 flex-shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-smart-blue">
                    {item.category_code}
                  </div>
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {item.product_name}
                  </div>
                  <div className="text-xs text-slate-500">
                    SL: {item.quantity} × {formatVND(item.unit_price)}
                  </div>
                </div>
                <div className="text-sm font-black text-slate-900 whitespace-nowrap">
                  {formatVND(item.line_total)}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3 shadow-sm text-xs sm:text-sm">
            <h2 className="text-base font-black text-smart-navy">
              Thông tin giao hàng
            </h2>
            <div>
              <span className="text-slate-500">Người nhận:</span>{' '}
              <strong className="text-slate-900">{order.recipient_name}</strong>
            </div>
            <div>
              <span className="text-slate-500">Số điện thoại:</span>{' '}
              <strong className="text-slate-900">{order.phone}</strong>
            </div>
            <div>
              <span className="text-slate-500">Địa chỉ:</span>{' '}
              <span className="text-slate-800">{order.shipping_address}</span>
            </div>
            {(order.shipping_carrier || order.tracking_code) && (
              <div data-testid="confirm-shipping-tracking">
                <span className="text-slate-500">Vận chuyển:</span>{' '}
                <strong className="text-slate-900 font-mono">
                  {[order.shipping_carrier, order.tracking_code]
                    .filter(Boolean)
                    .join(' — ')}
                </strong>
              </div>
            )}
            {order.note && (
              <div>
                <span className="text-slate-500">Ghi chú:</span>{' '}
                <span className="text-slate-700">{order.note}</span>
              </div>
            )}
          </div>

          <Link
            to="/products"
            className="w-full py-3 px-4 rounded-2xl bg-smart-blue hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Tiếp tục mua sắm</span>
          </Link>
        </div>
      </div>

      <OrderPrintInvoiceModal
        isOpen={isPrintModalOpen}
        order={order}
        onClose={() => setIsPrintModalOpen(false)}
      />
    </div>
  );
};
