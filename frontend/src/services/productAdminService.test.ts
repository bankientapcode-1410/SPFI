import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETWORK_ERROR, OFFLINE_ERRORS, serverError } from '@/test/apiErrors';

let api: (typeof import('./apiClient'))['default'];
let service: (typeof import('./productAdminService'))['productAdminService'];

const LEAF_CATEGORY_ID = 'c0000001-0000-0000-0000-000000000001';
const UNKNOWN_ID = 'khong-co-trong-du-lieu-gia-lap';

const failWith = (error: unknown) =>
  (['get', 'post', 'patch', 'delete'] as const).forEach((method) =>
    vi.spyOn(api, method).mockRejectedValue(error)
  );

async function mockProducts() {
  failWith(NETWORK_ERROR);
  const res = await service.getAdminProducts({ include_deleted: true, size: 1000 });
  return structuredClone(res.data.content);
}
const mockProduct = async (id: string) => (await mockProducts()).find((p) => p.product_id === id)!;

beforeEach(async () => {
  // Dữ liệu giả lập nằm trong biến của module, nạp lại để các test không ảnh hưởng nhau.
  vi.resetModules();
  api = (await import('./apiClient')).default;
  service = (await import('./productAdminService')).productAdminService;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('TC-PROD-34: server trả lỗi thì ném nguyên lỗi', () => {
  const CONFLICT = serverError(409, 'PROD_SYNC_IN_PROGRESS', 'Sản phẩm đang đồng bộ');

  it.each<[string, (id: string) => Promise<unknown>]>([
    ['getAdminProducts', () => service.getAdminProducts({})],
    ['updateProductStatus', (id) => service.updateProductStatus(id, false)],
    ['deleteProduct', (id) => service.deleteProduct(id)],
    ['triggerSyncVector', (id) => service.triggerSyncVector(id)],
    ['triggerBatchSyncVectors', (id) => service.triggerBatchSyncVectors([id])],
  ])('%s: 409 không trả kết quả giả lập, không đổi dữ liệu giả lập', async (_name, call) => {
    const before = await mockProducts();
    failWith(CONFLICT);
    await expect(call(before[0].product_id)).rejects.toBe(CONFLICT);
    expect(await mockProducts()).toEqual(before);
  });

  it('deleteCategory: 409 không xóa khỏi cây giả lập', async () => {
    const inUse = serverError(409, 'PROD_CATEGORY_HAS_PRODUCTS', 'Danh mục đang có sản phẩm');
    failWith(inUse);
    await expect(service.deleteCategory(LEAF_CATEGORY_ID)).rejects.toBe(inUse);
    failWith(NETWORK_ERROR);
    await expect(service.deleteCategory(LEAF_CATEGORY_ID)).resolves.toBeUndefined();
  });

  it.each([400, 401, 403, 404, 500])('deleteProduct: %i JSON cũng là lỗi của server', async (status) => {
    const [target] = await mockProducts();
    const error = serverError(status, 'ANY', 'Từ chối');
    failWith(error);
    await expect(service.deleteProduct(target.product_id)).rejects.toBe(error);
  });
});

describe('TC-PROD-35: chỉ dùng dữ liệu giả lập khi backend không chạy', () => {
  it.each(OFFLINE_ERRORS)('%s: thao tác được trên dữ liệu giả lập', async (_name, error) => {
    const [first, second] = await mockProducts();
    failWith(error);

    expect((await service.getAdminProducts({})).data.content.length).toBeGreaterThan(0);
    await service.updateProductStatus(first.product_id, !first.is_active);
    expect((await service.triggerSyncVector(first.product_id)).data.sync_status).toBe('SYNCED');
    await service.deleteProduct(second.product_id);
    await expect(service.deleteCategory(LEAF_CATEGORY_ID)).resolves.toBeUndefined();

    expect((await mockProduct(first.product_id)).is_active).toBe(!first.is_active);
    expect((await mockProduct(second.product_id)).deleted_at).toBeTruthy();
  });

  it('bản ghi không có trong dữ liệu giả lập thì báo không tìm thấy, không báo thành công', async () => {
    const [known] = await mockProducts();
    await expect(service.updateProductStatus(UNKNOWN_ID, false)).rejects.toThrow('Không tìm thấy sản phẩm');
    await expect(service.deleteProduct(UNKNOWN_ID)).rejects.toThrow('Không tìm thấy sản phẩm');
    await expect(service.triggerSyncVector(UNKNOWN_ID)).rejects.toThrow('Không tìm thấy sản phẩm');
    await expect(service.deleteCategory(UNKNOWN_ID)).rejects.toThrow('Không tìm thấy danh mục');

    const { data } = await service.triggerBatchSyncVectors([known.product_id, UNKNOWN_ID]);
    expect(data.accepted).toBe(1);
    expect(data.rejected).toEqual([{ product_id: UNKNOWN_ID, reason: 'PROD_NOT_FOUND' }]);
  });
});

describe('TC-PROD-36: dịch vụ AI lỗi trong khi backend vẫn chạy', () => {
  it.each([
    [502, 'PROD_AI_GATEWAY_ERROR'],
    [504, 'PROD_AI_GATEWAY_TIMEOUT'],
  ])('%i %s: ném lỗi, không báo đã đồng bộ', async (status, code) => {
    const target = (await mockProducts())[0];
    const error = serverError(status, code, 'Dịch vụ AI không phản hồi');
    failWith(error);
    await expect(service.triggerSyncVector(target.product_id)).rejects.toBe(error);
    expect((await mockProduct(target.product_id)).sync_status).toBe(target.sync_status);
  });
});

describe('TC-CAT-08: updateCategory xử lý đúng lỗi và mất kết nối', () => {
  it('mất kết nối với ID có / không có; 409 ném nguyên lỗi', async () => {
    vi.spyOn(api, 'put').mockRejectedValueOnce(NETWORK_ERROR);
    const updated = await service.updateCategory(LEAF_CATEGORY_ID, {
      category_name: 'CPU Mới',
      description: 'Mô tả mới',
    });
    expect(updated.success).toBe(true);
    expect(updated.data.category_name).toBe('CPU Mới');

    vi.spyOn(api, 'put').mockRejectedValueOnce(NETWORK_ERROR);
    await expect(
      service.updateCategory(UNKNOWN_ID, { category_name: 'X', description: '' })
    ).rejects.toThrow('Không tìm thấy danh mục');

    const conflict = serverError(409, 'PROD_CATEGORY_DUPLICATE', 'Tên danh mục đã tồn tại');
    vi.spyOn(api, 'put').mockRejectedValueOnce(conflict);
    await expect(
      service.updateCategory(LEAF_CATEGORY_ID, { category_name: 'CPU', description: '' })
    ).rejects.toBe(conflict);
  });
});

describe('TC-PROD-53: triggerReindexSearch gọi đúng API và không nuốt lỗi server', () => {
  it('trả về SearchReindexAcceptedDTO khi 202 và ném nguyên lỗi khi 500', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        success: true,
        status_code: 202,
        message: 'OK',
        data: { job_id: 'job-1', total_products: 97, elasticsearch_available: true },
      },
    });
    const res = await service.triggerReindexSearch();
    expect(post).toHaveBeenCalledWith('/api/v1/admin/products/reindex-search');
    expect(res.data.total_products).toBe(97);

    const err = serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi server khi đồng bộ');
    post.mockRejectedValueOnce(err);
    await expect(service.triggerReindexSearch()).rejects.toBe(err);
  });
});
