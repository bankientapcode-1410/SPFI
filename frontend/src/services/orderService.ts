import apiClient, { getStoredToken } from './apiClient';
import type {
  ApiResponse,
  PageResponse,
} from '@/features/product-catalog/types/product.types';
import type {
  CheckoutRequestPayload,
  OrderResponseDTO,
} from '@/features/checkout/types/checkout.types';

const GUEST_ORDER_TOKEN_PREFIX = 'smartpc_guest_order_token:';

export function saveGuestOrderToken(orderId: string, token: string): void {
  if (!orderId || !token) return;
  try {
    sessionStorage.setItem(`${GUEST_ORDER_TOKEN_PREFIX}${orderId}`, token);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function getGuestOrderToken(orderId: string): string | null {
  if (!orderId) return null;
  try {
    return sessionStorage.getItem(`${GUEST_ORDER_TOKEN_PREFIX}${orderId}`);
  } catch {
    return null;
  }
}

export function buildGuestOrderHeaders(orderId: string): Record<string, string> {
  if (getStoredToken()) {
    return {};
  }
  const guestToken = getGuestOrderToken(orderId);
  if (!guestToken) {
    return {};
  }
  return { 'X-Guest-Order-Token': guestToken };
}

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
      `/api/v1/orders/${encodeURIComponent(orderId)}`,
      {
        headers: buildGuestOrderHeaders(orderId),
      }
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
      `/api/v1/orders/${encodeURIComponent(orderId)}/cancel-unpaid`,
      undefined,
      {
        headers: buildGuestOrderHeaders(orderId),
      }
    );
    return res.data;
  },
};
