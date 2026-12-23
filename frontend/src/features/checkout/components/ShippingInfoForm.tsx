import React from 'react';
import type { CheckoutFormState } from '../types/checkout.types';

export interface ShippingInfoFormProps {
  values: CheckoutFormState;
  fieldErrors: Record<string, string>;
  onChange: <K extends keyof CheckoutFormState>(
    field: K,
    value: CheckoutFormState[K]
  ) => void;
}

const PROVINCE_DISTRICTS: Record<string, string[]> = {
  'Hà Nội': [
    'Cầu Giấy',
    'Đống Đa',
    'Hai Bà Trưng',
    'Hoàn Kiếm',
    'Thanh Xuân',
    'Nam Từ Liêm',
    'Long Biên',
  ],
  'TP. Hồ Chí Minh': [
    'Quận 1',
    'Quận 3',
    'Quận 7',
    'Quận 10',
    'Bình Thạnh',
    'Thủ Đức',
    'Tân Bình',
  ],
  'Đà Nẵng': ['Hải Châu', 'Thanh Khê', 'Sơn Trà', 'Ngũ Hành Sơn', 'Cẩm Lệ'],
  'Hải Phòng': ['Hồng Bàng', 'Ngô Quyền', 'Lê Chân', 'Hải An'],
  'Cần Thơ': ['Ninh Kiều', 'Cái Răng', 'Bình Thủy'],
};

export const ShippingInfoForm: React.FC<ShippingInfoFormProps> = ({
  values,
  fieldErrors,
  onChange,
}) => {
  const provinces = Object.keys(PROVINCE_DISTRICTS);
  const districts = PROVINCE_DISTRICTS[values.province] || [];

  const handleProvinceChange = (nextProvince: string) => {
    onChange('province', nextProvince);
    const nextDistricts = PROVINCE_DISTRICTS[nextProvince] || [];
    if (!nextDistricts.includes(values.district)) {
      onChange('district', nextDistricts[0] || '');
    }
  };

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
            placeholder="Nguyễn Thành Long"
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-smart-blue/20 ${
              fieldErrors.recipient_name
                ? 'border-smart-red bg-red-50/40'
                : 'border-slate-200 focus:border-smart-blue'
            }`}
          />
          {fieldErrors.recipient_name && (
            <p className="text-xs font-semibold text-smart-red">
              {fieldErrors.recipient_name}
            </p>
          )}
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
            placeholder="0988 123 456"
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-smart-blue/20 ${
              fieldErrors.phone
                ? 'border-smart-red bg-red-50/40'
                : 'border-slate-200 focus:border-smart-blue'
            }`}
          />
          {fieldErrors.phone && (
            <p className="text-xs font-semibold text-smart-red">
              {fieldErrors.phone}
            </p>
          )}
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
          placeholder="khachhang@smartpc.vn"
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-smart-blue/20 ${
            fieldErrors.recipient_email
              ? 'border-smart-red bg-red-50/40'
              : 'border-slate-200 focus:border-smart-blue'
          }`}
        />
        {fieldErrors.recipient_email && (
          <p className="text-xs font-semibold text-smart-red">
            {fieldErrors.recipient_email}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label
            htmlFor="checkout-province"
            className="block text-xs font-bold text-slate-700"
          >
            Tỉnh / Thành phố *
          </label>
          <select
            id="checkout-province"
            value={values.province}
            onChange={(e) => handleProvinceChange(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-smart-blue"
          >
            <option value="">Chọn Tỉnh / Thành phố</option>
            {provinces.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          {fieldErrors.province && (
            <p className="text-xs font-semibold text-smart-red">
              {fieldErrors.province}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <label
            htmlFor="checkout-district"
            className="block text-xs font-bold text-slate-700"
          >
            Quận / Huyện *
          </label>
          <select
            id="checkout-district"
            value={values.district}
            onChange={(e) => onChange('district', e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-smart-blue"
          >
            <option value="">Chọn Quận / Huyện</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          {fieldErrors.district && (
            <p className="text-xs font-semibold text-smart-red">
              {fieldErrors.district}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <label
          htmlFor="checkout-street"
          className="block text-xs font-bold text-slate-700"
        >
          Địa chỉ nhận hàng chi tiết *
        </label>
        <input
          id="checkout-street"
          type="text"
          value={values.street_address}
          onChange={(e) => onChange('street_address', e.target.value)}
          placeholder="Tầng 8, Tòa nhà TechHub, Phố Duy Tân"
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-smart-blue/20 ${
            fieldErrors.street_address
              ? 'border-smart-red bg-red-50/40'
              : 'border-slate-200 focus:border-smart-blue'
          }`}
        />
        {fieldErrors.street_address && (
          <p className="text-xs font-semibold text-smart-red">
            {fieldErrors.street_address}
          </p>
        )}
      </div>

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
          placeholder="Ví dụ: Gọi trước khi giao, hỗ trợ test POST bật nguồn và bọc chống sốc..."
          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-smart-blue"
        />
        {fieldErrors.note && (
          <p className="text-xs font-semibold text-smart-red">
            {fieldErrors.note}
          </p>
        )}
      </div>
    </section>
  );
};
