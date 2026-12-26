import type { OrderStatus, PaymentStatus } from '@/features/checkout/types/checkout.types';
import type { RefundStatus } from '@/features/admin/orders/types/adminOrder.types';

export interface LabelMeta {
  label: string;
  badgeClass: string;
}

const DEFAULT_META: LabelMeta = {
  label: 'Không xác định',
  badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const ORDER_STATUS_META: Record<OrderStatus, LabelMeta> = {
  PENDING: {
    label: 'Chờ xác nhận',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  CONFIRMED: {
    label: 'Đã xác nhận',
    badgeClass: 'bg-blue-50 text-smart-blue border-blue-200',
  },
  SHIPPING: {
    label: 'Đang giao hàng',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  DELIVERED: {
    label: 'Giao thành công',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CANCELLED: {
    label: 'Đã hủy',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, LabelMeta> = {
  UNPAID: {
    label: 'Chưa thanh toán',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  PAID: {
    label: 'Đã thanh toán',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REFUNDED: {
    label: 'Hoàn tiền',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  COD: 'Thanh toán khi nhận hàng',
  TRANSFER: 'Chuyển khoản VNPAY-QR',
  CARD: 'Thẻ ngân hàng',
  EWALLET: 'Ví điện tử',
  INSTALLMENT: 'Trả góp',
};

export const REFUND_STATUS_META: Record<RefundStatus, LabelMeta> = {
  PENDING: {
    label: 'Đang gửi yêu cầu',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  SENDING: {
    label: 'Đang gửi yêu cầu',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  ACCEPTED: {
    label: 'VNPAY đã nhận',
    badgeClass: 'bg-blue-50 text-smart-blue border-blue-200',
  },
  FAILED: {
    label: 'Hoàn tiền lỗi',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
  UNKNOWN: {
    label: 'Chưa rõ kết quả',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  MANUAL: {
    label: 'Đã hoàn thủ công',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

export function getOrderStatusMeta(status?: string | null): LabelMeta {
  if (!status) return DEFAULT_META;
  return ORDER_STATUS_META[status as OrderStatus] ?? { ...DEFAULT_META, label: status };
}

export function getPaymentStatusMeta(status?: string | null): LabelMeta {
  if (!status) return DEFAULT_META;
  return PAYMENT_STATUS_META[status as PaymentStatus] ?? { ...DEFAULT_META, label: status };
}

export function getPaymentMethodLabel(method?: string | null): string {
  if (!method) return 'Khác';
  return PAYMENT_METHOD_LABELS[method] ?? 'Khác';
}

export function getRefundStatusMeta(status?: string | null): LabelMeta {
  if (!status) return DEFAULT_META;
  return REFUND_STATUS_META[status as RefundStatus] ?? { ...DEFAULT_META, label: status };
}

export function formatOrderVnd(amount: number | null | undefined): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(Number(amount ?? 0));
}

export function formatOrderDateTime(iso?: string | null): string {
  if (!iso) return '—';
  return iso.replace('T', ' ').slice(0, 19);
}
