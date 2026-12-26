import { afterEach, describe, expect, it, vi } from 'vitest';
import apiClient from '@/services/apiClient';
import { serverError } from '@/test/apiErrors';
import { useCategoryStore } from './useCategoryStore';

describe('useCategoryStore API errors (TC-PROD-44)', () => {
  afterEach(() => {
    useCategoryStore.setState({ categories: [], selectedCategoryCode: null, isLoading: false, error: null });
    vi.restoreAllMocks();
  });

  it('500 sau khi đã có danh mục giữ nguyên danh mục cũ và đặt error là câu của server', async () => {
    const existing = [
      {
        category_id: 'c1',
        category_code: 'CPU',
        category_name: 'CPU',
        parent_category_id: null,
        has_schema: true,
        children: [],
      },
    ];
    useCategoryStore.setState({ categories: existing, error: null });

    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(
      serverError(500, 'INTERNAL_SERVER_ERROR', 'Không tải được cây danh mục từ server.')
    );

    await useCategoryStore.getState().fetchCategories();

    const state = useCategoryStore.getState();
    expect(state.categories).toEqual(existing);
    expect(state.error).toBe('Không tải được cây danh mục từ server.');
    expect(state.isLoading).toBe(false);
  });
});
