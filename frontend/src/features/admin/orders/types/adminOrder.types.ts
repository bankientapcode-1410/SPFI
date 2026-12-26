import type { PageResponse } from '../../../product-catalog/types/product.types';
import type {
  EmailDeliveryStatus,
  OrderDetailItemDTO,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ShippingMethod,
} from '../../../checkout/types/checkout.types';

export type AdminOrderSort = 'newest' | 'oldest' | 'price_asc' | 'price_desc';

export interface AdminOrderFilterCriteria {
  search?: string;
  status?: OrderStatus | '';
  payment_status?: PaymentStatus | '';
  payment_method?: PaymentMethod | '';
  user_id?: string;
  compatibility_bypassed?: boolean;
  refund_attention?: boolean;
  from_date?: string;
  to_date?: string;
  sort?: AdminOrderSort;
  page?: number;
  size?: number;
}

export interface AdminOrderSummary {
  order_id: string;
  order_code: string;
  user_id: string | null;
  is_guest_order: boolean;
  recipient_name: string;
  phone: string;
  recipient_email: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_gateway: string | null;
  shipping_method: ShippingMethod;
  shipping_carrier: string | null;
  tracking_code: string | null;
  total_amount: number;
  discount_amount: number;
  item_count: number;
  compatibility_bypassed: boolean;
  refund_attention: boolean;
  email_status: EmailDeliveryStatus;
  created_at: string;
  updated_at: string;
}

export type AdminOrderPage = PageResponse<AdminOrderSummary>;

export interface AdminOrderStats {
  total_orders: number;
  pending_count: number;
  confirmed_count: number;
  shipping_count: number;
  delivered_count: number;
  cancelled_count: number;
  unpaid_vnpay_count: number;
  compatibility_bypassed_count: number;
  refund_attention_count: number;
}

export type OrderActorType = 'ADMIN' | 'CUSTOMER' | 'SYSTEM';

export interface OrderStatusHistoryItem {
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  from_payment_status: PaymentStatus | null;
  to_payment_status: PaymentStatus | null;
  changed_by_name: string;
  actor_type: OrderActorType;
  reason: string | null;
  shipping_carrier: string | null;
  tracking_code: string | null;
  created_at: string;
}

export type RefundStatus = 'PENDING' | 'SENDING' | 'ACCEPTED' | 'FAILED' | 'UNKNOWN' | 'MANUAL';

export interface PaymentRefund {
  status: RefundStatus;
  amount: number;
  attempt_count: number;
  message: string | null;
  manual_reference: string | null;
  requested_by_name: string;
  last_attempt_at: string | null;
  completed_at: string | null;
}

export interface AdminPaymentTransaction {
  transaction_id: string;
  gateway: string;
  vnp_txn_ref: string;
  amount: number;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'EXPIRED';
  vnp_transaction_no: string | null;
  vnp_bank_code: string | null;
  vnp_response_code: string | null;
  refundable: boolean;
  refund: PaymentRefund | null;
  created_at: string;
}

export interface AdminOrderCustomer {
  user_id: string;
  name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  member_tier: 'SILVER' | 'GOLD' | 'PLATINUM';
  loyalty_points: number;
  total_orders: number;
  cancelled_orders: number;
  delivered_orders: number;
  failed_deliveries: number;
  high_cancel_risk: boolean;
}

interface CompatibilityMessage {
  message?: string;
}

/** Đơn không có kết quả kiểm tra được lưu là `{}`, nên mọi trường đều có thể thiếu. */
export interface CompatibilitySnapshot {
  errors?: CompatibilityMessage[] | null;
  warnings?: CompatibilityMessage[] | null;
}

export interface AdminOrderDetail {
  order_id: string;
  order_code: string;
  user_id: string | null;
  is_guest_order: boolean;
  recipient_name: string;
  phone: string;
  recipient_email: string;
  shipping_address: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_gateway: string | null;
  payment_channel: string | null;
  payment_expires_at: string | null;
  email_status: EmailDeliveryStatus;
  shipping_method: ShippingMethod;
  shipping_carrier: string | null;
  tracking_code: string | null;
  subtotal_amount: number;
  discount_amount: number;
  shipping_fee: number;
  total_amount: number;
  voucher_code: string | null;
  points_earned: number;
  points_awarded_at: string | null;
  note: string | null;
  cancel_reason: string | null;
  admin_note: string | null;
  stock_restored: boolean;
  compatibility_bypassed: boolean;
  refund_attention: boolean;
  created_at: string;
  updated_at: string;
  paid_at: string | null;
  confirmed_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  refunded_at: string | null;
  items: OrderDetailItemDTO[];
  compatibility_snapshot: CompatibilitySnapshot | null;
  payment_transactions: AdminPaymentTransaction[];
  status_history: OrderStatusHistoryItem[];
  customer_summary: AdminOrderCustomer | null;
}

export interface UpdateOrderStatusPayload {
  status: Exclude<OrderStatus, 'PENDING' | 'CANCELLED'>;
  shipping_carrier?: string;
  tracking_code?: string;
  note?: string;
}

export interface CancelOrderPayload {
  cancel_reason: string;
}
