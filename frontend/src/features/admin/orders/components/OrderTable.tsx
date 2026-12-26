import React from 'react';
import {
  Eye,
  CheckCircle2,
  Truck,
  XCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  PackageCheck,
} from 'lucide-react';
import type { AdminOrderSummary } from '../types/adminOrder.types';
import type { OrderStatus } from '@/features/checkout/types/checkout.types';
import {
  formatOrderDateTime,
  formatOrderVnd,
  getPaymentMethodLabel,
} from '@/utils/orderLabels';
import { OrderStatusBadge } from './OrderStatusBadge';

interface OrderTableProps {
  orders: AdminOrderSummary[];
  page: number;
  totalPages: number;
  totalElements: number;
  busyOrderId: string | null;
  onViewDetail: (orderId: string) => void;
  onRequestTransition: (
    order: AdminOrderSummary,
    targetStatus: Exclude<OrderStatus, 'PENDING' | 'CANCELLED'>
  ) => void;
  onRequestCancel: (order: AdminOrderSummary) => void;
  onPageChange: (nextPage: number) => void;
}

export const OrderTable: React.FC<OrderTableProps> = ({
  orders,
  page,
  totalPages,
  totalElements,
  busyOrderId,
  onViewDetail,
  onRequestTransition,
  onRequestCancel,
  onPageChange,
}) => {
  if (orders.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-900/[0.08] p-12 text-center text-ink-muted text-sm shadow-ink-xs">
        Không tìm thấy đơn hàng nào phù hợp với điều kiện lọc.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-900/[0.08] shadow-ink-xs overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-ink-bg border-b border-slate-900/[0.08] text-ink-muted text-xs">
              <th className="py-3 px-4 font-medium">Mã đơn</th>
              <th className="py-3 px-3 font-medium">Khách hàng</th>
              <th className="py-3 px-3 font-medium text-right">Tổng tiền</th>
              <th className="py-3 px-3 font-medium">Thanh toán</th>
              <th className="py-3 px-3 font-medium">Trạng thái</th>
              <th className="py-3 px-3 font-medium">Thời gian</th>
              <th className="py-3 px-4 font-medium text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-900/[0.06]">
            {orders.map((order) => {
              const isBusy = busyOrderId === order.order_id;
              const isUnpaidVNPay =
                order.status === 'PENDING' &&
                order.payment_gateway === 'VNPAY' &&
                order.payment_status === 'UNPAID';

              return (
                <tr
                  key={order.order_id}
                  data-testid={`order-row-${order.order_code}`}
                  className="hover:bg-ink-bg/70 transition-colors duration-150 ease-smooth"
                >
                  <td className="py-3.5 px-4 align-top">
                    <button
                      type="button"
                      onClick={() => onViewDetail(order.order_id)}
                      className="font-mono font-semibold text-smart-blue hover:underline text-left"
                    >
                      #{order.order_code}
                    </button>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {order.refund_attention && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-800 text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Cần hoàn tiền</span>
                        </span>
                      )}
                      {order.compatibility_bypassed && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-smart-red text-[10px] font-bold">
                          Bỏ qua cảnh báo
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 px-3 align-top">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-medium text-ink-primary">
                        {order.recipient_name}
                      </span>
                      {order.is_guest_order && (
                        <span className="spec-tag">Khách vãng lai</span>
                      )}
                    </div>
                    <p className="text-xs font-mono tabular-nums text-ink-muted">
                      {order.phone}
                    </p>
                    <p className="text-xs text-ink-muted truncate max-w-[180px]">
                      {order.recipient_email}
                    </p>
                  </td>

                  <td className="py-3.5 px-3 align-top text-right whitespace-nowrap">
                    <div className="font-mono tabular-nums font-semibold text-ink-primary">
                      {formatOrderVnd(order.total_amount)}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {order.item_count} sản phẩm
                    </div>
                  </td>

                  <td className="py-3.5 px-3 align-top">
                    <div className="text-xs font-medium text-ink-primary">
                      {getPaymentMethodLabel(order.payment_method)}
                    </div>
                  </td>

                  <td className="py-3.5 px-3 align-top">
                    <OrderStatusBadge
                      status={order.status}
                      paymentStatus={order.payment_status}
                    />
                    {order.tracking_code && (
                      <p className="text-[11px] font-mono text-ink-muted mt-1">
                        {order.shipping_carrier ? `${order.shipping_carrier}: ` : ''}
                        {order.tracking_code}
                      </p>
                    )}
                  </td>

                  <td className="py-3.5 px-3 align-top text-xs font-mono tabular-nums text-ink-muted whitespace-nowrap">
                    {formatOrderDateTime(order.created_at)}
                  </td>

                  <td className="py-3.5 px-4 align-top text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      {order.status === 'PENDING' && (
                        <button
                          type="button"
                          disabled={isBusy || isUnpaidVNPay}
                          onClick={() => onRequestTransition(order, 'CONFIRMED')}
                          title={
                            isUnpaidVNPay
                              ? 'Chờ khách hoàn tất thanh toán VNPAY'
                              : 'Xác nhận đơn'
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-smart-blue border border-blue-200 text-xs font-bold inline-flex items-center gap-1 transition disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Xác nhận đơn</span>
                        </button>
                      )}

                      {order.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRequestTransition(order, 'SHIPPING')}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1 transition disabled:opacity-45"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>Bàn giao vận chuyển</span>
                        </button>
                      )}

                      {order.status === 'SHIPPING' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRequestTransition(order, 'DELIVERED')}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1 transition disabled:opacity-45"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>Xác nhận giao thành công</span>
                        </button>
                      )}

                      {(order.status === 'PENDING' ||
                        order.status === 'CONFIRMED' ||
                        order.status === 'SHIPPING') && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRequestCancel(order)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold inline-flex items-center gap-1 transition disabled:opacity-45"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Hủy đơn</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onViewDetail(order.order_id)}
                        title="Xem chi tiết"
                        aria-label={`Xem chi tiết ${order.order_code}`}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-3 bg-ink-bg border-t border-slate-900/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <span>
          Tổng <strong className="font-mono tabular-nums text-ink-primary">{totalElements}</strong> đơn hàng
        </span>
        <div className="inline-flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 0}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-900/[0.1] bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Trước</span>
          </button>
          <span className="font-mono tabular-nums">
            Trang {page + 1} / {Math.max(1, totalPages)}
          </span>
          <button
            type="button"
            disabled={page + 1 >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-900/[0.1] bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium"
          >
            <span>Sau</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
