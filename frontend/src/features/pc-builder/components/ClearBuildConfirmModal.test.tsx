import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ProductSummaryDTO } from '@/features/product-catalog/types/product.types';
import { pcBuilderService } from '@/services/pcBuilderService';
import { PC_BUILDER_STORAGE_KEY, usePCBuilderStore } from '@/stores/usePCBuilderStore';
import { PCBuilderPage } from '../pages/PCBuilderPage';

const makeProduct = (
  overrides: Partial<ProductSummaryDTO> & {
    product_id: string;
    category_code: string;
  }
): ProductSummaryDTO => ({
  name: `Sản phẩm ${overrides.product_id}`,
  brand: 'ASUS',
  category_name: overrides.category_code,
  image_url: '',
  price: 5_000_000,
  in_stock: true,
  benchmark_score: 85,
  key_specs: {},
  ...overrides,
});

describe('TC-UC2-34: Nút Xóa tất cả thiết bị đã chọn trên PC Builder & ClearBuildConfirmModal', () => {
  beforeEach(() => {
    localStorage.clear();
    usePCBuilderStore.getState().clearBuild();
    vi.restoreAllMocks();
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }
    vi.spyOn(pcBuilderService, 'evaluateBuild').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        compatibility: {
          is_compatible: true,
          errors: [],
          warnings: [],
          info: [],
          unresolved_product_ids: [],
        },
        telemetry: {
          total_price: 15_000_000,
          estimated_tdp_w: 165,
          recommended_psu_w: 550,
          selected_psu_wattage_w: null,
          psu_load_percent: null,
          balance_index: null,
          balance_label: 'Cơ bản',
          selected_core_slots: 1,
          total_core_slots: 8,
          evaluation_time_ms: 2.1,
        },
        slot_statuses: {},
        gate_status: 'READY_SAFE',
        stock_issues: [],
        missing_recommended_slots: [],
      },
    });
  });

  afterEach(() => {
    cleanup();
    usePCBuilderStore.getState().clearBuild();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('vô hiệu hóa nút Xóa tất cả khi cấu hình rỗng, xác nhận hủy giữ nguyên và xác nhận xóa gỡ sạch toàn bộ linh kiện + ngoại vi', () => {
    const { rerender } = render(
      <MemoryRouter>
        <PCBuilderPage />
      </MemoryRouter>
    );

    const telemetryRegion = screen.getByTestId('builder-telemetry-region');
    const clearAllBtn = screen.getByTestId('builder-clear-all-btn');
    const bottomClearBtn = screen.getByTestId('builder-bottom-clear-all-btn');

    // 0. Nút Xóa tất cả nằm bên dưới thanh tính toán/hiệu năng (BuilderTelemetryBar)
    expect(
      telemetryRegion.compareDocumentPosition(clearAllBtn) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    // 1. Khi rỗng -> cả 2 nút đều render cố định nhưng bị disabled
    expect(clearAllBtn).toBeDisabled();
    expect(bottomClearBtn).toBeDisabled();
    expect(clearAllBtn).toHaveTextContent('Xóa tất cả');

    // 2. Chọn 1 CPU (core) và 1 MONITOR (peripheral)
    const cpu = makeProduct({
      product_id: 'cpu-clear-1',
      name: 'Intel Core i5-14600K',
      category_code: 'CPU',
      price: 7_990_000,
    });
    const monitor = makeProduct({
      product_id: 'mon-clear-1',
      name: 'LG UltraGear 27 inch 165Hz',
      category_code: 'MONITOR',
      price: 5_490_000,
    });

    act(() => {
      usePCBuilderStore.getState().loadFromResolved([
        { slot_code: 'CPU', quantity: 1, product: cpu },
        { slot_code: 'MONITOR', quantity: 1, product: monitor },
      ]);
    });

    rerender(
      <MemoryRouter>
        <PCBuilderPage />
      </MemoryRouter>
    );

    expect(clearAllBtn).toBeEnabled();
    expect(bottomClearBtn).toBeEnabled();
    expect(clearAllBtn).toHaveTextContent('Xóa tất cả (2)');

    // 3. Bấm nút ở Bottom Bar -> mở hộp thoại xác nhận -> bấm Hủy giữ nguyên
    fireEvent.click(bottomClearBtn);
    const confirmModal = screen.getByTestId('builder-clear-confirm-modal');
    expect(confirmModal).toBeInTheDocument();
    expect(confirmModal).toHaveTextContent('2 thiết bị');

    fireEvent.click(screen.getByTestId('builder-clear-cancel-btn'));
    expect(screen.queryByTestId('builder-clear-confirm-modal')).not.toBeInTheDocument();
    expect(usePCBuilderStore.getState().getSelectedItemsInput()).toHaveLength(2);

    // 4. Bấm nút Xóa tất cả dưới Telemetry Bar -> xác nhận Xóa tất cả -> xóa sạch coreSlots, peripherals & localStorage
    fireEvent.click(clearAllBtn);
    expect(screen.getByTestId('builder-clear-confirm-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('builder-clear-confirm-btn'));

    expect(screen.queryByTestId('builder-clear-confirm-modal')).not.toBeInTheDocument();
    expect(usePCBuilderStore.getState().getSelectedItemsInput()).toHaveLength(0);
    expect(usePCBuilderStore.getState().coreSlots.CPU).toHaveLength(0);
    expect(usePCBuilderStore.getState().peripherals.MONITOR).toHaveLength(0);
    expect(localStorage.getItem(PC_BUILDER_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('builder-share-notice')).toHaveTextContent(
      'Đã xóa tất cả thiết bị đã chọn khỏi cấu hình PC.'
    );
    expect(screen.getByTestId('builder-clear-all-btn')).toBeDisabled();
    expect(screen.getByTestId('builder-bottom-clear-all-btn')).toBeDisabled();
  });
});
