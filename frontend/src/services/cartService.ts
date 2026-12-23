import axios from 'axios';
import apiClient from './apiClient';
import type { ApiResponse } from '@/features/product-catalog/types/product.types';
import type {
  CartEvaluationResponseDTO,
  CartResponseDTO,
} from '@/features/cart/types/cart.types';

export function isNetworkOfflineError(error: unknown): boolean {
  if (!error) return false;
  if (axios.isAxiosError(error)) {
    return !error.response;
  }
  const maybe = error as { code?: string; response?: unknown };
  if (maybe.response) return false;
  return maybe.code === 'ERR_NETWORK' || maybe.code === 'ECONNABORTED';
}

export const cartService = {
  async getCart(): Promise<ApiResponse<CartResponseDTO>> {
    const res = await apiClient.get<ApiResponse<CartResponseDTO>>('/api/v1/cart');
    return res.data;
  },

  async addItem(
    productId: string,
    quantity = 1
  ): Promise<ApiResponse<CartResponseDTO>> {
    const res = await apiClient.post<ApiResponse<CartResponseDTO>>(
      '/api/v1/cart/items',
      {
        product_id: productId,
        quantity,
      }
    );
    return res.data;
  },

  async mergeItems(
    items: Array<{ product_id: string; quantity: number }>
  ): Promise<ApiResponse<CartResponseDTO>> {
    const res = await apiClient.post<ApiResponse<CartResponseDTO>>(
      '/api/v1/cart/items/merge',
      { items }
    );
    return res.data;
  },

  async updateItem(
    productId: string,
    patch: { quantity?: number; is_selected?: boolean }
  ): Promise<ApiResponse<CartResponseDTO>> {
    const res = await apiClient.patch<ApiResponse<CartResponseDTO>>(
      `/api/v1/cart/items/${encodeURIComponent(productId)}`,
      patch
    );
    return res.data;
  },

  async selectAll(selected: boolean): Promise<ApiResponse<CartResponseDTO>> {
    const res = await apiClient.patch<ApiResponse<CartResponseDTO>>(
      '/api/v1/cart/select-all',
      { selected }
    );
    return res.data;
  },

  async removeItem(productId: string): Promise<ApiResponse<CartResponseDTO>> {
    const res = await apiClient.delete<ApiResponse<CartResponseDTO>>(
      `/api/v1/cart/items/${encodeURIComponent(productId)}`
    );
    return res.data;
  },

  async removeSelected(): Promise<ApiResponse<CartResponseDTO>> {
    const res = await apiClient.delete<ApiResponse<CartResponseDTO>>(
      '/api/v1/cart/selected'
    );
    return res.data;
  },

  async evaluateCart(
    payload?:
      | string[]
      | {
          items?: Array<{ product_id: string; quantity: number }>;
          product_ids?: string[];
        }
  ): Promise<ApiResponse<CartEvaluationResponseDTO>> {
    let body: Record<string, unknown> = {};
    if (Array.isArray(payload)) {
      if (payload.length > 0) {
        body = { product_ids: payload };
      }
    } else if (payload) {
      if (payload.items && payload.items.length > 0) {
        body = { items: payload.items };
      } else if (payload.product_ids && payload.product_ids.length > 0) {
        body = { product_ids: payload.product_ids };
      }
    }
    const res = await apiClient.post<ApiResponse<CartEvaluationResponseDTO>>(
      '/api/v1/cart/evaluate',
      body
    );
    return res.data;
  },
};
