import React from 'react';
import { DeliveryAddressFields } from '@/components/DeliveryAddressFields';
import { FieldError } from '@/components/FieldError';
import { INVALID_INPUT_CLASS, type useFieldErrors } from '@/hooks/useFieldErrors';
import type { CheckoutFormState } from '../types/checkout.types';
import type { ShippingField } from '../utils/checkoutValidation';

type FieldErrors = ReturnType<typeof useFieldErrors<ShippingField>>;

export interface ShippingInfoFormProps {
  values: CheckoutFormState;
  errorOf: FieldErrors['errorOf'];
  fieldProps: FieldErrors['fieldProps'];
  onChange: <K extends keyof CheckoutFormState>(
    field: K,
    value: CheckoutFormState[K]
  ) => void;
  onFieldBlur: (field: ShippingField) => void;
}

export const ShippingInfoForm: React.FC<ShippingInfoFormProps> = ({
  values,
  errorOf,
  fieldProps,
  onChange,
  onFieldBlur,
}) => {
  const renderFieldError = (field: ShippingField) => (
    <FieldError field={field} message={errorOf(field)} />
  );

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-lg bg-smart-navy text-white text-xs font-black flex items-center justify-center">
            1
          </span>
          <h2 className="text-base sm:text-lg font-black text-smart-navy">
            Thông tin người nhận hàng
          </h2>
        </div>
        <span className="text-[11px] font-semibold text-smart-red">
          * Tất cả bắt buộc điền
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label
            htmlFor="checkout-recipient-name"
            className="block text-xs font-bold text-slate-700"
          >
            Họ và tên người nhận *
          </label>
          <input
            id="checkout-recipient-name"
            type="text"
            value={values.recipient_name}
            onChange={(e) => onChange('recipient_name', e.target.value)}
            {...fieldProps('recipient_name')}
            placeholder="Nguyễn Thành Long"
            className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/20 ${INVALID_INPUT_CLASS}`}
          />
          {renderFieldError('recipient_name')}
        </div>

        <div className="space-y-1">
          <label
            htmlFor="checkout-phone"
            className="block text-xs font-bold text-slate-700"
          >
            Số điện thoại liên lạc *
          </label>
          <input
            id="checkout-phone"
            type="tel"
            value={values.phone}
            onChange={(e) => onChange('phone', e.target.value)}
            {...fieldProps('phone')}
            placeholder="0988 123 456"
            className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/20 ${INVALID_INPUT_CLASS}`}
          />
          {renderFieldError('phone')}
        </div>
      </div>

      <div className="space-y-1">
        <label
          htmlFor="checkout-email"
          className="block text-xs font-bold text-slate-700"
        >
          Email nhận hóa đơn & xác nhận đơn hàng *
        </label>
        <input
          id="checkout-email"
          type="email"
          value={values.recipient_email}
          onChange={(e) => onChange('recipient_email', e.target.value)}
          {...fieldProps('recipient_email')}
          placeholder="khachhang@smartpc.vn"
          className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/20 ${INVALID_INPUT_CLASS}`}
        />
        {renderFieldError('recipient_email')}
      </div>

      <DeliveryAddressFields
        idPrefix="checkout"
        required
        values={{
          province: values.province,
          district: values.district,
          street_address: values.street_address,
        }}
        errors={{
          province: errorOf('province'),
          district: errorOf('district'),
          street_address: errorOf('street_address'),
        }}
        onFieldChange={(field, value) => onChange(field, value)}
        onFieldBlur={onFieldBlur}
      />

      <div className="space-y-1">
        <label
          htmlFor="checkout-note"
          className="block text-xs font-bold text-slate-700"
        >
          Ghi chú giao hàng chuyên dụng
        </label>
        <textarea
          id="checkout-note"
          rows={2}
          value={values.note}
          onChange={(e) => onChange('note', e.target.value)}
          {...fieldProps('note')}
          placeholder="Ví dụ: Gọi trước khi giao, hỗ trợ test POST bật nguồn và bọc chống sốc..."
          className={`w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-smart-blue ${INVALID_INPUT_CLASS}`}
        />
        {renderFieldError('note')}
      </div>
    </section>
  );
};
