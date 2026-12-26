import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import apiClient from '@/services/apiClient';
import { serverError } from '@/test/apiErrors';
import { AdminCategoryPage } from './AdminCategoryPage';

const CATEGORY = {
  category_id: 'g-1',
  category_code: 'NETWORK',
  category_name: 'Thiết bị mạng',
  parent_category_id: null,
  has_schema: false,
  children: [],
};

describe('TC-CAT-06: AdminCategoryPage xóa danh mục', () => {
  let get: MockInstance<typeof apiClient.get>;
  let alertSpy: MockInstance<typeof window.alert>;

  beforeEach(() => {
    get = vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { success: true, status_code: 200, message: 'OK', data: [CATEGORY] },
    });
    alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('409: hiện lý do của server, không tải lại cây', async () => {
    vi.spyOn(apiClient, 'delete').mockRejectedValue(
      serverError(409, 'PROD_CATEGORY_HAS_PRODUCTS', 'Không thể xóa danh mục đang có sản phẩm liên kết')
    );
    render(<AdminCategoryPage />);
    fireEvent.click(await screen.findByTitle('Xóa nhóm'));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith('Không thể xóa danh mục đang có sản phẩm liên kết')
    );
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(1);
    expect(screen.getByText(CATEGORY.category_name)).toBeInTheDocument();
  });

  it('204 body rỗng: báo đã xóa và tải lại cây', async () => {
    vi.spyOn(apiClient, 'delete').mockResolvedValue({ status: 204, data: '' });
    render(<AdminCategoryPage />);
    fireEvent.click(await screen.findByTitle('Xóa nhóm'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Đã xóa danh mục thành công!'));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('TC-CAT-09: tải cây danh mục 500 hiện khung lỗi, khóa nút thêm, Thử lại tải được', async () => {
    get.mockRejectedValueOnce(serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi tải cây danh mục.'));
    render(<AdminCategoryPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Lỗi tải cây danh mục.');
    expect(screen.getByRole('button', { name: 'Thêm danh mục mới' })).toBeDisabled();
    expect(screen.getByText('—')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText(CATEGORY.category_name)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm danh mục mới' })).toBeEnabled();
  });
});
