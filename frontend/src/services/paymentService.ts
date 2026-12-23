import apiClient from './apiClient';
import { buildGuestOrderHeaders } from './orderService';
import type { ApiResponse } from '@/features/product-catalog/types/product.types';
import type {
  PaymentChannel,
  VNPayCallbackResultDTO,
  VNPayPaymentInitDTO,
} from '@/features/checkout/types/checkout.types';

export const paymentService = {
  redirectToGateway(paymentUrl: string): void {
    window.location.assign(paymentUrl);
  },

  async verifyVNPayReturn(
    searchString: string
  ): Promise<ApiResponse<VNPayCallbackResultDTO>> {
    const cleanQuery = searchString.startsWith('?')
      ? searchString.slice(1)
      : searchString;
    const url = cleanQuery
      ? `/api/v1/payments/vnpay/return?${cleanQuery}`
      : '/api/v1/payments/vnpay/return';
    const res = await apiClient.get<ApiResponse<VNPayCallbackResultDTO>>(url);
    return res.data;
  },

  async retryVNPayPayment(
    orderId: string,
    paymentChannel?: PaymentChannel
  ): Promise<ApiResponse<VNPayPaymentInitDTO>> {
    const res = await apiClient.post<ApiResponse<VNPayPaymentInitDTO>>(
      `/api/v1/payments/vnpay/retry/${encodeURIComponent(orderId)}`,
      paymentChannel ? { payment_channel: paymentChannel } : {},
      {
        headers: buildGuestOrderHeaders(orderId),
      }
    );
    return res.data;
  },
};
