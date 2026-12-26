import React, { useState, useEffect, useRef } from 'react';
import { CompatRule, CreateCompatRuleRequest, RuleSchemaMetadata, RuleSeverity } from '../types/rule.types';
import { VisualExpressionBuilder } from './VisualExpressionBuilder';
import { MessageTemplateEditor } from './MessageTemplateEditor';
import { DryRunSandboxPanel } from './DryRunSandboxPanel';
import { X, Save, AlertCircle } from 'lucide-react';
import { FieldError } from '@/components/FieldError';
import { INVALID_INPUT_CLASS, keepFocus, useFieldErrors } from '@/hooks/useFieldErrors';
import { parseNumberInput } from '@/utils/numberInput';
import { RULE_FIELDS, validateRule, type RuleField } from '../utils/ruleValidation';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateCompatRuleRequest) => Promise<void>;
  initialData?: CompatRule | null;
  metadata: RuleSchemaMetadata;
}

export const RuleFormModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  metadata,
}) => {
  const isEdit = Boolean(initialData);

  const [formData, setFormData] = useState<CreateCompatRuleRequest>({
    rule_name: initialData?.rule_name || '',
    source_category: initialData?.source_category || 'CPU',
    target_category: initialData?.target_category || 'MOTHERBOARD',
    source_spec_key: initialData?.source_spec_key || 'socket_type',
    target_spec_key: initialData?.target_spec_key || 'supported_sockets',
    operator: initialData?.operator || 'IN',
    severity: initialData?.severity || 'ERROR',
    error_message_template:
      initialData?.error_message_template ||
      'CPU socket {source_value} không tương thích với Mainboard (hỗ trợ: {target_value}). Vui lòng chọn Mainboard có socket phù hợp.',
    is_active: initialData?.is_active ?? true,
    priority: initialData?.priority ?? 10,
  });

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const { errorOf, fieldProps, touch, revealAll, showServerErrors, clearServerError, reset } =
    useFieldErrors<RuleField>(validateRule(formData, metadata));

  const updateRule = (updates: Partial<CreateCompatRuleRequest>) => {
    setFormData((prev) => ({ ...prev, ...updates }));
    (Object.keys(updates) as RuleField[]).forEach(clearServerError);
  };

  // Synchronize form state strictly with the rule being operated on
  useEffect(() => {
    if (initialData) {
      setFormData({
        rule_name: initialData.rule_name || '',
        source_category: initialData.source_category || 'CPU',
        target_category: initialData.target_category || 'MOTHERBOARD',
        source_spec_key: initialData.source_spec_key || '',
        target_spec_key: initialData.target_spec_key || '',
        operator: initialData.operator || 'EQUALS',
        severity: initialData.severity || 'ERROR',
        error_message_template: initialData.error_message_template || '',
        is_active: initialData.is_active ?? true,
        priority: initialData.priority ?? 10,
      });
    } else {
      setFormData({
        rule_name: '',
        source_category: 'CPU',
        target_category: 'MOTHERBOARD',
        source_spec_key: 'socket_type',
        target_spec_key: 'supported_sockets',
        operator: 'IN',
        severity: 'ERROR',
        error_message_template:
          'CPU socket {source_value} không tương thích với Mainboard (hỗ trợ: {target_value}). Vui lòng chọn Mainboard có socket phù hợp.',
        is_active: true,
        priority: 10,
      });
    }
    setErrorMessage(null);
    reset();
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (revealAll(formRef.current, RULE_FIELDS)) return;

    setSubmitting(true);
    try {
      await onSubmit(formData);
      onClose();
    } catch (err: any) {
      if (showServerErrors(err, formRef.current, RULE_FIELDS)) return;
      setErrorMessage(
        err?.response?.data?.message || err?.message || 'Đã xảy ra lỗi khi lưu quy tắc tương thích.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-8 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div>
            <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
              {isEdit ? (
                <>
                  <span>Chỉnh Sửa Quy Tắc:</span>
                  <span className="text-smart-blue font-extrabold max-w-sm truncate" title={initialData?.rule_name}>
                    {initialData?.rule_name}
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-semibold">
                    {initialData?.rule_id?.substring(0, 8)}...
                  </span>
                </>
              ) : (
                'Tạo Mới Quy Tắc Tương Thích'
              )}
            </h2>
          </div>
          <button
            onMouseDown={keepFocus}
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMessage && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Row 1: Name, Severity, Priority, Status */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div className="md:col-span-2 space-y-1">
              <label className="font-semibold text-slate-700">Tên quy tắc tương thích *</label>
              <input
                type="text"
                required
                value={formData.rule_name}
                onChange={(e) => updateRule({ rule_name: e.target.value })}
                {...fieldProps('rule_name')}
                placeholder="VD: CPU-Motherboard Socket Match"
                className={`w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-smart-blue ${INVALID_INPUT_CLASS}`}
              />
              <FieldError field="rule_name" message={errorOf('rule_name')} />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Mức độ nghiêm trọng *</label>
              <select
                value={formData.severity}
                onChange={(e) => setFormData({ ...formData, severity: e.target.value as RuleSeverity })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-1 focus:ring-smart-blue"
              >
                <option value="ERROR">ERROR (Chặn build PC)</option>
                <option value="WARNING">WARNING (Cảnh báo)</option>
                <option value="INFO">INFO (Thông tin)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Độ ưu tiên *</label>
              <input
                type="number"
                min="0"
                max="999"
                value={formData.priority ?? ''}
                onChange={(e) => updateRule({ priority: parseNumberInput(e.target.value) })}
                {...fieldProps('priority')}
                className={`w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-smart-blue ${INVALID_INPUT_CLASS}`}
              />
              <FieldError field="priority" message={errorOf('priority')} />
            </div>
          </div>

          {/* Row 2: Visual Expression Builder - Synchronized strictly with the active rule */}
          <VisualExpressionBuilder
            sourceCategory={formData.source_category}
            targetCategory={formData.target_category}
            sourceSpecKey={formData.source_spec_key}
            targetSpecKey={formData.target_spec_key}
            operator={formData.operator}
            metadata={metadata}
            onChange={updateRule}
            errorOf={errorOf}
            fieldProps={fieldProps}
            touch={touch}
          />

          {/* Row 3: Message Template Editor */}
          <MessageTemplateEditor
            template={formData.error_message_template}
            onChange={(tmpl) => updateRule({ error_message_template: tmpl })}
            error={errorOf('error_message_template')}
            fieldProps={fieldProps('error_message_template')}
            allowedPlaceholders={metadata.allowed_placeholders}
          />

          {/* Row 4: Dry-Run Sandbox */}
          <DryRunSandboxPanel ruleDefinition={formData} />

          {/* Active status checkbox */}
          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="is_active_checkbox"
              checked={formData.is_active}
              onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
              className="w-4 h-4 text-smart-blue rounded border-slate-300 focus:ring-smart-blue"
            />
            <label htmlFor="is_active_checkbox" className="text-xs font-semibold text-slate-700 cursor-pointer">
              Kích hoạt quy tắc ngay sau khi lưu
            </label>
          </div>
        </form>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-slate-50 border-t border-slate-100">
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition-all"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            disabled={submitting}
            onMouseDown={keepFocus}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-smart-blue hover:bg-blue-600 active:bg-blue-700 rounded-xl shadow-sm transition-all disabled:opacity-50"
          >
            {submitting ? (
              <>
                <div className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
                Đang lưu quy tắc...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                {isEdit ? 'Lưu Thay Đổi' : 'Tạo Quy Tắc Tương Thích'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default RuleFormModal;
