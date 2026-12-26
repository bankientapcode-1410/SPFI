import React, { useState } from 'react';
import { RuleOperator, RuleSchemaMetadata } from '../types/rule.types';
import { Sparkles } from 'lucide-react';
import { FieldError } from '@/components/FieldError';
import { INVALID_INPUT_CLASS, keepFocus, type useFieldErrors } from '@/hooks/useFieldErrors';
import type { RuleField } from '../utils/ruleValidation';

type FieldErrors = ReturnType<typeof useFieldErrors<RuleField>>;

interface Props {
  sourceCategory: string;
  targetCategory: string;
  sourceSpecKey: string;
  targetSpecKey: string;
  operator: RuleOperator;
  metadata: RuleSchemaMetadata;
  onChange: (updates: {
    source_category?: string;
    target_category?: string;
    source_spec_key?: string;
    target_spec_key?: string;
    operator?: RuleOperator;
  }) => void;
  errorOf: FieldErrors['errorOf'];
  fieldProps: FieldErrors['fieldProps'];
  touch: FieldErrors['touch'];
}

export const VisualExpressionBuilder: React.FC<Props> = ({
  sourceCategory,
  targetCategory,
  sourceSpecKey,
  targetSpecKey,
  operator,
  metadata,
  onChange,
  errorOf,
  fieldProps,
  touch,
}) => {
  const [customSourceMode, setCustomSourceMode] = useState(false);
  const [customTargetMode, setCustomTargetMode] = useState(false);

  const sourceSpecOptions = React.useMemo(() => {
    if (!sourceCategory) return [];
    if (sourceCategory === '_SYSTEM') {
      return [{ key: '_total_tdp_w', label: 'Tổng TDP toàn hệ thống (W)', type: 'NUMBER' }];
    }
    const categorySpecs = metadata.spec_keys_by_category[sourceCategory] || [];
    const aggregates = metadata.builtin_aggregate_keys.map((agg) => ({
      key: agg.key,
      label: agg.label,
      type: 'AGGREGATE',
    }));
    return [...categorySpecs, ...aggregates];
  }, [sourceCategory, metadata]);

  const targetSpecOptions = React.useMemo(() => {
    if (!targetCategory || targetCategory === '_SYSTEM') return [];
    return metadata.spec_keys_by_category[targetCategory] || [];
  }, [targetCategory, metadata]);

  const handleSourceCatChange = (newCat: string) => {
    touch('source_category', 'target_category');
    if (newCat === '_SYSTEM') {
      onChange({
        source_category: newCat,
        source_spec_key: '_total_tdp_w',
        target_category: targetCategory === '_SYSTEM' ? 'PSU' : targetCategory,
      });
    } else {
      const newSpecs = metadata.spec_keys_by_category[newCat] || [];
      const defaultKey = newSpecs.length > 0 ? newSpecs[0].key : '';
      onChange({
        source_category: newCat,
        source_spec_key: defaultKey,
      });
    }
  };

  const handleTargetCatChange = (newCat: string) => {
    touch('target_category');
    const newSpecs = metadata.spec_keys_by_category[newCat] || [];
    const defaultKey = newSpecs.length > 0 ? newSpecs[0].key : '';
    onChange({
      target_category: newCat,
      target_spec_key: defaultKey,
    });
  };

  return (
    <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4 space-y-4">
      <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
        <Sparkles className="w-4 h-4 text-smart-blue" />
        Biểu thức điều kiện
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-center">
        {/* Step 1: Source Category & Key */}
        <div className="md:col-span-2 space-y-2 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
          <label className="block text-xs font-semibold text-slate-600">
            1. Vế Nguồn (Source)
          </label>
          <select
            value={sourceCategory}
            onChange={(e) => handleSourceCatChange(e.target.value)}
            {...fieldProps('source_category')}
            className={`w-full text-xs font-semibold px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-smart-blue ${INVALID_INPUT_CLASS}`}
          >
            <option value="">-- Chọn Danh Mục Nguồn --</option>
            {metadata.categories.map((c) => (
              <option key={'src-' + c.category_code} value={c.category_code}>
                {c.category_code} ({c.category_name})
              </option>
            ))}
          </select>
          <FieldError field="source_category" message={errorOf('source_category')} />

          {customSourceMode ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="Nhập khóa thông số nguồn (vd: socket_type)..."
                value={sourceSpecKey}
                onChange={(e) => onChange({ source_spec_key: e.target.value })}
                {...fieldProps('source_spec_key')}
                className={`w-full text-xs font-mono px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-smart-blue ${INVALID_INPUT_CLASS}`}
              />
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => setCustomSourceMode(false)}
                className="px-2 py-1.5 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg whitespace-nowrap font-medium transition-colors"
                title="Quay lại danh sách gợi ý theo danh mục"
              >
                Gợi ý
              </button>
            </div>
          ) : (
            <select
              value={sourceSpecKey}
              onChange={(e) => {
                if (e.target.value === '__CUSTOM__') {
                  setCustomSourceMode(true);
                } else {
                  onChange({ source_spec_key: e.target.value });
                  touch('source_spec_key', 'operator');
                }
              }}
              {...fieldProps('source_spec_key')}
              className={`w-full text-xs font-mono px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-smart-blue ${INVALID_INPUT_CLASS}`}
            >
              <option value="">-- Chọn Khóa Thông Số Nguồn --</option>
              {sourceSpecOptions.map((opt) => (
                <option key={'src-opt-' + opt.key} value={opt.key}>
                  {opt.key} — {opt.label}
                </option>
              ))}
              {sourceSpecKey && !sourceSpecOptions.some((o) => o.key === sourceSpecKey) && (
                <option value={sourceSpecKey}>{sourceSpecKey} (Khóa hiện tại)</option>
              )}
              <option value="__CUSTOM__">✏️ Tự nhập khóa khác (Custom)...</option>
            </select>
          )}
          <FieldError field="source_spec_key" message={errorOf('source_spec_key')} />
        </div>

        {/* Step 2: Operator */}
        <div className="space-y-2 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs text-center">
          <label className="block text-xs font-semibold text-slate-600">
            2. Toán Tử
          </label>
          <select
            value={operator}
            onChange={(e) => {
              onChange({ operator: e.target.value as RuleOperator });
              touch('operator', 'source_spec_key', 'target_spec_key');
            }}
            {...fieldProps('operator')}
            className={`w-full text-xs font-bold text-center px-2 py-2 bg-amber-50 border border-amber-300 rounded-lg text-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${INVALID_INPUT_CLASS}`}
          >
            {metadata.operators.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
          <div className="text-[10px] text-slate-400 font-medium">
            {operator === 'IN' && 'Thuộc tập hợp'}
            {operator === 'NOT_IN' && 'Không thuộc tập hợp'}
            {operator === 'EQUALS' && 'Bằng nhau (=)'}
            {operator === 'LTE' && 'Nhỏ hơn hoặc bằng (<=)'}
            {operator === 'GTE' && 'Lớn hơn hoặc bằng (>=)'}
            {operator === 'RANGE' && 'Trong khoảng [min, max]'}
          </div>
          <FieldError field="operator" message={errorOf('operator')} />
        </div>

        {/* Step 3: Target Category & Key */}
        <div className="md:col-span-2 space-y-2 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
          <label className="block text-xs font-semibold text-slate-600">
            3. Vế Đích (Target)
          </label>
          <select
            value={targetCategory}
            onChange={(e) => handleTargetCatChange(e.target.value)}
            {...fieldProps('target_category')}
            className={`w-full text-xs font-semibold px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-smart-blue ${INVALID_INPUT_CLASS}`}
          >
            <option value="">-- Chọn Danh Mục Đích --</option>
            {metadata.categories
              .filter((c) => c.category_code !== '_SYSTEM')
              .map((c) => (
                <option key={'tgt-' + c.category_code} value={c.category_code}>
                  {c.category_code} ({c.category_name})
                </option>
              ))}
          </select>
          <FieldError field="target_category" message={errorOf('target_category')} />

          {customTargetMode ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="Nhập khóa thông số đích (vd: supported_sockets)..."
                value={targetSpecKey}
                onChange={(e) => onChange({ target_spec_key: e.target.value })}
                {...fieldProps('target_spec_key')}
                className={`w-full text-xs font-mono px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-smart-blue ${INVALID_INPUT_CLASS}`}
              />
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => setCustomTargetMode(false)}
                className="px-2 py-1.5 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg whitespace-nowrap font-medium transition-colors"
                title="Quay lại danh sách gợi ý theo danh mục"
              >
                Gợi ý
              </button>
            </div>
          ) : (
            <select
              value={targetSpecKey}
              onChange={(e) => {
                if (e.target.value === '__CUSTOM__') {
                  setCustomTargetMode(true);
                } else {
                  onChange({ target_spec_key: e.target.value });
                  touch('target_spec_key', 'operator');
                }
              }}
              {...fieldProps('target_spec_key')}
              className={`w-full text-xs font-mono px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-smart-blue ${INVALID_INPUT_CLASS}`}
            >
              <option value="">-- Chọn Khóa Thông Số Đích --</option>
              {targetSpecOptions.map((opt) => (
                <option key={'tgt-opt-' + opt.key} value={opt.key}>
                  {opt.key} — {opt.label}
                </option>
              ))}
              {targetSpecKey && !targetSpecOptions.some((o) => o.key === targetSpecKey) && (
                <option value={targetSpecKey}>{targetSpecKey} (Khóa hiện tại)</option>
              )}
              <option value="__CUSTOM__">✏️ Tự nhập khóa khác (Custom)...</option>
            </select>
          )}
          <FieldError field="target_spec_key" message={errorOf('target_spec_key')} />
        </div>
      </div>

      {/* Live expression summary bar */}
      <div className="flex items-center gap-2 px-3.5 py-2.5 bg-blue-50/70 border border-blue-200/70 rounded-xl text-xs text-blue-900 font-mono">
        <span className="text-[11px] text-blue-600 font-sans font-semibold mr-1">Biểu thức đối chiếu:</span>
        <span className="font-bold text-smart-navy">{sourceCategory || '?'}.{sourceSpecKey || '?'}</span>
        <span className="px-2 py-0.5 bg-amber-200 text-amber-900 font-black rounded">{operator}</span>
        <span className="font-bold text-emerald-800">{targetCategory || '?'}.{targetSpecKey || '?'}</span>
      </div>
    </div>
  );
};

export default VisualExpressionBuilder;
