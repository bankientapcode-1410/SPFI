import apiClient from './apiClient';
import type { ApiResponse } from '@/features/product-catalog/types/product.types';
import type {
  DashboardData,
  DashboardPeriod,
} from '@/features/admin/dashboard/types/dashboard.types';

const BASE_URL = '/api/v1/admin/dashboard';

/** Yêu cầu file thì lỗi cũng về dạng Blob; đổi lại thành JSON để đọc được lý do của server. */
async function readBlobError(error: unknown): Promise<unknown> {
  const response = (error as { response?: { data?: unknown } } | null)?.response;
  if (response?.data instanceof Blob) {
    try {
      response.data = JSON.parse(await response.data.text());
    } catch {
      response.data = undefined;
    }
  }
  return error;
}

/** Không dùng dữ liệu mẫu khi mất kết nối, để Admin không nhầm với số liệu thật. */
export const dashboardService = {
  async getDashboard(
    period: DashboardPeriod,
    signal?: AbortSignal
  ): Promise<ApiResponse<DashboardData>> {
    const response = await apiClient.get<ApiResponse<DashboardData>>(BASE_URL, {
      params: { period },
      signal,
    });
    return response.data;
  },

  async exportExcel(period: DashboardPeriod): Promise<{ blob: Blob; filename: string }> {
    try {
      const response = await apiClient.get<Blob>(`${BASE_URL}/export`, {
        params: { period },
        responseType: 'blob',
      });
      const disposition = String(response.headers?.['content-disposition'] ?? '');
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'Bao-cao-MTPC.xlsx';
      return { blob: response.data, filename };
    } catch (error) {
      throw await readBlobError(error);
    }
  },
};
