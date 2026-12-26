import { afterEach, describe, expect, it, vi } from 'vitest';
import apiClient from './apiClient';
import { pcBuilderService } from './pcBuilderService';
import { MOCK_PRODUCTS } from './mockData';
import { OFFLINE_ERRORS, serverError } from '@/test/apiErrors';

const KNOWN_CPU = MOCK_PRODUCTS.find((p) => p.category.category_code === 'CPU')!;
const UNKNOWN_ID = '00000000-0000-0000-0000-999999999999';

const SERVICE_CALLS: Array<[string, () => Promise<unknown>]> = [
  ['searchSlotCandidates', () => pcBuilderService.searchSlotCandidates('CPU', {})],
  [
    'evaluateBuild',
    () =>
      pcBuilderService.evaluateBuild({
        items: [{ product_id: KNOWN_CPU.product_id, quantity: 1, slot_code: 'CPU' }],
      }),
  ],
  [
    'getQuickFix',
    () =>
      pcBuilderService.getQuickFix({
        current_items: [{ product_id: KNOWN_CPU.product_id, quantity: 1, slot_code: 'CPU' }],
        violation_rule_id: 'r0000001-0000-0000-0000-000000000001',
      }),
  ],
  [
    'addBuildToCart',
    () =>
      pcBuilderService.addBuildToCart({
        items: [{ product_id: KNOWN_CPU.product_id, quantity: 1, slot_code: 'CPU' }],
        acknowledged_warnings: false,
      }),
  ],
  [
    'resolveShareBuild',
    () =>
      pcBuilderService.resolveShareBuild({
        items: [{ product_id: KNOWN_CPU.product_id, quantity: 1 }],
      }),
  ],
  [
    'getUpgradeSuggestions',
    () =>
      pcBuilderService.getUpgradeSuggestions({
        current_items: [{ product_id: KNOWN_CPU.product_id, quantity: 1, slot_code: 'CPU' }],
        budget_vnd: 10_000_000,
        goal: 'GAMING',
      }),
  ],
];

describe('pcBuilderService error handling (DD-UC2-API-ERRORS)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('TC-UC2-58: cả 6 hàm ném nguyên lỗi khi server trả 500, 502 có error_code hoặc 409', async () => {
    const serverErrors = [
      serverError(500, 'INTERNAL_SERVER_ERROR', 'Đã xảy ra lỗi máy chủ nội bộ.'),
      serverError(502, 'AI_UPSTREAM_ERROR', 'Dịch vụ AI tạm gián đoạn.'),
      serverError(409, 'BUILDER_COMPATIBILITY_CONFLICT', 'Cấu hình xung đột.'),
    ];

    for (const err of serverErrors) {
      for (const [, callFn] of SERVICE_CALLS) {
        vi.spyOn(apiClient, 'post').mockRejectedValueOnce(err);
        await expect(callFn()).rejects.toBe(err);
      }
    }
  });

  it('TC-UC2-59: cả 6 hàm dùng dữ liệu giả lập khi backend không chạy', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const [, offlineErr] of OFFLINE_ERRORS) {
        for (const [name, callFn] of SERVICE_CALLS) {
          vi.spyOn(apiClient, 'post').mockRejectedValueOnce(offlineErr);
          const result = (await callFn()) as { success: boolean; message: string; data: unknown };
          expect(result.success, name).toBe(true);
          expect(result.message, name).toMatch(/Offline Mock/i);
          expect(result.data, name).toBeTruthy();
        }
      }
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('TC-UC2-60: cả 6 hàm ném nguyên lỗi khi request bị hủy (ERR_CANCELED, AbortError)', async () => {
    const cancelErrors = [
      Object.assign(new Error('canceled'), { code: 'ERR_CANCELED' }),
      Object.assign(new Error('aborted'), { name: 'AbortError' }),
    ];

    for (const cancelErr of cancelErrors) {
      for (const [, callFn] of SERVICE_CALLS) {
        vi.spyOn(apiClient, 'post').mockRejectedValueOnce(cancelErr);
        await expect(callFn()).rejects.toBe(cancelErr);
      }
    }
  });

  it('TC-UC2-61: evaluateBuild mất kết nối có linh kiện ngoài dữ liệu giả lập thì báo chưa kiểm tra được', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      vi.spyOn(apiClient, 'post').mockRejectedValueOnce(OFFLINE_ERRORS[0][1]);
      await expect(
        pcBuilderService.evaluateBuild({
          items: [{ product_id: UNKNOWN_ID, quantity: 1, slot_code: 'CPU' }],
        })
      ).rejects.toThrow('Không kết nối được máy chủ nên chưa kiểm tra được cấu hình này.');
    } finally {
      warnSpy.mockRestore();
    }
  });
});
