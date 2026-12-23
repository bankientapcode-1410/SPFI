import apiClient from './apiClient';
import type {
  ApiResponse,
  PageResponse,
} from '@/features/product-catalog/types/product.types';
import type {
  BookmarkedProductDTO,
  LoyaltySummaryDTO,
  LoyaltyTransactionDTO,
  RecommendationsResponseDTO,
  WatchHistoryItemDTO,
} from '@/features/personalization/types/personalization.types';

export const personalizationService = {
  async getLoyaltySummary(): Promise<ApiResponse<LoyaltySummaryDTO>> {
    const res = await apiClient.get<ApiResponse<LoyaltySummaryDTO>>(
      '/api/v1/users/me/loyalty'
    );
    return res.data;
  },

  async getLoyaltyTransactions(
    page = 0,
    size = 20
  ): Promise<ApiResponse<PageResponse<LoyaltyTransactionDTO>>> {
    const res = await apiClient.get<
      ApiResponse<PageResponse<LoyaltyTransactionDTO>>
    >('/api/v1/users/me/loyalty/transactions', {
      params: { page, size },
    });
    return res.data;
  },

  async getBookmarkIds(): Promise<ApiResponse<string[]>> {
    const res = await apiClient.get<ApiResponse<string[]>>(
      '/api/v1/users/me/bookmarks/ids'
    );
    return res.data;
  },

  async getBookmarks(
    page = 0,
    size = 20
  ): Promise<ApiResponse<PageResponse<BookmarkedProductDTO>>> {
    const res = await apiClient.get<
      ApiResponse<PageResponse<BookmarkedProductDTO>>
    >('/api/v1/users/me/bookmarks', {
      params: { page, size },
    });
    return res.data;
  },

  async addBookmark(
    productId: string
  ): Promise<ApiResponse<BookmarkedProductDTO>> {
    const res = await apiClient.post<ApiResponse<BookmarkedProductDTO>>(
      `/api/v1/users/me/bookmarks/${encodeURIComponent(productId)}`
    );
    return res.data;
  },

  async removeBookmark(productId: string): Promise<ApiResponse<void>> {
    const res = await apiClient.delete<ApiResponse<void>>(
      `/api/v1/users/me/bookmarks/${encodeURIComponent(productId)}`
    );
    return res.data;
  },

  async getWatchHistory(
    page = 0,
    size = 20
  ): Promise<ApiResponse<PageResponse<WatchHistoryItemDTO>>> {
    const res = await apiClient.get<
      ApiResponse<PageResponse<WatchHistoryItemDTO>>
    >('/api/v1/users/me/watch-history', {
      params: { page, size },
    });
    return res.data;
  },

  async recordView(productId: string): Promise<ApiResponse<void>> {
    const res = await apiClient.post<ApiResponse<void>>(
      `/api/v1/users/me/watch-history/${encodeURIComponent(productId)}`
    );
    return res.data;
  },

  async removeWatchItem(productId: string): Promise<ApiResponse<void>> {
    const res = await apiClient.delete<ApiResponse<void>>(
      `/api/v1/users/me/watch-history/${encodeURIComponent(productId)}`
    );
    return res.data;
  },

  async clearWatchHistory(): Promise<ApiResponse<void>> {
    const res = await apiClient.delete<ApiResponse<void>>(
      '/api/v1/users/me/watch-history'
    );
    return res.data;
  },

  async getRecommendations(
    limit = 8
  ): Promise<ApiResponse<RecommendationsResponseDTO>> {
    const res = await apiClient.get<ApiResponse<RecommendationsResponseDTO>>(
      '/api/v1/users/me/recommendations',
      {
        params: { limit },
      }
    );
    return res.data;
  },
};
