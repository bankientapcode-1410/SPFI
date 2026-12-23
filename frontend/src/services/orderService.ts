import apiClient from './apiClient';
import type {
  ApiResponse,
  PageResponse,
} from '@/features/product-catalog/types/product.types';
import type {
  CheckoutRequestPayload,
  OrderResponseDTO,
} from '@/features/checkout/types/checkout.types';

export const orderService = {
  async submitCheckout(
    payload: CheckoutRequestPayload
  ): Promise<ApiResponse<OrderResponseDTO>> {
    const res = await apiClient.post<ApiResponse<OrderResponseDTO>>(
      '/api/v1/orders/checkout',
      payload,
      {
        headers: {
          'Idempotency-Key': payload.idempotency_key,
        },
      }
    );
    return res.data;
  },

  async getOrderById(
    orderId: string
  ): Promise<ApiResponse<OrderResponseDTO>> {
    const res = await apiClient.get<ApiResponse<OrderResponseDTO>>(
      `/api/v1/orders/${encodeURIComponent(orderId)}`
    );
    return res.data;
  },

  async getMyOrders(
    page = 0,
    size = 10
  ): Promise<ApiResponse<PageResponse<OrderResponseDTO>>> {
    const res = await apiClient.get<
      ApiResponse<PageResponse<OrderResponseDTO>>
    >('/api/v1/orders/my', {
      params: { page, size },
    });
    return res.data;
  },

  async cancelUnpaidOrder(
    orderId: string
  ): Promise<ApiResponse<OrderResponseDTO>> {
    const res = await apiClient.post<ApiResponse<OrderResponseDTO>>(
      `/api/v1/orders/${encodeURIComponent(orderId)}/cancel-unpaid`
    );
    return res.data;
  },
};

