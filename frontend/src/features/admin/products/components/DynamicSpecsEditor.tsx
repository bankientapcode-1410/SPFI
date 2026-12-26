import React from 'react';
import { SpecMetadataDTO, FieldDefinitionDTO } from '../../../product-catalog/types/product.types';
import { AlertCircle, Plus, X } from 'lucide-react';
import { FieldError } from '@/components/FieldError';
import {
  INVALID_INPUT_CLASS,
  fieldErrorId,
  keepFocus,
  useFieldErrors,
} from '@/hooks/useFieldErrors';
import { parseNumberInput } from '@/utils/numberInput';
import { specFieldName, validateCustomSpecKey } from '../utils/productValidation';

type FieldErrors = ReturnType<typeof useFieldErrors<string>>;

interface DynamicSpecsEditorProps {
  specMetadata?: SpecMetadataDTO | null;
  values: Record<string, any>;
  onChange: (specs: Record<string, any>) => void;
  errorOf: FieldErrors['errorOf'];
  fieldProps: FieldErrors['fieldProps'];
  onFieldTouched: (field: string) => void;
  onFieldEdited: (field: string) => void;
}

const splitList = (text: string) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

interface StringListInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string[];
  onChange: (items: string[]) => void;
}

/** Giữ nguyên chữ đang gõ: tách rồi ghép lại sau mỗi phím sẽ nuốt mất dấu phẩy vừa gõ. */
const StringListInput: React.FC<StringListInputProps> = ({ value, onChange, ...inputProps }) => {
  const [text, setText] = React.useState(value.join(', '));
  const joined = value.join(', ');

  React.useEffect(() => {
    setText((prev) => (splitList(prev).join(', ') === joined ? prev : joined));
  }, [joined]);

  return (
    <input
      type="text"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(splitList(e.target.value));
      }}
      {...inputProps}
    />
  );
};

const INPUT_CLASS = `w-full text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/20 ${INVALID_INPUT_CLASS}`;

export const DynamicSpecsEditor: React.FC<DynamicSpecsEditorProps> = ({
  specMetadata,
  values,
  onChange,
  errorOf,
  fieldProps,
  onFieldTouched,
  onFieldEdited,
}) => {
  const handleFieldChange = (key: string, value: any) => {
    onChange({
      ...values,
      [key]: value,
    });
    onFieldEdited(specFieldName(key));
  };

  const handleFieldChoice = (key: string, value: any) => {
    handleFieldChange(key, value);
    onFieldTouched(specFieldName(key));
  };

  const handleArrayStringToggle = (key: string, item: string) => {
    const current = Array.isArray(values[key]) ? [...values[key]] : [];
    const index = current.indexOf(item);
    if (index >= 0) {
      current.splice(index, 1);
    } else {
      current.push(item);
    }
    handleFieldChoice(key, current);
  };

  const [customKey, setCustomKey] = React.useState('');
  const [customVal, setCustomVal] = React.useState('');

  const registeredKeys = new Set(specMetadata?.fields.map((f) => f.key));
  const customSpec = useFieldErrors({
    customSpecKey: validateCustomSpecKey(customKey, customVal, [
      ...registeredKeys,
      ...Object.keys(values),
    ]),
  });
  const customRowRef = React.useRef<HTMLDivElement>(null);

  const handleAddCustomSpec = () => {
    if (customSpec.revealAll(customRowRef.current, ['customSpecKey']) || !customKey.trim()) return;
    handleFieldChange(customKey.trim(), customVal);
    setCustomKey('');
    setCustomVal('');
    customSpec.reset();
  };

  const handleRemoveCustomSpec = (key: string) => {
    const copy = { ...values };
    delete copy[key];
    onChange(copy);
  };

  if (!specMetadata || !specMetadata.has_schema) {
    return (
      <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2 font-bold">
        <AlertCircle className="w-4 h-4 text-amber-600" />
        <span>Danh mục này chưa có biểu mẫu thông số kỹ thuật.</span>
      </div>
    );
  }

  const customEntries = Object.entries(values).filter(([k]) => !registeredKeys.has(k));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {specMetadata.fields.map((field: FieldDefinitionDTO) => {
          const val = values[field.key];
          const fieldName = specFieldName(field.key);
          const fieldError = errorOf(fieldName);
          const groupProps = {
            role: 'group',
            'aria-label': field.label,
            'aria-describedby': fieldError ? fieldErrorId(fieldName) : undefined,
            onBlur: (e: React.FocusEvent<HTMLDivElement>) => {
              if (!e.currentTarget.contains(e.relatedTarget)) onFieldTouched(fieldName);
            },
          };

          return (
            <div key={field.key} className="space-y-1.5">
              <label className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="flex items-center gap-1">
                  {field.label}
                  {field.required && <span className="text-smart-red">*</span>}
                </span>
                {field.unit && (
                  <span className="text-[11px] text-slate-400 font-normal">Đơn vị: {field.unit}</span>
                )}
              </label>

              {/* RENDER FIELD INPUT BY TYPE */}
              {field.type === 'BOOLEAN' ? (
                <div className="flex items-center gap-2 pt-1" {...groupProps}>
                  {[true, false].map((option) => (
                    <button
                      key={String(option)}
                      type="button"
                      name={fieldName}
                      aria-pressed={val === option}
                      onMouseDown={keepFocus}
                      onClick={() => handleFieldChoice(field.key, option)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                        val === option
                          ? 'bg-smart-blue text-white border-smart-blue shadow-sm'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {option ? 'Có' : 'Không'}
                    </button>
                  ))}
                </div>
              ) : field.type === 'ARRAY_STRING' ? (
                <div className="space-y-2">
                  {field.allowedValues && field.allowedValues.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5" {...groupProps}>
                      {field.allowedValues.map((opt) => {
                        const isSelected = Array.isArray(val) && val.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            name={fieldName}
                            aria-pressed={isSelected}
                            onMouseDown={keepFocus}
                            onClick={() => handleArrayStringToggle(field.key, opt)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
                              isSelected
                                ? 'bg-smart-blue text-white border-smart-blue shadow-sm'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <StringListInput
                      placeholder="Ngăn cách bằng dấu phẩy (VD: ATX, Micro-ATX)"
                      value={Array.isArray(val) ? val : splitList(String(val ?? ''))}
                      onChange={(items) => handleFieldChange(field.key, items)}
                      {...fieldProps(fieldName)}
                      className={INPUT_CLASS}
                    />
                  )}
                </div>
              ) : field.allowedValues && field.allowedValues.length > 0 ? (
                <select
                  value={
                    val !== undefined && val !== null
                      ? field.key === 'layout'
                        ? String(val).replace(/^compact\s+/i, '')
                        : String(val)
                      : ''
                  }
                  onChange={(e) => handleFieldChoice(field.key, e.target.value)}
                  {...fieldProps(fieldName)}
                  className={`${INPUT_CLASS} bg-white`}
                >
                  <option value="">-- Chọn {field.label} --</option>
                  {field.allowedValues.map((opt) => {
                    let optLabel = opt;
                    if (field.key === 'led_type') {
                      if (opt === 'RGB') optLabel = 'LED RGB (16.8 triệu màu)';
                      else if (opt === 'Monochrome') optLabel = 'LED Đơn sắc (White/Single-color)';
                      else if (opt === 'Rainbow') optLabel = 'LED Rainbow (Đa sắc cố định)';
                      else if (opt === 'None') optLabel = 'Không LED (No Backlight)';
                    }
                    return (
                      <option key={opt} value={opt}>
                        {optLabel}
                      </option>
                    );
                  })}
                </select>
              ) : (
                <input
                  type={field.type === 'NUMBER' || field.type === 'INTEGER' ? 'number' : 'text'}
                  step={field.type === 'NUMBER' ? '0.1' : '1'}
                  min={field.minValue !== null && field.minValue !== undefined ? field.minValue : undefined}
                  value={val !== undefined && val !== null ? val : ''}
                  placeholder={`Nhập ${field.label}...`}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const isNumeric = field.type === 'NUMBER' || field.type === 'INTEGER';
                    handleFieldChange(field.key, isNumeric ? parseNumberInput(raw) : raw);
                  }}
                  {...fieldProps(fieldName)}
                  className={INPUT_CLASS}
                />
              )}

              <FieldError field={fieldName} message={fieldError} />
            </div>
          );
        })}
      </div>

      {/* Additional Custom Specs */}
      <div className="pt-4 border-t border-slate-200 space-y-3">
        <span className="block text-xs font-bold text-slate-700">Thông số bổ sung</span>

        {customEntries.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {customEntries.map(([k, v]) => (
              <span
                key={k}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-100 text-slate-700 text-xs border border-slate-200"
              >
                <span className="font-bold">{k}:</span>
                <span>{Array.isArray(v) ? v.join(', ') : String(v)}</span>
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => handleRemoveCustomSpec(k)}
                  className="hover:text-smart-red text-slate-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div ref={customRowRef} className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Tên thông số (VD: warranty_months)"
            value={customKey}
            onChange={(e) => setCustomKey(e.target.value)}
            {...customSpec.fieldProps('customSpecKey')}
            className={`text-xs px-3 py-1.5 border border-slate-200 rounded-xl flex-1 focus:outline-none focus:border-smart-blue ${INVALID_INPUT_CLASS}`}
          />
          <input
            type="text"
            placeholder="Giá trị (VD: 36)"
            value={customVal}
            onChange={(e) => setCustomVal(e.target.value)}
            className="text-xs px-3 py-1.5 border border-slate-200 rounded-xl flex-1 focus:outline-none focus:border-smart-blue"
          />
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={handleAddCustomSpec}
            className="px-3 py-1.5 bg-slate-800 text-white rounded-xl text-xs font-semibold hover:bg-slate-700 transition flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm</span>
          </button>
        </div>
        <FieldError field="customSpecKey" message={customSpec.errorOf('customSpecKey')} />
      </div>
    </div>
  );
};
