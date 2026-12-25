import { describe, expect, it } from 'vitest';
import { MOCK_PRODUCTS } from '@/services/mockData';
import { evaluateBuildOffline } from '@/services/pcBuilderService';
import { analyzeAndSuggestUpgradesOffline } from './upgradeOfflineAnalyzer';

describe('upgradeOfflineAnalyzer (TC-UC3-15)', () => {
  const findFirst = (cat: string, pick: 'max' | 'min') => {
    const list = MOCK_PRODUCTS.filter(
      (p) =>
        p.is_active &&
        !p.deleted_at &&
        p.stock_quantity > 0 &&
        p.category.category_code.toUpperCase() === cat
    ).sort((a, b) => (a.benchmark_score ?? 0) - (b.benchmark_score ?? 0));
    return pick === 'min' ? list[0] : list[list.length - 1];
  };

  it('returns UPGRADE_AVAILABLE with rule_engine_verified options for GPU-bound build', () => {
    const cpu = findFirst('CPU', 'max');
    const gpu = findFirst('GPU', 'min');
    const psu = findFirst('PSU', 'max');

    const res = analyzeAndSuggestUpgradesOffline(
      {
        current_items: [
          { product_id: cpu.product_id, quantity: 1, slot_code: 'CPU' },
          { product_id: gpu.product_id, quantity: 1, slot_code: 'GPU' },
          { product_id: psu.product_id, quantity: 1, slot_code: 'PSU' },
        ],
        budget_vnd: 25_000_000,
        goal: 'GAMING',
        max_options: 3,
      },
      evaluateBuildOffline
    );

    expect(res.ai_fallback).toBe(true);
    expect(res.outcome_status).toBe('UPGRADE_AVAILABLE');
    expect(res.options.length).toBeGreaterThan(0);
    expect(res.options[0].rule_engine_verified).toBe(true);
    expect(res.options[0].total_upgrade_cost_vnd).toBeLessThanOrEqual(25_000_000);
  });

  it('returns BUDGET_TOO_LOW when budget is insufficient for meaningful upgrade', () => {
    const cpu = findFirst('CPU', 'max');
    const gpu = findFirst('GPU', 'min');
    const psu = findFirst('PSU', 'max');

    const res = analyzeAndSuggestUpgradesOffline(
      {
        current_items: [
          { product_id: cpu.product_id, quantity: 1, slot_code: 'CPU' },
          { product_id: gpu.product_id, quantity: 1, slot_code: 'GPU' },
          { product_id: psu.product_id, quantity: 1, slot_code: 'PSU' },
        ],
        budget_vnd: 500_000,
        goal: 'GAMING',
      },
      evaluateBuildOffline
    );

    expect(res.outcome_status).toBe('BUDGET_TOO_LOW');
    expect(res.minimum_recommended_budget_vnd).toBeGreaterThan(500_000);
    expect(res.additional_budget_needed_vnd).toBeGreaterThan(0);
  });
});
