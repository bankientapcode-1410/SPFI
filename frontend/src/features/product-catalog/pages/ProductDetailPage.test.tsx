import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import { serverError } from '@/test/apiErrors';
import { ProductDetailPage } from './ProductDetailPage';

const DETAIL = {
  product_id: 'prod-1',
  name: 'Intel Core i5-14400F',
  brand: 'INTEL',
  category: { category_id: 'c1', category_code: 'CPU', category_name: 'CPU' },
  description: 'CPU gaming',
  price: 5_000_000,
  in_stock: true,
  benchmark_score: 82,
  image_url: '',
  gallery_urls: [],
  specs: { socket_type: 'LGA1700' },
  spec_labels: {},
  created_at: '2026-01-01T00:00:00Z',
};

describe('ProductDetailPage API errors (TC-PROD-41)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const renderPage = () =>
    render(
      <MemoryRouter initialEntries={['/products/prod-1']}>
        <Routes>
          <Route path="/products/:id" element={<ProductDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

  it('500 hiện Không tải được sản phẩm kèm Thử lại; tải lại thành công', async () => {
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockRejectedValueOnce(serverError(500, 'INTERNAL_SERVER_ERROR', 'Máy chủ gặp sự cố.'));

    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không tải được sản phẩm');
    expect(alert).toHaveTextContent('Máy chủ gặp sự cố.');
    expect(screen.queryByText('Không tìm thấy sản phẩm')).not.toBeInTheDocument();

    getSpy.mockResolvedValueOnce({
      data: { success: true, status_code: 200, message: 'OK', data: DETAIL },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { name: 'Intel Core i5-14400F' })).toBeInTheDocument();
  });

  it('404 hiện Không tìm thấy sản phẩm', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(
      serverError(404, 'PROD_NOT_FOUND', 'Sản phẩm không tồn tại')
    );

    renderPage();
    expect(await screen.findByText('Không tìm thấy sản phẩm')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument();
  });
});
