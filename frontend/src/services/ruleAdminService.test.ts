import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETWORK_ERROR, OFFLINE_ERRORS, serverError } from '@/test/apiErrors';
import type { DryRunRuleRequest } from '@/features/admin/rules/types/rule.types';

let api: (typeof import('./apiClient'))['default'];
let service: (typeof import('./ruleAdminService'))['ruleAdminService'];
let testItems: { product_id: string; quantity: number }[];

// Trùng ID với luật seed trong CSDL, nên luôn có mặt trong dữ liệu giả lập.
const SEED_RULE_ID = 'r0000001-0000-0000-0000-000000000001';
const UNKNOWN_ID = 'khong-co-trong-du-lieu-gia-lap';

const failWith = (error: unknown) =>
  (['get', 'post', 'patch', 'delete'] as const).forEach((method) =>
    vi.spyOn(api, method).mockRejectedValue(error)
  );

async function mockRules() {
  failWith(NETWORK_ERROR);
  return structuredClone((await service.getRules({ size: 1000 })).data.content);
}

const dryRunRequest = (test_items: DryRunRuleRequest['test_items']): DryRunRuleRequest => ({
  rule_definition: {
    rule_name: 'Socket',
    source_category: 'CPU',
    target_category: 'MOTHERBOARD',
    source_spec_key: 'socket_type',
    target_spec_key: 'supported_sockets',
    operator: 'IN',
    severity: 'ERROR',
    error_message_template: 'Socket {source_value} không khớp {target_value}',
  },
  test_items,
});

beforeEach(async () => {
  // Dữ liệu giả lập nằm trong biến của module, nạp lại để các test không ảnh hưởng nhau.
  vi.resetModules();
  api = (await import('./apiClient')).default;
  service = (await import('./ruleAdminService')).ruleAdminService;
  const { MOCK_PRODUCTS } = await import('./mockData');
  testItems = ['CPU', 'MOTHERBOARD'].map((code) => ({
    product_id: MOCK_PRODUCTS.find((p) => p.category.category_code === code)!.product_id,
    quantity: 1,
  }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('TC-RE-24: server trả lỗi thì ném nguyên lỗi', () => {
  const CONFLICT = serverError(409, 'RULE_DUPLICATE_DEFINITION', 'Quy tắc đã tồn tại');

  it.each<[string, () => Promise<unknown>]>([
    ['getRules', () => service.getRules({})],
    ['getMetadataSchema', () => service.getMetadataSchema()],
    ['getRuleById', () => service.getRuleById(SEED_RULE_ID)],
    ['updateRuleStatus', () => service.updateRuleStatus(SEED_RULE_ID, false)],
    ['deleteRule', () => service.deleteRule(SEED_RULE_ID)],
    ['dryRun', () => service.dryRun(dryRunRequest(testItems))],
  ])('%s: 409 không trả kết quả giả lập, không đổi dữ liệu giả lập', async (_name, call) => {
    const before = await mockRules();
    failWith(CONFLICT);
    await expect(call()).rejects.toBe(CONFLICT);
    expect(await mockRules()).toEqual(before);
  });
});

describe('TC-RE-25: chỉ dùng dữ liệu giả lập khi backend không chạy', () => {
  it.each(OFFLINE_ERRORS)('%s: thao tác được trên dữ liệu giả lập', async (_name, error) => {
    failWith(error);
    expect((await service.getMetadataSchema()).data.categories.length).toBeGreaterThan(0);
    expect((await service.getRuleById(SEED_RULE_ID)).data.rule_id).toBe(SEED_RULE_ID);
    expect((await service.updateRuleStatus(SEED_RULE_ID, false)).data.is_active).toBe(false);
    expect((await service.dryRun(dryRunRequest(testItems))).data.extracted_source_value).toBeTruthy();

    await service.deleteRule(SEED_RULE_ID);
    const ids = (await service.getRules({})).data.content.map((rule) => rule.rule_id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain(SEED_RULE_ID);
  });

  it('bản ghi không có trong dữ liệu giả lập thì báo không tìm thấy, không báo thành công', async () => {
    failWith(NETWORK_ERROR);
    await expect(service.getRuleById(UNKNOWN_ID)).rejects.toThrow('Không tìm thấy quy tắc');
    await expect(service.updateRuleStatus(UNKNOWN_ID, false)).rejects.toThrow('Không tìm thấy quy tắc');
    await expect(service.deleteRule(UNKNOWN_ID)).rejects.toThrow('Không tìm thấy quy tắc');
    await expect(
      service.dryRun(dryRunRequest([{ product_id: UNKNOWN_ID, quantity: 1 }]))
    ).rejects.toThrow('Không tìm thấy linh kiện mẫu');
  });
});
