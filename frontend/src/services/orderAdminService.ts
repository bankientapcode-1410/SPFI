import apiClient from './apiClient';
import type { ApiResponse } from '@/features/product-catalog/types/product.types';
import type { AdminUser } from '@/features/auth/types/auth.types';
import type {
  AdminOrderDetail,
  AdminOrderFilterCriteria,
  AdminOrderPage,
  AdminOrderStats,
  CancelOrderPayload,
  UpdateOrderStatusPayload,
} from '@/features/admin/orders/types/adminOrder.types';

/** Không dùng dữ liệu mẫu khi lỗi mạng để tránh Admin hiểu nhầm đơn đã hủy/khóa thành công. */
export const orderAdminService = {
  async getOrders(
    criteria: AdminOrderFilterCriteria,
    signal?: AbortSignal
  ): Promise<ApiResponse<AdminOrderPage>> {
    const params: Record<string, string | number | boolean> = {
      page: criteria.page ?? 0,
      size: criteria.size ?? 20,
      sort: criteria.sort || 'newest',
    };
    if (criteria.search?.trim()) params.search = criteria.search.trim();
    if (criteria.status) params.status = criteria.status;
    if (criteria.payment_status) params.payment_status = criteria.payment_status;
    if (criteria.payment_method) params.payment_method = criteria.payment_method;
    if (criteria.user_id?.trim()) params.user_id = criteria.user_id.trim();
    if (criteria.compatibility_bypassed !== undefined) {
      params.compatibility_bypassed = criteria.compatibility_bypassed;
    }
    if (criteria.refund_attention) params.refund_attention = true;
    if (criteria.from_date) params.from_date = criteria.from_date;
    if (criteria.to_date) params.to_date = criteria.to_date;

    const response = await apiClient.get<ApiResponse<AdminOrderPage>>(
      '/api/v1/admin/orders',
      { params, signal }
    );
    return response.data;
  },

  async getOrderStats(signal?: AbortSignal): Promise<ApiResponse<AdminOrderStats>> {
    const response = await apiClient.get<ApiResponse<AdminOrderStats>>(
      '/api/v1/admin/orders/stats',
      { signal }
    );
    return response.data;
  },

  async getOrderDetail(
    orderId: string,
    signal?: AbortSignal
  ): Promise<ApiResponse<AdminOrderDetail>> {
    const response = await apiClient.get<ApiResponse<AdminOrderDetail>>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}`,
      { signal }
    );
    return response.data;
  },

  async updateOrderStatus(
    orderId: string,
    payload: UpdateOrderStatusPayload
  ): Promise<ApiResponse<AdminOrderDetail>> {
    const response = await apiClient.patch<ApiResponse<AdminOrderDetail>>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/status`,
      payload
    );
    return response.data;
  },

  async cancelOrder(
    orderId: string,
    payload: CancelOrderPayload
  ): Promise<ApiResponse<AdminOrderDetail>> {
    const response = await apiClient.post<ApiResponse<AdminOrderDetail>>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/cancel`,
      payload
    );
    return response.data;
  },

  async updateAdminNote(
    orderId: string,
    adminNote: string
  ): Promise<ApiResponse<AdminOrderDetail>> {
    const response = await apiClient.patch<ApiResponse<AdminOrderDetail>>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/note`,
      { admin_note: adminNote }
    );
    return response.data;
  },

  async requestRefund(
    orderId: string,
    transactionId: string,
    acknowledgeUnknown = false
  ): Promise<ApiResponse<AdminOrderDetail>> {
    const response = await apiClient.post<ApiResponse<AdminOrderDetail>>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/payment-transactions/${encodeURIComponent(transactionId)}/refund`,
      { acknowledge_unknown: acknowledgeUnknown }
    );
    return response.data;
  },

  async markRefundManual(
    orderId: string,
    transactionId: string,
    reference: string
  ): Promise<ApiResponse<AdminOrderDetail>> {
    const response = await apiClient.post<ApiResponse<AdminOrderDetail>>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/payment-transactions/${encodeURIComponent(transactionId)}/refund/manual`,
      { reference: reference.trim() }
    );
    return response.data;
  },

  async lockCustomer(
    userId: string,
    reason?: string
  ): Promise<ApiResponse<AdminUser>> {
    const response = await apiClient.patch<ApiResponse<AdminUser>>(
      `/api/v1/admin/users/${encodeURIComponent(userId)}/status`,
      {
        is_active: false,
        reason: reason?.trim() || undefined,
      }
    );
    return response.data;
  },
};
