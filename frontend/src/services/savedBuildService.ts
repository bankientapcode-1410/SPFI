import apiClient from './apiClient';
import type { ApiResponse } from '@/features/product-catalog/types/product.types';
import type {
  SaveBuildRequest,
  SavedBuild,
} from '@/features/pc-builder/types/builder.types';

const BASE_URL = '/api/v1/users/me/pc-builds';

/** Bản lưu cấu hình theo tài khoản. Không có dữ liệu offline: lỗi được trả thẳng cho nơi gọi. */
export const savedBuildService = {
  async list(): Promise<SavedBuild[]> {
    const res = await apiClient.get<ApiResponse<SavedBuild[]>>(BASE_URL);
    return res.data.data;
  },

  async save(slotNo: number, request: SaveBuildRequest): Promise<SavedBuild> {
    const res = await apiClient.put<ApiResponse<SavedBuild>>(
      `${BASE_URL}/${slotNo}`,
      request
    );
    return res.data.data;
  },

  async remove(slotNo: number): Promise<void> {
    await apiClient.delete<ApiResponse<null>>(`${BASE_URL}/${slotNo}`);
  },
};
