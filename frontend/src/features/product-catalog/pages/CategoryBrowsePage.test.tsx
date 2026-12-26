import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import { useCategoryStore } from '@/stores/useCategoryStore';
import { serverError } from '@/test/apiErrors';
import { CategoryBrowsePage } from './CategoryBrowsePage';

const PRODUCT = {
  product_id: 'prod-1',
  name: 'ASUS Dual RTX 4060',
  brand: 'ASUS',
  category_code: 'GPU',
  category_name: 'Card đồ họa',
  image_url: '',
  price: 7_990_000,
  in_stock: true,
  benchmark_score: 85,
  key_specs: {},
};

const ok = (data: unknown) => ({ data: { success: true, status_code: 200, message: 'OK', data } });
const pageOf = (items: unknown[]) =>
  ok({
    content: items,
    page: 0,
    size: 12,
    total_elements: items.length,
    total_pages: 1,
    first: true,
    last: true,
  });

describe('CategoryBrowsePage API errors (TC-PROD-40)', () => {
  beforeEach(() => {
    useCategoryStore.setState({ categories: [], selectedCategoryCode: null, isLoading: false, error: null });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const renderPage = (initialEntry = '/products') =>
    render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <CategoryBrowsePage />
      </MemoryRouter>
    );

  it('danh sách 500 rồi Thử lại; 400 hiện nút Xóa toàn bộ bộ lọc', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
      if (url === '/api/v1/categories') return ok([]);
      if (url === '/api/v1/products') {
        throw serverError(500, 'INTERNAL_SERVER_ERROR', 'Không tải được kho sản phẩm.');
      }
      return ok([]);
    });

    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được kho sản phẩm.');
    expect(screen.queryByText(/Tìm thấy/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Không tìm thấy linh kiện phù hợp/)).not.toBeInTheDocument();

    getSpy.mockImplementation(async (url) => {
      if (url === '/api/v1/categories') return ok([]);
      if (url === '/api/v1/products') return pageOf([PRODUCT]);
      return ok([]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('ASUS Dual RTX 4060')).toBeInTheDocument();

    cleanup();
    getSpy.mockImplementation(async (url) => {
      if (url === '/api/v1/categories') return ok([]);
      if (url === '/api/v1/products') {
        throw serverError(400, 'PARAM_INVALID', 'Tham số lọc không hợp lệ.');
      }
      return ok([]);
    });
    renderPage('/products?min_price=999');
    expect(await screen.findByRole('alert')).toHaveTextContent('Tham số lọc không hợp lệ.');
    expect(screen.getByRole('button', { name: 'Xóa toàn bộ bộ lọc' })).toBeInTheDocument();
  });

  it('danh mục và bộ lọc 500 hiện dòng lỗi tại chỗ khi danh sách tải được', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
      if (url === '/api/v1/categories') {
        throw serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi danh mục');
      }
      if (url === '/api/v1/products/facets') {
        throw serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi facet');
      }
      if (url.includes('/specs-schema')) {
        throw serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi schema');
      }
      if (url === '/api/v1/products') return pageOf([PRODUCT]);
      return ok([]);
    });

    renderPage('/products?category=GPU');
    expect(await screen.findByText('ASUS Dual RTX 4060')).toBeInTheDocument();
    expect(screen.getByText('Không tải được danh mục')).toBeInTheDocument();
    expect(screen.getByText('Không tải được bộ lọc')).toBeInTheDocument();
  });

  it('TC-CHAT-39: /products?search= gửi từ khóa lên server, hiện câu tìm, ẩn gợi ý dành cho AI', async () => {
    let items: unknown[] = [PRODUCT];
    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation(async (url) =>
      url === '/api/v1/products' ? pageOf(items) : ok([])
    );

    renderPage('/products?search=RTX%204060');

    // Chưa có kết quả thì không ghép số lượng cũ với câu tìm mới
    expect(screen.getByText('Đang tìm "RTX 4060"')).toBeInTheDocument();
    expect(await screen.findByText('ASUS Dual RTX 4060')).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledWith('/api/v1/products', { params: { search: 'RTX 4060' } });
    expect(screen.getByText(/Tìm thấy/)).toHaveTextContent('Tìm thấy 1 sản phẩm cho "RTX 4060"');
    expect(screen.getByRole('button', { name: 'Thường' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Gợi ý:')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    cleanup();
    items = [];
    renderPage('/products?search=rtx%205090');
    expect(await screen.findByText('Không tìm thấy linh kiện phù hợp')).toBeInTheDocument();
  });

  it('yêu cầu cũ lỗi về trễ không đè lên danh sách mới vừa tải đúng', async () => {
    let rejectFirst!: (reason?: unknown) => void;
    let callCount = 0;

    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/api/v1/categories') {
        return Promise.resolve(
          ok([
            {
              category_id: 'root',
              category_code: 'PC',
              category_name: 'Linh kiện',
              parent_category_id: null,
              has_schema: false,
              children: [
                {
                  category_id: 'c-gpu',
                  category_code: 'GPU',
                  category_name: 'Card đồ họa',
                  parent_category_id: 'root',
                  has_schema: true,
                  children: [],
                },
              ],
            },
          ])
        );
      }
      if (url === '/api/v1/products') {
        callCount += 1;
        if (callCount === 1) {
          return new Promise((_, reject) => {
            rejectFirst = reject;
          });
        }
        return Promise.resolve(pageOf([PRODUCT]));
      }
      return Promise.resolve(ok([]));
    });

    renderPage('/products');
    const gpuBtn = await screen.findByRole('button', { name: /Card đồ họa/i });
    fireEvent.click(gpuBtn);

    expect(await screen.findByText('ASUS Dual RTX 4060')).toBeInTheDocument();
    rejectFirst(serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi cũ đến muộn'));
    await waitFor(() => {
      expect(screen.queryByText('Lỗi cũ đến muộn')).not.toBeInTheDocument();
    });
    expect(screen.getByText('ASUS Dual RTX 4060')).toBeInTheDocument();
  });
});
