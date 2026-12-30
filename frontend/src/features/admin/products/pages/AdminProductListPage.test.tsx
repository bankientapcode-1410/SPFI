import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import { useCategoryStore } from '@/stores/useCategoryStore';
import { serverError } from '@/test/apiErrors';
import { AdminProductListPage } from './AdminProductListPage';

const LIST_URL = '/api/v1/admin/products';
const PRODUCT = {
  product_id: 'p-1',
  name: 'Ryzen 7 9800X3D',
  brand: 'AMD',
  category: { category_id: 'c-1', category_code: 'CPU', category_name: 'CPU' },
  price: 12_000_000,
  stock_quantity: 5,
  benchmark_score: 95,
  image_url: '/a.png',
  specs: {},
  is_active: true,
  sync_status: 'FAILED',
  version: 0,
};
const renderPage = (url = '/admin/products') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AdminProductListPage />
    </MemoryRouter>
  );
const ok = (data: unknown) => ({ data: { success: true, status_code: 200, message: 'OK', data } });
const productPage = ok({
  content: [PRODUCT],
  page: 0,
  size: 10,
  total_elements: 1,
  total_pages: 1,
  first: true,
  last: true,
});

describe('TC-PROD-37: AdminProductListPage báo lỗi của server', () => {
  const get = vi.spyOn(apiClient, 'get');
  const alertSpy = vi.spyOn(window, 'alert');
  let listResult: () => Promise<unknown>;
  const listCalls = () => get.mock.calls.filter(([url]) => url === LIST_URL).length;

  beforeEach(() => {
    listResult = () => Promise.resolve(productPage);
    get.mockReset().mockImplementation(((url: string) => (url === LIST_URL ? listResult() : Promise.resolve(ok([])))) as never);
    alertSpy.mockReset().mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const selectRow = () => fireEvent.click(document.querySelector('tbody button')!);

  it.each<[string, 'patch' | 'delete' | 'post', () => void]>([
    ['đổi trạng thái', 'patch', () => fireEvent.click(screen.getByTitle(/Nhấn để tắt kinh doanh/))],
    ['xóa', 'delete', () => fireEvent.click(screen.getByTitle('Ngưng bán và xóa'))],
    ['đồng bộ 1 dòng', 'post', () => fireEvent.click(screen.getByRole('button', { name: 'Sync AI' }))],
    [
      'đồng bộ hàng loạt',
      'post',
      () => {
        selectRow();
        fireEvent.click(screen.getByRole('button', { name: 'Đồng bộ (1)' }));
      },
    ],
  ])('409 khi %s: hiện lý do, không tải lại danh sách', async (_name, method, act) => {
    vi.spyOn(apiClient, method).mockRejectedValue(
      serverError(409, 'PROD_SYNC_IN_PROGRESS', 'Sản phẩm đang được xử lý ở nơi khác')
    );
    renderPage();
    await screen.findByText(PRODUCT.name);
    act();

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Sản phẩm đang được xử lý ở nơi khác'));
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(listCalls()).toBe(1);
    expect(screen.getByText(PRODUCT.name)).toBeInTheDocument();
  });

  it('TC-UC8-23: mở với product_id thì chỉ lọc đúng sản phẩm đó, Bỏ lọc về danh sách đầy đủ', async () => {
    renderPage('/admin/products?product_id=p-1');
    await screen.findByText(PRODUCT.name);
    const lastParams = () => get.mock.calls.filter(([url]) => url === LIST_URL).pop()![1]!.params;
    expect(lastParams()).toEqual({ product_id: 'p-1', include_deleted: true, page: 0, size: 10 });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ lọc' }));
    await waitFor(() => expect(lastParams()).not.toHaveProperty('product_id'));
    expect(lastParams()).toMatchObject({ include_deleted: false, page: 0 });
    expect(screen.queryByRole('button', { name: 'Bỏ lọc' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('combobox').length).toBeGreaterThan(0);
  });

  it('đồng bộ hàng loạt lỗi: giữ các dòng đang chọn', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(serverError(409, 'PROD_SYNC_IN_PROGRESS', 'Đang đồng bộ'));
    renderPage();
    await screen.findByText(PRODUCT.name);
    selectRow();
    fireEvent.click(screen.getByRole('button', { name: 'Đồng bộ (1)' }));
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Đồng bộ (1)' })).toBeEnabled();
  });

  it('xóa được (204, body rỗng): tải lại danh sách, không báo lỗi', async () => {
    vi.spyOn(apiClient, 'delete').mockResolvedValue({ status: 204, data: '' });
    renderPage();
    fireEvent.click(await screen.findByTitle('Ngưng bán và xóa'));
    await waitFor(() => expect(listCalls()).toBe(2));
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('tải danh sách lỗi: hiện lý do trong bảng, không giữ dữ liệu của bộ lọc cũ', async () => {
    renderPage();
    await screen.findByText(PRODUCT.name);

    listResult = () => Promise.reject(serverError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
    fireEvent.click(screen.getByRole('checkbox'));

    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
    expect(screen.queryByText(PRODUCT.name)).not.toBeInTheDocument();
    expect(screen.queryByText(/Không tìm thấy linh kiện nào/)).not.toBeInTheDocument();
  });

  it('TC-PROD-43: tải danh mục 500 hiện dòng lỗi, khóa nút Thêm linh kiện nhưng bảng vẫn hiện', async () => {
    useCategoryStore.setState({ categories: [], selectedCategoryCode: null, isLoading: false, error: null });
    get.mockImplementation(((url: string) =>
      url === LIST_URL
        ? Promise.resolve(productPage)
        : Promise.reject(serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi tải danh mục admin.'))
    ) as never);

    renderPage();
    expect(await screen.findByText(PRODUCT.name)).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Lỗi tải danh mục admin.');
    expect(screen.getByRole('button', { name: 'Thêm linh kiện' })).toBeDisabled();
  });

  it('TC-PROD-53: nút Đồng bộ tất cả gọi reindex-search và báo đúng lỗi server', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValueOnce(
      ok({ job_id: 'j-1', total_products: 12, elasticsearch_available: false })
    );
    renderPage();
    await screen.findByText(PRODUCT.name);

    const btn = screen.getByRole('button', { name: 'Đồng bộ tất cả' });
    fireEvent.click(btn);
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/v1/admin/products/reindex-search')
    );
    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        'Đã tiếp nhận đồng bộ 12 sản phẩm. Tiến trình đang chạy ngầm.'
      )
    );

    post.mockRejectedValueOnce(serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi đồng bộ toàn bộ'));
    fireEvent.click(btn);
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Lỗi đồng bộ toàn bộ'));
  });
});
