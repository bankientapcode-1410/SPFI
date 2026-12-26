import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { pcBuilderService } from '@/services/pcBuilderService';
import { productService } from '@/services/productService';
import { serverError } from '@/test/apiErrors';
import { ComponentPickerModal } from './ComponentPickerModal';

describe('ComponentPickerModal Header Toolbar & Reset State (WBS 7.5.1)', () => {
  beforeEach(() => {
    vi.spyOn(productService, 'getFacets').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: [],
      timestamp: new Date().toISOString(),
    });
    vi.spyOn(pcBuilderService, 'searchSlotCandidates').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        content: [],
        page: 0,
        size: 12,
        total_elements: 0,
        total_pages: 0,
        first: true,
        last: true,
      },
      timestamp: new Date().toISOString(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('TC-UC2-33: Luôn hiển thị cố định nút Đặt lại màu xám (disabled) khi chưa chọn gì và kích hoạt khi có lọc hoặc đổi sort', async () => {
    render(
      <ComponentPickerModal
        isOpen={true}
        slotCode="CPU"
        currentItems={[]}
        onSelectProduct={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const searchInput = screen.getByPlaceholderText(/Tìm CPU/i) as HTMLInputElement;
    const sortSelect = screen.getByLabelText('Sắp xếp ứng viên') as HTMLSelectElement;
    const inStockBtn = screen.getByRole('button', { name: 'Còn hàng' });
    const compatBtn = screen.getByRole('button', { name: 'Chỉ hiện tương thích' });
    const resetBtn = screen.getByRole('button', { name: 'Đặt lại' });

    // Ban đầu nút Đặt lại luôn có mặt trong DOM, màu xám và bị vô hiệu hóa
    expect(resetBtn).toBeInTheDocument();
    expect(resetBtn).toBeDisabled();
    expect(resetBtn.className).toContain('bg-slate-100');
    expect(resetBtn.className).toContain('text-slate-400');
    expect(resetBtn.className).toContain('cursor-not-allowed');

    await waitFor(() => {
      expect(pcBuilderService.searchSlotCandidates).toHaveBeenCalled();
    });
    const callCountBeforeDisabledClick = vi.mocked(
      pcBuilderService.searchSlotCandidates
    ).mock.calls.length;
    // Bấm khi đang disabled không kích hoạt thao tác hay gọi lại API
    fireEvent.click(resetBtn);
    expect(pcBuilderService.searchSlotCandidates).toHaveBeenCalledTimes(
      callCountBeforeDisabledClick
    );

    // Nhập từ khóa tìm kiếm cũng bật Đặt lại; xóa từ khóa trả lại disabled tại chỗ
    fireEvent.change(searchInput, { target: { value: 'Core' } });
    expect(screen.getByRole('button', { name: 'Đặt lại' })).toBe(resetBtn);
    expect(resetBtn).toBeEnabled();
    fireEvent.click(screen.getByLabelText('Xóa từ khóa tìm kiếm'));
    expect(searchInput.value).toBe('');
    expect(screen.getByRole('button', { name: 'Đặt lại' })).toBe(resetBtn);
    expect(resetBtn).toBeDisabled();

    // Bật "Còn hàng": nút Đặt lại giữ nguyên node DOM, chuyển sang enabled
    fireEvent.click(inStockBtn);
    expect(inStockBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Đặt lại' })).toBe(resetBtn);
    expect(resetBtn).toBeEnabled();
    expect(resetBtn.className).not.toContain('cursor-not-allowed');

    // Tắt "Còn hàng": nút Đặt lại vẫn không ẩn đi mà quay về màu xám disabled
    fireEvent.click(inStockBtn);
    expect(inStockBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Đặt lại' })).toBe(resetBtn);
    expect(resetBtn).toBeDisabled();
    expect(resetBtn.className).toContain('bg-slate-100');

    // Đổi sort != newest cũng kích hoạt nút Đặt lại
    fireEvent.change(sortSelect, { target: { value: 'price_asc' } });
    expect(sortSelect.value).toBe('price_asc');
    expect(resetBtn).toBeEnabled();

    // Bấm Đặt lại khi đang bật nhiều điều kiện: reset tất cả và giữ nguyên nút Đặt lại disabled
    fireEvent.change(searchInput, { target: { value: 'i5' } });
    fireEvent.click(inStockBtn);
    fireEvent.click(compatBtn);
    expect(compatBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(resetBtn);

    expect(searchInput.value).toBe('');
    expect(sortSelect.value).toBe('newest');
    expect(inStockBtn).toHaveAttribute('aria-pressed', 'false');
    expect(compatBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Đặt lại' })).toBe(resetBtn);
    expect(resetBtn).toBeDisabled();
    expect(resetBtn.className).toContain('bg-slate-100');
    expect(resetBtn.className).toContain('text-slate-400');
    expect(resetBtn.className).toContain('cursor-not-allowed');

    await waitFor(() => {
      expect(pcBuilderService.searchSlotCandidates).toHaveBeenLastCalledWith(
        'CPU',
        expect.objectContaining({
          compatible_only: false,
          in_stock_only: false,
          sort: 'newest',
          page: 0,
        }),
        expect.any(AbortSignal)
      );
    });
  });

  it('TC-UC2-68: lỗi 500 xóa danh sách, ẩn số lượng/phân trang, hiện câu của server và Thử lại được', async () => {
    const searchSpy = vi.mocked(pcBuilderService.searchSlotCandidates);
    searchSpy.mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        content: [
          {
            product: {
              product_id: 'cpu-1',
              name: 'Intel Core i5-14400F',
              brand: 'INTEL',
              category_code: 'CPU',
              category_name: 'CPU',
              image_url: '',
              price: 5_000_000,
              in_stock: true,
              benchmark_score: 80,
              key_specs: {},
            },
            compat_status: 'COMPATIBLE',
            compat_summary: 'Tương thích',
            blocking_errors: [],
            warnings: [],
          },
        ],
        page: 0,
        size: 12,
        total_elements: 15,
        total_pages: 2,
        first: true,
        last: false,
      },
      timestamp: new Date().toISOString(),
    });

    render(
      <ComponentPickerModal
        isOpen={true}
        slotCode="CPU"
        currentItems={[]}
        onSelectProduct={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(await screen.findByText('Intel Core i5-14400F')).toBeInTheDocument();
    expect(screen.getByText('15 sản phẩm')).toBeInTheDocument();

    searchSpy.mockRejectedValue(
      serverError(500, 'INTERNAL_SERVER_ERROR', 'Không tải được ứng viên từ máy chủ.')
    );
    fireEvent.click(screen.getByRole('button', { name: 'Còn hàng' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tải được ứng viên từ máy chủ.'
    );
    expect(screen.queryByText('Intel Core i5-14400F')).not.toBeInTheDocument();
    expect(screen.queryByText('15 sản phẩm')).not.toBeInTheDocument();
    expect(screen.queryByText(/Trang \d+ \/ \d+/)).not.toBeInTheDocument();

    searchSpy.mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        content: [],
        page: 0,
        size: 12,
        total_elements: 0,
        total_pages: 0,
        first: true,
        last: true,
      },
      timestamp: new Date().toISOString(),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => {
      expect(searchSpy).toHaveBeenLastCalledWith(
        'CPU',
        expect.objectContaining({ in_stock_only: true }),
        expect.any(AbortSignal)
      );
    });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('TC-PROD-44: bộ lọc nhanh getFacets trả 500 thì ẩn hàng lọc nhanh nhưng vẫn hiện linh kiện', async () => {
    vi.mocked(productService.getFacets).mockRejectedValueOnce(
      serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi facet')
    );
    vi.mocked(pcBuilderService.searchSlotCandidates).mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        content: [
          {
            product: {
              product_id: 'cpu-ok',
              name: 'Intel Core i5-14400F',
              brand: 'INTEL',
              category_code: 'CPU',
              category_name: 'CPU',
              image_url: '',
              price: 5_000_000,
              in_stock: true,
              benchmark_score: 80,
              key_specs: {},
            },
            compat_status: 'COMPATIBLE',
            compat_summary: 'Tương thích',
            blocking_errors: [],
            warnings: [],
          },
        ],
        page: 0,
        size: 12,
        total_elements: 1,
        total_pages: 1,
        first: true,
        last: true,
      },
      timestamp: new Date().toISOString(),
    });

    render(
      <ComponentPickerModal
        isOpen={true}
        slotCode="CPU"
        currentItems={[]}
        onSelectProduct={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(await screen.findByText('Intel Core i5-14400F')).toBeInTheDocument();
    expect(screen.queryByText('Thương hiệu:')).not.toBeInTheDocument();
  });
});
