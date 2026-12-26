import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import { MOCK_PRODUCTS } from '@/services/mockData';
import { useCartStore } from '@/stores/useCartStore';
import { getBuildSignature, usePCBuilderStore } from '@/stores/usePCBuilderStore';
import type { PCBuilderEvaluateResponse } from '@/features/pc-builder/types/builder.types';
import type { ProductSummaryDTO } from '@/features/product-catalog/types/product.types';
import { NETWORK_ERROR, serverError } from '@/test/apiErrors';
import { PCBuilderPage } from './PCBuilderPage';

const mockCpu = MOCK_PRODUCTS.find((p) => p.category.category_code === 'CPU')!;
const cpuSummary: ProductSummaryDTO = {
  product_id: mockCpu.product_id,
  name: mockCpu.name,
  brand: mockCpu.brand,
  category_code: 'CPU',
  category_name: 'Bộ vi xử lý (CPU)',
  image_url: mockCpu.image_url || '',
  price: mockCpu.price,
  in_stock: true,
  benchmark_score: mockCpu.benchmark_score,
  key_specs: { ...mockCpu.specs },
};

const customCpu: ProductSummaryDTO = {
  ...cpuSummary,
  product_id: 'custom-cpu-not-in-mock',
  name: 'CPU Custom Real Server',
  price: 6_500_000,
};

const makeEval = (
  overrides: Partial<PCBuilderEvaluateResponse> = {}
): PCBuilderEvaluateResponse => ({
  compatibility: {
    is_compatible: true,
    errors: [],
    warnings: [],
    info: [],
    unresolved_product_ids: [],
  },
  telemetry: {
    total_price: cpuSummary.price,
    estimated_tdp_w: 125,
    recommended_psu_w: 550,
    selected_psu_wattage_w: null,
    psu_load_percent: null,
    balance_index: null,
    balance_label: 'CHƯA ĐỦ DỮ LIỆU',
    selected_core_slots: 1,
    total_core_slots: 8,
    evaluation_time_ms: 1.2,
  },
  slot_statuses: {
    CPU: {
      status: 'COMPATIBLE',
      error_count: 0,
      warning_count: 0,
      info_count: 0,
      violation_rule_ids: [],
    },
  },
  gate_status: 'READY_SAFE',
  stock_issues: [],
  missing_recommended_slots: [],
  ...overrides,
});

const wrapApi = <T,>(data: T) => ({
  data: { success: true, status_code: 200, message: 'OK', data },
});

describe('PCBuilderPage API errors (DD-UC2-API-ERRORS)', () => {
  beforeEach(() => {
    localStorage.clear();
    usePCBuilderStore.getState().clearBuild();
    useCartStore.getState().clearCart();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    usePCBuilderStore.getState().clearBuild();
    useCartStore.getState().clearCart();
    localStorage.clear();
  });

  const renderPage = () =>
    render(
      <MemoryRouter initialEntries={['/builder']}>
        <PCBuilderPage />
      </MemoryRouter>
    );

  it('TC-UC2-65: evaluate 500 xóa nhãn tương thích, Thử lại gọi /evaluate, và CTA CHECK_FAILED vẫn gọi /add-to-cart (200/409/500)', async () => {
    const initialEval = makeEval();
    usePCBuilderStore.setState((state) => ({
      ...state,
      coreSlots: {
        ...state.coreSlots,
        CPU: [{ product: cpuSummary, quantity: 1 }],
      },
      evaluation: initialEval,
      evaluatedSignature: getBuildSignature([
        { product_id: cpuSummary.product_id, quantity: 1, slot_code: 'CPU' },
      ]),
    }));

    const postSpy = vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
      if (url === '/api/v1/pc-builder/evaluate') {
        throw serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi kiểm tra tương thích từ máy chủ.');
      }
      if (url === '/api/v1/pc-builder/add-to-cart') {
        throw serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi máy chủ khi thêm vào giỏ.');
      }
      throw new Error(`Unexpected url ${url}`);
    });

    renderPage();

    // Đang tương thích trước khi đánh giá lỗi
    expect(screen.getByText('100% Tương thích')).toBeInTheDocument();

    // Trigger evaluate lỗi 500
    await act(async () => {
      await usePCBuilderStore.getState().triggerEvaluate({ immediate: true });
    });

    await waitFor(() => {
      expect(screen.getByTestId('diagnostics-error-state')).toHaveTextContent(
        'Lỗi kiểm tra tương thích từ máy chủ.'
      );
    });
    expect(screen.queryByText('100% Tương thích')).not.toBeInTheDocument();
    expect(document.getElementById('builder-slot-CPU')).toHaveTextContent('Chưa kiểm tra');
    expect(screen.getByTestId('builder-gate-status-badge')).toHaveTextContent(
      'Chưa kiểm tra được tương thích'
    );

    const cta = screen.getByTestId('builder-gate-cta-btn');
    expect(cta).toBeEnabled();
    expect(cta).toHaveTextContent('Thêm vào giỏ (chưa kiểm tra)');

    // Bấm nút chính ở CHECK_FAILED -> gọi /add-to-cart (500)
    fireEvent.click(cta);
    await waitFor(() => {
      expect(screen.getByTestId('builder-gate-feedback')).toHaveTextContent(
        'Chưa thêm được vào giỏ hàng: Lỗi máy chủ khi thêm vào giỏ.'
      );
    });
    expect(postSpy.mock.calls.some(([u]) => u === '/api/v1/pc-builder/add-to-cart')).toBe(true);
    expect(useCartStore.getState().items).toHaveLength(0);

    // Bấm Thử lại ở sidebar -> gọi /evaluate thành công -> trở lại READY_SAFE
    postSpy.mockImplementation(async (url) => {
      if (url === '/api/v1/pc-builder/evaluate') return wrapApi(makeEval());
      if (url === '/api/v1/pc-builder/add-to-cart') {
        return wrapApi({
          cart_persisted: false,
          cart_id: null,
          gate_status: 'READY_SAFE',
          added_items_count: 1,
          subtotal_price: cpuSummary.price,
          items: [
            {
              product_id: cpuSummary.product_id,
              slot_code: 'CPU',
              name: cpuSummary.name,
              category_code: 'CPU',
              image_url: '',
              unit_price: cpuSummary.price,
              quantity: 1,
              line_total: cpuSummary.price,
              available_stock: 10,
            },
          ],
        });
      }
      throw new Error(`Unexpected url ${url}`);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => {
      expect(screen.getByTestId('builder-gate-cta-btn')).toHaveTextContent(
        'Thêm trọn bộ vào giỏ hàng'
      );
    });
    expect(screen.getByText('100% Tương thích')).toBeInTheDocument();
  });

  it('TC-UC2-66: add-to-cart 500 đóng RiskConfirmationModal và reset ack; 409 giữ câu lỗi sau khi đánh giá lại rồi mất khi đổi linh kiện', async () => {
    const warningEval = makeEval({
      gate_status: 'WARNING_CONFIRM_REQUIRED',
      compatibility: {
        is_compatible: true,
        errors: [],
        warnings: [
          {
            rule_id: 'r-warn',
            rule_name: 'PSU Headroom',
            severity: 'WARNING',
            message: 'Nguồn sát tải.',
            source_product: null,
            target_product: null,
          },
        ],
        info: [],
        unresolved_product_ids: [],
      },
    });

    usePCBuilderStore.setState((state) => ({
      ...state,
      coreSlots: {
        ...state.coreSlots,
        CPU: [{ product: cpuSummary, quantity: 1 }],
      },
      evaluation: warningEval,
      evaluatedSignature: getBuildSignature([
        { product_id: cpuSummary.product_id, quantity: 1, slot_code: 'CPU' },
      ]),
    }));

    vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
      if (url === '/api/v1/pc-builder/add-to-cart') {
        throw serverError(500, 'INTERNAL_SERVER_ERROR', 'Hệ thống tạm bận.');
      }
      if (url === '/api/v1/pc-builder/evaluate') {
        throw serverError(500, 'INTERNAL_SERVER_ERROR', 'Không đánh giá lại được.');
      }
      throw new Error(`Unexpected url ${url}`);
    });

    renderPage();

    // Mở RiskConfirmationModal rồi xác nhận -> server 500 -> đóng modal, reset ack, không thêm giỏ
    fireEvent.click(screen.getByTestId('builder-gate-cta-btn'));
    expect(screen.getByTestId('risk-confirmation-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('risk-confirmation-checkbox'));
    fireEvent.click(screen.getByTestId('risk-confirmation-submit-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('builder-gate-feedback')).toHaveTextContent(
        'Chưa thêm được vào giỏ hàng: Hệ thống tạm bận.'
      );
    });
    expect(screen.queryByTestId('risk-confirmation-modal')).not.toBeInTheDocument();
    expect(usePCBuilderStore.getState().acknowledgedWarnings).toBe(false);
    expect(useCartStore.getState().items).toHaveLength(0);
    expect(useCartStore.getState().addToCartPopup?.isOpen).not.toBe(true);

    // Chuyển sang 409 -> /evaluate trả 500 (đổi sang CHECK_FAILED) -> câu lỗi 409 vẫn phải còn
    vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
      if (url === '/api/v1/pc-builder/add-to-cart') {
        throw serverError(
          409,
          'BUILDER_COMPATIBILITY_CONFLICT',
          'Cấu hình vừa phát sinh xung đột trên máy chủ.',
          [{ field: cpuSummary.product_id, message: 'Chi tiết kỹ thuật' }]
        );
      }
      if (url === '/api/v1/pc-builder/evaluate') {
        throw serverError(500, 'INTERNAL_SERVER_ERROR', 'Không đánh giá lại được.');
      }
      throw new Error(`Unexpected url ${url}`);
    });

    act(() => {
      usePCBuilderStore.setState({ evaluation: makeEval({ gate_status: 'READY_SAFE' }) });
    });
    await waitFor(() => {
      expect(screen.getByTestId('builder-gate-cta-btn')).toHaveTextContent(
        'Thêm trọn bộ vào giỏ hàng'
      );
    });
    fireEvent.click(screen.getByTestId('builder-gate-cta-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('diagnostics-error-state')).toBeInTheDocument();
    });
    expect(screen.getByTestId('builder-gate-feedback')).toHaveTextContent(
      'Cấu hình vừa phát sinh xung đột trên máy chủ.'
    );
    expect(screen.getByTestId('builder-gate-feedback')).not.toHaveTextContent(
      'Chi tiết kỹ thuật'
    );

    // Đổi linh kiện -> câu lỗi biến mất
    act(() => {
      usePCBuilderStore.getState().selectProduct('CPU', customCpu);
    });
    await waitFor(() => {
      expect(screen.queryByTestId('builder-gate-feedback')).not.toBeInTheDocument();
    });
  });

  it('TC-UC2-71: mất kết nối khi thêm vào giỏ (linh kiện mẫu, đã xác nhận, chưa đánh giá)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      vi.spyOn(apiClient, 'post').mockRejectedValue(NETWORK_ERROR);

      // Case 1: linh kiện có trong MOCK_PRODUCTS -> thêm được
      usePCBuilderStore.setState((state) => ({
        ...state,
        coreSlots: {
          ...state.coreSlots,
          CPU: [{ product: cpuSummary, quantity: 1 }],
        },
        evaluation: makeEval({ is_offline_mock: true }),
        evaluatedSignature: getBuildSignature([
          { product_id: cpuSummary.product_id, quantity: 1, slot_code: 'CPU' },
        ]),
      }));
      const { unmount } = renderPage();
      fireEvent.click(screen.getByTestId('builder-gate-cta-btn'));
      await waitFor(() => {
        expect(useCartStore.getState().items).toHaveLength(1);
      });
      unmount();

      // Case 2: linh kiện ngoài mock, ĐÃ được server xác nhận đúng chữ ký -> thêm được
      useCartStore.getState().clearCart();
      usePCBuilderStore.setState((state) => ({
        ...state,
        coreSlots: {
          ...state.coreSlots,
          CPU: [{ product: customCpu, quantity: 1 }],
        },
        evaluation: makeEval({ is_offline_mock: false }),
        evaluatedSignature: getBuildSignature([
          { product_id: customCpu.product_id, quantity: 1, slot_code: 'CPU' },
        ]),
      }));
      const view2 = renderPage();
      fireEvent.click(screen.getByTestId('builder-gate-cta-btn'));
      await waitFor(() => {
        expect(useCartStore.getState().items).toHaveLength(1);
      });
      view2.unmount();

      // Case 3: linh kiện ngoài mock, VỪA đổi (chữ ký không khớp) -> báo mất kết nối, giỏ không đổi
      useCartStore.getState().clearCart();
      usePCBuilderStore.setState((state) => ({
        ...state,
        coreSlots: {
          ...state.coreSlots,
          CPU: [{ product: customCpu, quantity: 1 }],
        },
        evaluation: makeEval({ is_offline_mock: false }),
        evaluatedSignature: 'stale-signature',
      }));
      renderPage();
      fireEvent.click(screen.getByTestId('builder-gate-cta-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('builder-gate-feedback')).toHaveTextContent(
          'Không kết nối được máy chủ nên chưa thêm được vào giỏ hàng.'
        );
      });
      expect(useCartStore.getState().items).toHaveLength(0);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
