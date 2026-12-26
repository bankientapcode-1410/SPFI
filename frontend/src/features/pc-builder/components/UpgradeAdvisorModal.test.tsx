import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpgradeSuggestionResponse } from '@/features/pc-builder/types/builder.types';
import { pcBuilderService } from '@/services/pcBuilderService';
import { serverError } from '@/test/apiErrors';
import { UpgradeAdvisorModal } from './UpgradeAdvisorModal';

vi.mock('@/services/pcBuilderService', () => ({
  pcBuilderService: {
    getUpgradeSuggestions: vi.fn(),
  },
}));

const mockedGetUpgrades = vi.mocked(pcBuilderService.getUpgradeSuggestions);

const baseAnalysis: UpgradeSuggestionResponse['analysis'] = {
  bottleneck_type: 'GPU_BOUND',
  bottleneck_severity: 'HIGH',
  bottleneck_slot: 'GPU',
  bottleneck_percent: 28,
  balance_index: 68,
  balance_label: 'KHÁ TỐT',
  estimated_tdp_w: 290,
  recommended_psu_w: 550,
  selected_psu_wattage_w: 650,
  psu_load_percent: 44.6,
  upgrade_potential_score: 86,
  platform_aging: false,
  headline: 'Phát hiện điểm nghẽn đồ họa (GPU Bound)',
  component_assessments: [
    {
      slot_code: 'CPU',
      product_id: 'cpu-1',
      product_name: 'Intel Core i5-13600K',
      benchmark_score: 91,
      tier_label: 'CAO CẤP',
      is_bottleneck: false,
      note: 'Hoạt động tốt',
    },
    {
      slot_code: 'GPU',
      product_id: 'gpu-1',
      product_name: 'GTX 1660 Super',
      benchmark_score: 74,
      tier_label: 'PHỔ THÔNG',
      is_bottleneck: true,
      note: 'Nút thắt khung hình',
    },
  ],
};

const availableResponse: UpgradeSuggestionResponse = {
  outcome_status: 'UPGRADE_AVAILABLE',
  budget_vnd: 10_000_000,
  goal: 'GAMING',
  analysis: baseAnalysis,
  options: [
    {
      option_id: 'OPT-1',
      priority_rank: 1,
      title: 'Nâng cấp Card đồ họa',
      badge: 'ƯU TIÊN #1 · GIẢI QUYẾT NGHẼN',
      is_combo: false,
      total_upgrade_cost_vnd: 7_990_000,
      remaining_budget_vnd: 2_010_000,
      rule_engine_verified: true,
      remaining_warnings_count: 0,
      score_gain: 14,
      before_metrics: { balance_index: 68, estimated_tdp_w: 290, recommended_psu_w: 550 },
      after_metrics: { balance_index: 93, estimated_tdp_w: 310, recommended_psu_w: 550 },
      actions: [
        {
          action_type: 'REPLACE',
          slot_code: 'GPU',
          current_product_id: 'gpu-1',
          current_product_name: 'GTX 1660 Super',
          recommended_product: {
            product_id: 'gpu-new',
            name: 'ASUS Dual GeForce RTX 4060',
            brand: 'ASUS',
            category_code: 'GPU',
            category_name: 'VGA',
            image_url: '',
            price: 7_990_000,
            in_stock: true,
            benchmark_score: 88,
            key_specs: {},
          },
          quantity: 1,
          reason_tag: 'Giải quyết điểm nghẽn GPU',
        },
      ],
      compatibility_notes: ['Không có xung đột phần cứng'],
      ai_explanation: 'RTX 4060 giải quyết triệt để nghẽn đồ họa.',
    },
  ],
  minimum_recommended_budget_vnd: null,
  additional_budget_needed_vnd: null,
  ai_summary: 'Nên nâng cấp GPU để cân bằng với CPU.',
  ai_guidance: 'Ưu tiên OPT-1.',
  ai_fallback: false,
  evaluation_time_ms: 120,
};

const wrap = (data: UpgradeSuggestionResponse) => ({
  success: true,
  status_code: 200,
  message: 'OK',
  data,
  timestamp: new Date().toISOString(),
});

describe('UpgradeAdvisorModal (TC-UC3-13..15)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('TC-UC3-13 & TC-UC3-14: renders KPI, verified option and fires Apply / Add to Cart callbacks', async () => {
    mockedGetUpgrades.mockResolvedValueOnce(wrap(availableResponse));
    const onApply = vi.fn();
    const onAddCart = vi.fn();

    render(
      <UpgradeAdvisorModal
        isOpen
        currentItems={[{ product_id: 'gpu-1', quantity: 1, slot_code: 'GPU' }]}
        onApplyOption={onApply}
        onAddOptionToCart={onAddCart}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('upgrade-submit-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('bottleneck-summary-panel')).toBeInTheDocument();
    });
    expect(screen.getByText('28%')).toBeInTheDocument();
    expect(screen.getByText('Đã kiểm tra tương thích')).toBeInTheDocument();
    expect(screen.queryByText(/\d\s*ms$/)).not.toBeInTheDocument();
    expect(screen.getByText('ASUS Dual GeForce RTX 4060')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('upgrade-apply-builder-OPT-1'));
    expect(onApply).toHaveBeenCalledWith(availableResponse.options[0]);

    fireEvent.click(screen.getByTestId('upgrade-add-cart-OPT-1'));
    expect(onAddCart).toHaveBeenCalledWith(availableResponse.options[0]);
  });

  it('TC-UC3-15a: renders BUDGET_TOO_LOW and retries with minimum budget', async () => {
    mockedGetUpgrades
      .mockResolvedValueOnce(
        wrap({
          ...availableResponse,
          outcome_status: 'BUDGET_TOO_LOW',
          options: [],
          minimum_recommended_budget_vnd: 8_000_000,
          additional_budget_needed_vnd: 6_000_000,
        })
      )
      .mockResolvedValueOnce(wrap(availableResponse));

    render(
      <UpgradeAdvisorModal
        isOpen
        currentItems={[{ product_id: 'gpu-1', quantity: 1, slot_code: 'GPU' }]}
        onApplyOption={vi.fn()}
        onAddOptionToCart={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('upgrade-submit-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('upgrade-outcome-budget-too-low')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('upgrade-try-min-budget-btn'));
    await waitFor(() => {
      expect(mockedGetUpgrades).toHaveBeenCalledTimes(2);
      expect(mockedGetUpgrades).toHaveBeenLastCalledWith(
        expect.objectContaining({ budget_vnd: 8_000_000 })
      );
    });
  });

  it('TC-UC3-15b: renders ALREADY_BALANCED and PLATFORM_END_OF_LIFE outcomes', async () => {
    mockedGetUpgrades.mockResolvedValueOnce(
      wrap({
        ...availableResponse,
        outcome_status: 'ALREADY_BALANCED',
        options: [],
        analysis: { ...baseAnalysis, bottleneck_type: 'BALANCED', bottleneck_severity: 'NONE', bottleneck_slot: null },
      })
    );

    const { rerender } = render(
      <UpgradeAdvisorModal
        isOpen
        currentItems={[{ product_id: 'cpu-1', quantity: 1, slot_code: 'CPU' }]}
        onApplyOption={vi.fn()}
        onAddOptionToCart={vi.fn()}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('upgrade-submit-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('upgrade-outcome-already-balanced')).toBeInTheDocument();
    });

    mockedGetUpgrades.mockResolvedValueOnce(
      wrap({
        ...availableResponse,
        outcome_status: 'PLATFORM_END_OF_LIFE',
        options: [],
        minimum_recommended_budget_vnd: 16_500_000,
      })
    );
    rerender(
      <UpgradeAdvisorModal
        isOpen
        currentItems={[{ product_id: 'cpu-1', quantity: 1, slot_code: 'CPU' }]}
        onApplyOption={vi.fn()}
        onAddOptionToCart={vi.fn()}
        onStartFreshBuild={vi.fn()}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('upgrade-submit-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('upgrade-outcome-platform-eol')).toBeInTheDocument();
    });
  });

  it('TC-UI-09: báo lỗi ngân sách khi rời ô và không gọi API', () => {
    const { container } = render(
      <UpgradeAdvisorModal
        isOpen
        currentItems={[{ product_id: 'cpu-1', quantity: 1, slot_code: 'CPU' }]}
        onApplyOption={vi.fn()}
        onAddOptionToCart={vi.fn()}
        onStartFreshBuild={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const budget = container.querySelector<HTMLInputElement>('[name="budget"]')!;
    fireEvent.change(budget, { target: { value: '100000' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(budget);
    expect(screen.getByRole('alert')).toHaveTextContent('từ 500.000đ đến 500.000.000đ');

    fireEvent.click(screen.getByTestId('upgrade-submit-btn'));
    expect(mockedGetUpgrades).not.toHaveBeenCalled();
    expect(budget).toHaveFocus();
  });

  it('TC-UC3-16: lần phân tích sau nhận 500 hiện câu của server và xóa phương án cũ', async () => {
    mockedGetUpgrades.mockResolvedValueOnce(wrap(availableResponse));
    render(
      <UpgradeAdvisorModal
        isOpen
        currentItems={[{ product_id: 'cpu-1', quantity: 1, slot_code: 'CPU' }]}
        onApplyOption={vi.fn()}
        onAddOptionToCart={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('upgrade-submit-btn'));
    expect(await screen.findByTestId('upgrade-advisor-results')).toBeInTheDocument();

    mockedGetUpgrades.mockRejectedValueOnce(
      serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi phân tích nâng cấp từ máy chủ.')
    );
    fireEvent.click(screen.getByTestId('upgrade-submit-btn'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Lỗi phân tích nâng cấp từ máy chủ.'
    );
    expect(screen.queryByTestId('upgrade-advisor-results')).not.toBeInTheDocument();
  });
});
