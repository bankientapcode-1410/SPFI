export type ShippingMethod = 'SMARTSPEED_2H' | 'STANDARD_ESD';

export type PaymentMethod =
  | 'COD'
  | 'TRANSFER'
  | 'CARD'
  | 'EWALLET'
  | 'INSTALLMENT';

export type PaymentChannel = 'VNPAYQR' | 'VNBANK' | 'INTCARD' | 'ALL';

export type PaymentStatus = 'UNPAID' | 'PAID' | 'REFUNDED';

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'SHIPPING'
  | 'DELIVERED'
  | 'CANCELLED';

export type EmailDeliveryStatus = 'PENDING' | 'SENT' | 'FAILED';

export interface CheckoutFormState {
  recipient_name: string;
  phone: string;
  recipient_email: string;
  province: string;
  district: string;
  street_address: string;
  note: string;
  shipping_method: ShippingMethod;
  payment_method: PaymentMethod;
  payment_channel: PaymentChannel;
}

export interface CheckoutRequestPayload {
  recipient_name: string;
  phone: string;
  recipient_email: string;
  shipping_address: string;
  shipping_method: ShippingMethod;
  payment_method: PaymentMethod;
  payment_channel?: PaymentChannel | null;
  voucher_code?: string | null;
  note?: string | null;
  force_bypass: boolean;
  idempotency_key: string;
  items?: Array<{ product_id: string; quantity: number }>;
}

export interface OrderDetailItemDTO {
  order_detail_id: string;
  product_id: string;
  product_name: string;
  category_code: string;
  image_url: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface OrderResponseDTO {
  order_id: string;
  order_code: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_gateway?: string | null;
  payment_channel?: PaymentChannel | string | null;
  payment_url?: string | null;
  payment_expires_at?: string | null;
  paid_at?: string | null;
  vnp_transaction_no?: string | null;
  shipping_method: ShippingMethod;
  shipping_carrier?: string | null;
  tracking_code?: string | null;
  recipient_name: string;
  phone: string;
  recipient_email: string;
  shipping_address: string;
  subtotal_amount: number;
  discount_amount: number;
  shipping_fee: number;
  total_amount: number;
  voucher_code?: string | null;
  note?: string | null;
  cancel_reason?: string | null;
  compatibility_bypassed: boolean;
  email_status: EmailDeliveryStatus;
  points_earned?: number;
  guest_access_token?: string | null;
  created_at: string;
  items: OrderDetailItemDTO[];
}

export interface VNPayPaymentInitDTO {
  order_id: string;
  order_code: string;
  vnp_txn_ref: string;
  payment_channel: PaymentChannel;
  payment_url: string;
  expires_at: string;
}

export interface VNPayCallbackResultDTO {
  signature_valid: boolean;
  payment_succeeded: boolean;
  order_id: string | null;
  order_code: string | null;
  payment_status: PaymentStatus | null;
  order_status: OrderStatus | null;
  amount: number | null;
  vnp_txn_ref: string | null;
  vnp_transaction_no: string | null;
  vnp_bank_code: string | null;
  vnp_card_type: string | null;
  vnp_response_code: string | null;
  response_message: string;
  paid_at: string | null;
  can_retry: boolean;
  late_payment_detected: boolean;
  awaiting_ipn: boolean;
}

export interface StockShortageItem {
  productId: string;
  message: string;
}
