import { afterEach, describe, expect, it, vi } from 'vitest';
import apiClient from './apiClient';
import { categoryService } from './categoryService';
import { OFFLINE_ERRORS, serverError } from '@/test/apiErrors';

describe('categoryService API errors (DD-UC5-CATALOG-API-ERRORS)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('TC-CAT-07: ném lỗi khi server trả 500; dùng dữ liệu giả lập khi mất kết nối; specs-schema 404 PROD_CATEGORY_NOT_FOUND trả has_schema=false', async () => {
    const err500 = serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi máy chủ danh mục');

    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(err500);
    await expect(categoryService.getCategoryTree()).rejects.toBe(err500);

    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(err500);
    await expect(categoryService.getCategorySpecsSchema('CPU')).rejects.toBe(err500);

    // 404 PROD_CATEGORY_NOT_FOUND -> has_schema = false
    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(
      serverError(404, 'PROD_CATEGORY_NOT_FOUND', 'Danh mục chưa có schema thông số')
    );
    const noSchemaRes = await categoryService.getCategorySpecsSchema('NEW_CAT');
    expect(noSchemaRes.success).toBe(true);
    expect(noSchemaRes.data.has_schema).toBe(false);
    expect(noSchemaRes.data.fields).toEqual([]);

    // Offline -> mock fallback
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const [, offlineErr] of OFFLINE_ERRORS) {
        vi.spyOn(apiClient, 'get').mockRejectedValueOnce(offlineErr);
        const treeRes = await categoryService.getCategoryTree();
        expect(treeRes.success).toBe(true);
        expect(treeRes.data.length).toBeGreaterThan(0);

        vi.spyOn(apiClient, 'get').mockRejectedValueOnce(offlineErr);
        const schemaRes = await categoryService.getCategorySpecsSchema('CPU');
        expect(schemaRes.success).toBe(true);
        expect(schemaRes.data.has_schema).toBe(true);
      }
    } finally {
      warnSpy.mockRestore();
    }
  });
});
