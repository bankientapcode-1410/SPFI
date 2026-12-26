import type { FieldErrorMap } from '@/hooks/useFieldErrors';
import { isIntegerBetween } from '@/utils/numberInput';
import type { CreateCompatRuleRequest, RuleOperator, RuleSchemaMetadata } from '../types/rule.types';

export const RULE_FIELDS = [
  'rule_name',
  'priority',
  'source_category',
  'source_spec_key',
  'operator',
  'target_category',
  'target_spec_key',
  'error_message_template',
] as const;
export type RuleField = (typeof RULE_FIELDS)[number];

const SPEC_KEY_REGEX = /^[a-z_][a-z0-9_]{1,99}$/;
const DYNAMIC_AGGREGATE_REGEX = /^_(?:sum|max)_([a-z][a-z0-9_]*)$/;
const SPEC_KEY_FORMAT_ERROR =
  'Khóa gồm 2–100 ký tự: chữ thường không dấu, số và dấu _ (VD: socket_type)';

const isNumericType = (type: string) => type === 'NUMBER' || type === 'INTEGER';
const isListOperator = (operator: RuleOperator) => operator === 'IN' || operator === 'NOT_IN';
const normalizeKey = (key: string) => key.trim().toLowerCase();

/** Backend trả tên biến không ngoặc (`source_name`), dữ liệu demo offline trả có ngoặc. */
export const toPlaceholder = (name: string) => `{${name.replace(/[{}]/g, '')}}`;

const specType = (metadata: RuleSchemaMetadata, category: string, key: string) =>
  metadata.spec_keys_by_category[category]?.find((spec) => spec.key === key)?.type;

function validateSourceKey(
  rule: CreateCompatRuleRequest,
  metadata: RuleSchemaMetadata
): string | undefined {
  const { source_category: category, operator } = rule;
  const key = normalizeKey(rule.source_spec_key);
  if (!key) return 'Vui lòng chọn khóa thông số nguồn';
  if (category === '_SYSTEM') {
    return key === '_total_tdp_w' ? undefined : 'Nguồn _SYSTEM chỉ dùng được khóa _total_tdp_w';
  }
  if (!SPEC_KEY_REGEX.test(key)) return SPEC_KEY_FORMAT_ERROR;

  if (key.startsWith('_')) {
    const builtinKeys = metadata.builtin_aggregate_keys.map((aggregate) => aggregate.key);
    if (builtinKeys.includes(key)) return undefined;
    const aggregatedKey = DYNAMIC_AGGREGATE_REGEX.exec(key)?.[1];
    if (!aggregatedKey) {
      return `Khóa bắt đầu bằng _ chỉ nhận ${builtinKeys.join(', ')}, _sum_<thông số>, _max_<thông số>`;
    }
    const aggregatedType = specType(metadata, category, aggregatedKey);
    if (!aggregatedType) return `Danh mục ${category} không có thông số ${aggregatedKey}`;
    return isNumericType(aggregatedType) ? undefined : `${aggregatedKey} không phải kiểu số`;
  }

  const type = specType(metadata, category, key);
  const needsNumber = operator === 'LTE' || operator === 'GTE' || operator === 'RANGE';
  return needsNumber && type && !isNumericType(type)
    ? `Toán tử ${operator} cần khóa nguồn kiểu số`
    : undefined;
}

function validateTargetKey(
  rule: CreateCompatRuleRequest,
  metadata: RuleSchemaMetadata
): string | undefined {
  const { target_category: category, operator } = rule;
  const key = normalizeKey(rule.target_spec_key);
  if (!key) return 'Vui lòng chọn khóa thông số đích';
  if (!SPEC_KEY_REGEX.test(key)) return SPEC_KEY_FORMAT_ERROR;
  if (key.startsWith('_')) return 'Khóa đích không được bắt đầu bằng _';

  const type = specType(metadata, category, key);
  const needsNumber = operator === 'LTE' || operator === 'GTE';
  return needsNumber && type && !isNumericType(type)
    ? `Toán tử ${operator} cần khóa đích kiểu số`
    : undefined;
}

function validateOperator(
  rule: CreateCompatRuleRequest,
  metadata: RuleSchemaMetadata
): string | undefined {
  const { operator } = rule;
  if (!isListOperator(operator)) return undefined;
  if (normalizeKey(rule.source_spec_key).startsWith('_')) {
    return `${operator} không dùng được với khóa tổng hợp`;
  }
  const targetType = specType(metadata, rule.target_category, normalizeKey(rule.target_spec_key));
  return targetType && targetType !== 'ARRAY_STRING'
    ? `${operator} cần khóa đích kiểu danh sách`
    : undefined;
}

function validateTemplate(template: string, allowedPlaceholders: string[]): string | undefined {
  const { length } = template.trim();
  if (length < 10 || length > 500) return 'Mẫu thông báo phải có từ 10 đến 500 ký tự';

  // Bỏ các cặp ngoặc đúng; còn sót dấu nào nghĩa là lồng nhau hoặc thiếu cặp.
  if (/[{}]/.test(template.replace(/\{[^{}]*\}/g, ''))) {
    return 'Dấu { và } phải đi thành cặp, không lồng nhau';
  }
  const allowed = allowedPlaceholders.map(toPlaceholder);
  const unknown = (template.match(/\{[^{}]*\}/g) ?? [])
    .map((placeholder) => toPlaceholder(placeholder.slice(1, -1).trim()))
    .filter((placeholder) => !allowed.includes(placeholder));
  return unknown.length > 0
    ? `Biến không được hỗ trợ: ${[...new Set(unknown)].join(', ')}`
    : undefined;
}

// Khớp với CreateCompatRuleRequest.java và RuleValidator.java. Trùng luật chỉ server mới biết.
export function validateRule(
  rule: CreateCompatRuleRequest,
  metadata: RuleSchemaMetadata
): FieldErrorMap<RuleField> {
  const name = rule.rule_name.trim();
  return {
    rule_name:
      name.length < 1 || name.length > 255 ? 'Tên quy tắc phải có từ 1 đến 255 ký tự' : undefined,
    priority: isIntegerBetween(rule.priority, 0, 999)
      ? undefined
      : 'Độ ưu tiên phải là số nguyên từ 0 đến 999',
    source_category: rule.source_category ? undefined : 'Vui lòng chọn danh mục nguồn',
    source_spec_key: validateSourceKey(rule, metadata),
    operator: validateOperator(rule, metadata),
    target_category: !rule.target_category
      ? 'Vui lòng chọn danh mục đích'
      : rule.target_category === rule.source_category
        ? 'Danh mục đích phải khác danh mục nguồn'
        : undefined,
    target_spec_key: validateTargetKey(rule, metadata),
    error_message_template: validateTemplate(
      rule.error_message_template,
      metadata.allowed_placeholders
    ),
  };
}
