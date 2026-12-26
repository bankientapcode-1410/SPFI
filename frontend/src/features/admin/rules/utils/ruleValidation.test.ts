import { describe, expect, it } from 'vitest';
import { FALLBACK_RULE_METADATA } from '@/services/ruleAdminService';
import type { CreateCompatRuleRequest } from '../types/rule.types';
import { validateRule, type RuleField } from './ruleValidation';

const VALID: CreateCompatRuleRequest = {
  rule_name: 'Socket CPU',
  source_category: 'CPU',
  target_category: 'MOTHERBOARD',
  source_spec_key: 'socket_type',
  target_spec_key: 'supported_sockets',
  operator: 'IN',
  severity: 'ERROR',
  error_message_template: 'Socket {source_value} không khớp {target_value}',
  priority: 10,
};

const invalidFields = (overrides: Partial<CreateCompatRuleRequest>) =>
  Object.entries(validateRule({ ...VALID, ...overrides }, FALLBACK_RULE_METADATA))
    .filter(([, message]) => message)
    .map(([field]) => field);

describe('TC-UI-08: validateRule', () => {
  it.each<[string, Partial<CreateCompatRuleRequest>]>([
    ['luật mẫu', {}],
    ['khóa đếm', { source_category: 'RAM', source_spec_key: '_count', target_spec_key: 'ram_slots', operator: 'LTE' }],
    ['khóa tổng động', { source_category: 'RAM', source_spec_key: '_sum_capacity_gb', target_spec_key: 'max_ram_gb', operator: 'LTE' }],
    ['khóa tối đa động', { source_category: 'GPU', source_spec_key: '_max_length_mm', target_category: 'CASE', target_spec_key: 'max_gpu_length_mm', operator: 'LTE' }],
    ['nguồn _SYSTEM', { source_category: '_SYSTEM', source_spec_key: '_total_tdp_w', target_category: 'PSU', target_spec_key: 'rated_wattage_w', operator: 'LTE' }],
    ['khóa chưa có trong biểu mẫu', { source_spec_key: 'khoa_moi', target_spec_key: 'khoa_khac' }],
    ['ưu tiên 0', { priority: 0 }],
  ])('chấp nhận %s', (_name, overrides) => {
    expect(invalidFields(overrides)).toEqual([]);
  });

  it.each<[string, RuleField, Partial<CreateCompatRuleRequest>]>([
    ['tên trống', 'rule_name', { rule_name: '  ' }],
    ['ưu tiên trống', 'priority', { priority: undefined }],
    ['ưu tiên 1000', 'priority', { priority: 1000 }],
    ['ưu tiên lẻ', 'priority', { priority: 1.5 }],
    ['đích trùng nguồn', 'target_category', { target_category: 'CPU', target_spec_key: 'supported_ram_type' }],
    ['khóa nguồn trống', 'source_spec_key', { source_spec_key: '' }],
    ['khóa nguồn có dấu cách', 'source_spec_key', { source_spec_key: 'socket type' }],
    ['khóa tổng hợp lạ', 'source_spec_key', { source_spec_key: '_avg_tdp_w', target_spec_key: 'ram_slots', operator: 'LTE' }],
    ['tổng của thông số không có', 'source_spec_key', { source_spec_key: '_sum_abc', target_spec_key: 'ram_slots', operator: 'LTE' }],
    ['tổng của thông số chữ', 'source_spec_key', { source_spec_key: '_sum_socket_type', target_spec_key: 'ram_slots', operator: 'LTE' }],
    ['_SYSTEM với khóa khác', 'source_spec_key', { source_category: '_SYSTEM', source_spec_key: '_count', target_spec_key: 'ram_slots', operator: 'LTE' }],
    ['LTE với nguồn dạng chữ', 'source_spec_key', { target_spec_key: 'ram_slots', operator: 'LTE' }],
    ['khóa đích là khóa tổng hợp', 'target_spec_key', { target_spec_key: '_count' }],
    ['LTE với đích dạng danh sách', 'target_spec_key', { source_spec_key: 'tdp_w', operator: 'LTE' }],
    ['IN với đích kiểu số', 'operator', { target_spec_key: 'ram_slots' }],
    ['IN với khóa tổng hợp', 'operator', { source_spec_key: '_count' }],
    ['mẫu quá ngắn', 'error_message_template', { error_message_template: 'Ngắn' }],
    ['mẫu quá dài', 'error_message_template', { error_message_template: 'a'.repeat(501) }],
    ['biến lạ', 'error_message_template', { error_message_template: 'Không tương thích {abc}' }],
    ['thiếu ngoặc đóng', 'error_message_template', { error_message_template: 'Không tương thích {source_value' }],
    ['ngoặc lồng nhau', 'error_message_template', { error_message_template: 'Không khớp {{source_value}}' }],
  ])('%s: chỉ ô %s báo lỗi', (_name, field, overrides) => {
    expect(invalidFields(overrides)).toEqual([field]);
  });

  it('nhận tên biến không kèm ngoặc như API trả về', () => {
    const metadata = { ...FALLBACK_RULE_METADATA, allowed_placeholders: ['source_value', 'target_value'] };
    expect(validateRule(VALID, metadata).error_message_template).toBeUndefined();
  });
});
