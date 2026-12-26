import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  CheckCircle2,
  Truck,
  PackageCheck,
  XCircle,
  AlertTriangle,
  Lock,
  ExternalLink,
  Save,
  Loader2,
  RotateCcw,
  CheckSquare,
  Clock,
  CreditCard,
  Award,
} from 'lucide-react';
import type {
  AdminOrderDetail,
  AdminOrderSummary,
  AdminPaymentTransaction,
} from '../types/adminOrder.types';
import type { OrderStatus } from '@/features/checkout/types/checkout.types';
import {
  formatOrderDateTime,
  formatOrderVnd,
  getOrderStatusMeta,
  getPaymentMethodLabel,
  getPaymentStatusMeta,
  getRefundStatusMeta,
} from '@/utils/orderLabels';
import { orderAdminService } from '@/services/orderAdminService';
import { extractErrorMessage } from '@/services/authService';
import { FieldError } from '@/components/FieldError';
import { LoadErrorNotice } from '@/components/LoadErrorNotice';
import {
  INVALID_INPUT_CLASS,
  keepFocus,
  useFieldErrors,
} from '@/hooks/useFieldErrors';
import { getProductImageFallback } from '@/utils/productImageFallback';
import { validateAdminNote } from '../utils/orderValidation';
import { OrderStatusBadge } from './OrderStatusBadge';
import type { RefundModalMode } from './RefundModal';

const POLL_INTERVAL_MS = 3000;
const POLL_MAX_ATTEMPTS = 15;
const NOTE_FIELDS = ['admin_note'] as const;

interface OrderDetailDrawerProps {
  orderId: string | null;
  detail: AdminOrderDetail | null;
  isLoading: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  onClose: () => void;
  onDetailUpdated: (updated: AdminOrderDetail) => void;
  onRequestTransition: (
    order: AdminOrderSummary,
    targetStatus: Exclude<OrderStatus, 'PENDING' | 'CANCELLED'>
  ) => void;
  onRequestCancel: (order: AdminOrderSummary) => void;
  onRequestRefundAction: (
    transaction: AdminPaymentTransaction,
    mode: RefundModalMode
  ) => void;
  onRequestLockCustomer: (customer: {
    user_id: string;
    name: string;
    email: string;
  }) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function toSummaryFromDetail(d: AdminOrderDetail): AdminOrderSummary {
  return {
    order_id: d.order_id,
    order_code: d.order_code,
    user_id: d.user_id,
    is_guest_order: d.is_guest_order,
    recipient_name: d.recipient_name,
    phone: d.phone,
    recipient_email: d.recipient_email,
    status: d.status,
    payment_method: d.payment_method,
    payment_status: d.payment_status,
    payment_gateway: d.payment_gateway,
    shipping_method: d.shipping_method,
    shipping_carrier: d.shipping_carrier,
    tracking_code: d.tracking_code,
    total_amount: d.total_amount,
    discount_amount: d.discount_amount,
    item_count: d.items.reduce((sum, i) => sum + i.quantity, 0),
    compatibility_bypassed: d.compatibility_bypassed,
    refund_attention: d.refund_attention,
    email_status: d.email_status,
    created_at: d.created_at,
    updated_at: d.updated_at,
  };
}

export const OrderDetailDrawer: React.FC<OrderDetailDrawerProps> = ({
  orderId,
  detail,
  isLoading,
  loadError,
  onRetryLoad,
  onClose,
  onDetailUpdated,
  onRequestTransition,
  onRequestCancel,
  onRequestRefundAction,
  onRequestLockCustomer,
  onNotify,
}) => {
  const [adminNote, setAdminNote] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const pollAttemptsRef = useRef(0);

  const { errorOf, fieldProps, revealAll, showServerErrors, clearServerError, reset } =
    useFieldErrors<'admin_note'>({
      admin_note: validateAdminNote(adminNote),
    });

  useEffect(() => {
    setAdminNote(detail?.admin_note || '');
    reset();
  }, [detail?.order_id, detail?.admin_note]);

  useEffect(() => {
    pollAttemptsRef.current = 0;
  }, [orderId]);

  const hasPendingRefund = Boolean(
    detail?.payment_transactions.some(
      (tx) => tx.refund?.status === 'PENDING' || tx.refund?.status === 'SENDING'
    )
  );

  useEffect(() => {
    if (!orderId || !detail || !hasPendingRefund) return;
    if (pollAttemptsRef.current >= POLL_MAX_ATTEMPTS) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      pollAttemptsRef.current += 1;
      void orderAdminService
        .getOrderDetail(orderId)
        .then((res) => {
          if (!cancelled && res.success && res.data) {
            onDetailUpdated(res.data);
          }
        })
        .catch(() => {
          // Bỏ qua lỗi mạng thoáng qua trong lúc tự tải lại tiến độ hoàn tiền.
        });
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [orderId, detail, hasPendingRefund, onDetailUpdated]);

  useEffect(() => {
    if (!orderId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [orderId, onClose]);

  if (!orderId) return null;

  const isUnpaidVNPay =
    detail?.status === 'PENDING' &&
    detail.payment_gateway === 'VNPAY' &&
    detail.payment_status === 'UNPAID';

  const handleSaveNote = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detail) return;
    if (revealAll(e.currentTarget, NOTE_FIELDS)) return;

    setIsSavingNote(true);
    try {
      const res = await orderAdminService.updateAdminNote(
        detail.order_id,
        adminNote.trim()
      );
      if (res.success && res.data) {
        onDetailUpdated(res.data);
        onNotify('success', 'Đã lưu ghi chú nội bộ');
      }
    } catch (err) {
      if (!showServerErrors(err, e.currentTarget, NOTE_FIELDS)) {
        onNotify('error', extractErrorMessage(err, 'Không thể lưu ghi chú nội bộ'));
      }
    } finally {
      setIsSavingNote(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        data-testid="order-detail-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết đơn hàng"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-white flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <h2 className="text-lg font-semibold text-ink-primary font-mono truncate">
              {detail ? `#${detail.order_code}` : 'Chi tiết đơn hàng'}
            </h2>
            {detail && (
              <OrderStatusBadge
                status={detail.status}
                paymentStatus={detail.payment_status}
              />
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết đơn hàng"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs sm:text-sm">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-ink-muted">
              <Loader2 className="w-6 h-6 animate-spin text-smart-blue" />
              <span>Đang tải chi tiết đơn hàng...</span>
            </div>
          ) : loadError || !detail ? (
            <LoadErrorNotice
              variant="card"
              message={loadError || 'Không thể tải chi tiết đơn hàng'}
              onRetry={onRetryLoad}
            />
          ) : (
            <>
              {/* Action Bar */}
              {(detail.status === 'PENDING' ||
                detail.status === 'CONFIRMED' ||
                detail.status === 'SHIPPING') && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {detail.status === 'PENDING' && (
                      <button
                        type="button"
                        disabled={isUnpaidVNPay}
                        onClick={() =>
                          onRequestTransition(toSummaryFromDetail(detail), 'CONFIRMED')
                        }
                        title={
                          isUnpaidVNPay
                            ? 'Chờ khách hoàn tất thanh toán VNPAY'
                            : 'Xác nhận đơn'
                        }
                        className="px-3 py-1.5 rounded-lg bg-smart-blue hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Xác nhận đơn</span>
                      </button>
                    )}
                    {detail.status === 'CONFIRMED' && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestTransition(toSummaryFromDetail(detail), 'SHIPPING')
                        }
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                      >
                        <Truck className="w-4 h-4" />
                        <span>Bàn giao vận chuyển</span>
                      </button>
                    )}
                    {detail.status === 'SHIPPING' && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestTransition(toSummaryFromDetail(detail), 'DELIVERED')
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                      >
                        <PackageCheck className="w-4 h-4" />
                        <span>Xác nhận giao thành công</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRequestCancel(toSummaryFromDetail(detail))}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-red-50 text-red-700 border border-red-200 text-xs font-bold inline-flex items-center gap-1.5 transition"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Hủy đơn</span>
                  </button>

                  {isUnpaidVNPay && (
                    <p className="w-full text-xs text-amber-800 font-medium">
                      Chờ khách hoàn tất thanh toán VNPAY trước khi xác nhận đơn.
                    </p>
                  )}
                </div>
              )}

              {/* Cancel Reason Banner */}
              {detail.status === 'CANCELLED' && detail.cancel_reason && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs space-y-1">
                  <div className="font-bold">Lý do hủy đơn</div>
                  <p>{detail.cancel_reason}</p>
                </div>
              )}

              {/* Compatibility Warning */}
              {detail.compatibility_bypassed && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-smart-red" />
                    <span>Đơn hàng có bỏ qua cảnh báo tương thích</span>
                  </div>
                  {(detail.compatibility_snapshot?.errors || []).map((err, idx) =>
                    err.message ? (
                      <p key={`err-${idx}`} className="text-red-800">
                        • {err.message}
                      </p>
                    ) : null
                  )}
                  {(detail.compatibility_snapshot?.warnings || []).map((warn, idx) =>
                    warn.message ? (
                      <p key={`warn-${idx}`} className="text-amber-800">
                        • {warn.message}
                      </p>
                    ) : null
                  )}
                </div>
              )}

              {/* Recipient & Shipping */}
              <section className="p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                <h3 className="text-sm font-bold text-ink-primary">Thông tin giao hàng</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <span className="text-ink-muted">Người nhận:</span>{' '}
                    <strong className="text-ink-primary">{detail.recipient_name}</strong>
                  </div>
                  <div>
                    <span className="text-ink-muted">Số điện thoại:</span>{' '}
                    <strong className="font-mono text-ink-primary">{detail.phone}</strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-ink-muted">Email:</span>{' '}
                    <span className="text-ink-primary">{detail.recipient_email}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-ink-muted">Địa chỉ:</span>{' '}
                    <span className="text-ink-primary">{detail.shipping_address}</span>
                  </div>
                  <div>
                    <span className="text-ink-muted">Thanh toán:</span>{' '}
                    <span className="font-medium text-ink-primary">
                      {getPaymentMethodLabel(detail.payment_method)}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted">Email gần nhất:</span>{' '}
                    <span className="font-medium text-ink-primary">
                      {detail.email_status === 'SENT'
                        ? 'Đã gửi'
                        : detail.email_status === 'FAILED'
                        ? 'Gửi lỗi'
                        : 'Đang chờ'}
                    </span>
                  </div>
                  {(detail.shipping_carrier || detail.tracking_code) && (
                    <div className="sm:col-span-2">
                      <span className="text-ink-muted">Vận chuyển:</span>{' '}
                      <strong className="font-mono text-ink-primary">
                        {[detail.shipping_carrier, detail.tracking_code]
                          .filter(Boolean)
                          .join(' — ')}
                      </strong>
                    </div>
                  )}
                  {detail.note && (
                    <div className="sm:col-span-2">
                      <span className="text-ink-muted">Ghi chú khách hàng:</span>{' '}
                      <span className="text-ink-primary">{detail.note}</span>
                    </div>
                  )}
                </div>
              </section>

              {/* Customer Risk Card */}
              <section className="p-4 rounded-xl border border-slate-200 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-ink-primary">
                    Tài khoản khách hàng
                  </h3>
                  {!detail.customer_summary && (
                    <span className="spec-tag">Khách vãng lai</span>
                  )}
                </div>

                {detail.customer_summary && (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="font-bold text-ink-primary flex flex-wrap items-center gap-2">
                          <span>{detail.customer_summary.name}</span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-mono font-semibold">
                            <Award className="w-3 h-3" />
                            <span>
                              {detail.customer_summary.member_tier} ·{' '}
                              {detail.customer_summary.loyalty_points.toLocaleString('vi-VN')} điểm
                            </span>
                          </span>
                          {!detail.customer_summary.is_active && (
                            <span className="px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-smart-red text-[10px] font-bold">
                              Đã khóa
                            </span>
                          )}
                        </div>
                        <p className="text-ink-muted mt-0.5">
                          {detail.customer_summary.email}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to="/admin/users"
                          state={{ search: detail.customer_summary.email }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-ink-primary text-xs font-semibold transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Xem tài khoản</span>
                        </Link>
                        {detail.customer_summary.is_active && (
                          <button
                            type="button"
                            onClick={() =>
                              onRequestLockCustomer({
                                user_id: detail.customer_summary!.user_id,
                                name: detail.customer_summary!.name,
                                email: detail.customer_summary!.email,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold transition"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Khóa tài khoản</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                        <div className="text-ink-muted text-[11px]">Tổng đơn</div>
                        <div className="font-mono font-bold text-ink-primary text-sm">
                          {detail.customer_summary.total_orders}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                        <div className="text-ink-muted text-[11px]">Đơn đã hủy</div>
                        <div className="font-mono font-bold text-ink-primary text-sm">
                          {detail.customer_summary.cancelled_orders}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                        <div className="text-ink-muted text-[11px]">Không nhận hàng</div>
                        <div className="font-mono font-bold text-ink-primary text-sm">
                          {detail.customer_summary.failed_deliveries}
                        </div>
                      </div>
                    </div>

                    {detail.customer_summary.high_cancel_risk && (
                      <div
                        data-testid="customer-high-risk-alert"
                        className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold"
                      >
                        <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                        <span>
                          Khách không nhận hàng {detail.customer_summary.failed_deliveries} lần
                        </span>
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Items */}
              <section className="p-4 rounded-xl border border-slate-200 space-y-3">
                <h3 className="text-sm font-bold text-ink-primary">
                  Linh kiện trong đơn ({detail.items.length} dòng)
                </h3>
                <div className="divide-y divide-slate-100">
                  {detail.items.map((item) => (
                    <div key={item.order_detail_id} className="py-2.5 flex items-center gap-3">
                      <img
                        src={
                          item.image_url ||
                          getProductImageFallback(item.category_code)
                        }
                        alt={item.product_name}
                        className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-200 object-contain p-1 flex-shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-ink-primary truncate text-xs sm:text-sm">
                          {item.product_name}
                        </div>
                        <div className="text-xs text-ink-muted font-mono tabular-nums">
                          {item.quantity} × {formatOrderVnd(item.unit_price)}
                        </div>
                      </div>
                      <div className="font-mono tabular-nums font-semibold text-ink-primary whitespace-nowrap text-xs sm:text-sm">
                        {formatOrderVnd(item.line_total)}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="pt-3 border-t border-slate-100 text-xs space-y-1 text-right">
                  <div>
                    <span className="text-ink-muted">Tạm tính:</span>{' '}
                    <span className="font-mono tabular-nums">
                      {formatOrderVnd(detail.subtotal_amount)}
                    </span>
                  </div>
                  {detail.discount_amount > 0 && (
                    <div className="text-emerald-700">
                      Giảm giá{detail.voucher_code ? ` (${detail.voucher_code})` : ''}: -
                      <span className="font-mono tabular-nums">
                        {formatOrderVnd(detail.discount_amount)}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-ink-muted">Phí vận chuyển:</span>{' '}
                    <span className="font-mono tabular-nums">
                      {formatOrderVnd(detail.shipping_fee)}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-smart-red pt-1">
                    Tổng cộng:{' '}
                    <span className="font-mono tabular-nums">
                      {formatOrderVnd(detail.total_amount)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Payment Transactions & Refunds */}
              {detail.payment_transactions.length > 0 && (
                <section className="p-4 rounded-xl border border-slate-200 space-y-3">
                  <h3 className="text-sm font-bold text-ink-primary flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-smart-blue" />
                    <span>Giao dịch thanh toán &amp; Hoàn tiền</span>
                  </h3>

                  <div className="space-y-3">
                    {detail.payment_transactions.map((tx) => {
                      const refund = tx.refund;
                      const refundMeta = refund ? getRefundStatusMeta(refund.status) : null;
                      const showManualOnly = refund?.status === 'ACCEPTED';
                      const showRetryAndManual =
                        tx.refundable &&
                        (refund?.status === 'FAILED' || refund?.status === 'UNKNOWN');
                      const showInitialRefund = tx.refundable && !refund;

                      return (
                        <div
                          key={tx.transaction_id}
                          data-testid={`payment-tx-${tx.transaction_id}`}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="font-mono font-bold text-ink-primary">
                                {tx.vnp_txn_ref}
                              </div>
                              <div className="text-ink-muted">
                                {tx.gateway} • {tx.status}
                                {tx.vnp_transaction_no ? ` • Mã GD: ${tx.vnp_transaction_no}` : ''}
                                {tx.vnp_bank_code ? ` • ${tx.vnp_bank_code}` : ''}
                              </div>
                            </div>
                            <div className="font-mono tabular-nums font-bold text-ink-primary text-sm">
                              {formatOrderVnd(tx.amount)}
                            </div>
                          </div>

                          {refund && refundMeta && (
                            <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${refundMeta.badgeClass}`}
                                >
                                  {refundMeta.label}
                                </span>
                                <span className="text-ink-muted">
                                  Lần gửi: <strong className="font-mono">{refund.attempt_count}</strong>
                                </span>
                              </div>
                              {refund.message && (
                                <p className="text-ink-primary">{refund.message}</p>
                              )}
                              {refund.manual_reference && (
                                <p className="text-emerald-700 font-medium">
                                  Mã giao dịch hoàn: <span className="font-mono">{refund.manual_reference}</span>
                                </p>
                              )}
                            </div>
                          )}

                          {showInitialRefund && (
                            <p className="text-amber-800 font-medium">
                              {detail.status === 'CANCELLED'
                                ? 'Đơn đã hủy nhưng khách đã trả khoản này. Cần hoàn lại cho khách.'
                                : 'Khách đã trả nhiều lần. Chọn 1 giao dịch để hoàn.'}
                            </p>
                          )}

                          {(showInitialRefund || showRetryAndManual || showManualOnly) && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {showInitialRefund && (
                                <button
                                  type="button"
                                  onClick={() => onRequestRefundAction(tx, 'request')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-smart-blue hover:bg-blue-700 text-white text-xs font-bold transition"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Hoàn tiền</span>
                                </button>
                              )}
                              {showRetryAndManual && (
                                <button
                                  type="button"
                                  onClick={() => onRequestRefundAction(tx, 'request')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Gửi lại</span>
                                </button>
                              )}
                              {(showInitialRefund || showRetryAndManual || showManualOnly) && (
                                <button
                                  type="button"
                                  onClick={() => onRequestRefundAction(tx, 'manual')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-ink-primary border border-slate-300 text-xs font-bold transition"
                                >
                                  <CheckSquare className="w-3.5 h-3.5" />
                                  <span>Đã hoàn thủ công</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Internal Admin Note */}
              <section className="p-4 rounded-xl border border-slate-200 space-y-2">
                <form noValidate onSubmit={(e) => void handleSaveNote(e)} className="space-y-2">
                  <label
                    htmlFor="admin-order-note"
                    className="block text-sm font-bold text-ink-primary"
                  >
                    Ghi chú nội bộ
                  </label>
                  <textarea
                    id="admin-order-note"
                    rows={3}
                    value={adminNote}
                    onChange={(e) => {
                      setAdminNote(e.target.value);
                      clearServerError('admin_note');
                    }}
                    {...fieldProps('admin_note')}
                    placeholder="Ghi chú chỉ hiển thị trong trang quản trị..."
                    className={`w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:outline-none resize-none ${INVALID_INPUT_CLASS}`}
                  />
                  <FieldError field="admin_note" message={errorOf('admin_note')} />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isSavingNote}
                      onMouseDown={keepFocus}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-ink-primary hover:bg-slate-800 text-white text-xs font-bold transition disabled:opacity-50"
                    >
                      {isSavingNote ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Lưu ghi chú</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Status History Timeline */}
              <section className="p-4 rounded-xl border border-slate-200 space-y-3">
                <h3 className="text-sm font-bold text-ink-primary flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-ink-muted" />
                  <span>Lịch sử xử lý</span>
                </h3>
                <ol className="space-y-3 border-l-2 border-slate-200 pl-4 ml-1 text-xs">
                  {detail.status_history.map((entry, idx) => {
                    const toMeta = getOrderStatusMeta(entry.to_status);
                    const fromMeta = entry.from_status
                      ? getOrderStatusMeta(entry.from_status)
                      : null;
                    const toPaymentMeta = entry.to_payment_status
                      ? getPaymentStatusMeta(entry.to_payment_status)
                      : null;
                    return (
                      <li key={idx} className="space-y-0.5 relative">
                        <span className="w-2.5 h-2.5 rounded-full bg-smart-blue border-2 border-white absolute -left-[22px] top-1" />
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink-primary">
                          <span>
                            {fromMeta ? `${fromMeta.label} → ` : ''}
                            {toMeta.label}
                          </span>
                          {toPaymentMeta && (
                            <span className="text-[11px] font-medium text-ink-muted">
                              ({toPaymentMeta.label})
                            </span>
                          )}
                        </div>
                        <div className="text-ink-muted">
                          {entry.changed_by_name} •{' '}
                          <span className="font-mono tabular-nums">
                            {formatOrderDateTime(entry.created_at)}
                          </span>
                        </div>
                        {(entry.shipping_carrier || entry.tracking_code) && (
                          <div className="font-mono text-ink-secondary">
                            {[entry.shipping_carrier, entry.tracking_code]
                              .filter(Boolean)
                              .join(' — ')}
                          </div>
                        )}
                        {entry.reason && (
                          <p className="text-ink-secondary">{entry.reason}</p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
