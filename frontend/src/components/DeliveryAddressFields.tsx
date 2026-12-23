import React from 'react';
import {
  PROVINCES,
  getDistrictsByProvince,
  type DeliveryAddressParts,
} from '@/utils/vietnamAddress';

export interface DeliveryAddressFieldsProps {
  idPrefix: string;
  values: DeliveryAddressParts;
  errors?: Partial<Record<keyof DeliveryAddressParts, string>>;
  required?: boolean;
  onFieldChange: (field: keyof DeliveryAddressParts, value: string) => void;
  compact?: boolean;
}

export const DeliveryAddressFields: React.FC<DeliveryAddressFieldsProps> = ({
  idPrefix,
  values,
  errors = {},
  required = false,
  onFieldChange,
  compact = false,
}) => {
  const districts = getDistrictsByProvince(values.province);
  const gapClass = compact ? 'gap-3' : 'gap-4';
  const spaceClass = compact ? 'space-y-3' : 'space-y-4';
  const mark = required ? ' *' : '';

  const handleProvinceChange = (nextProvince: string) => {
    onFieldChange('province', nextProvince);
    const nextDistricts = getDistrictsByProvince(nextProvince);
    if (!nextDistricts.includes(values.district)) {
      onFieldChange('district', nextDistricts[0] || '');
    }
  };

  return (
    <div className={spaceClass}>
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${gapClass}`}>
        <div className="space-y-1">
          <label
            htmlFor={`${idPrefix}-province`}
            className="block text-xs font-bold text-slate-700"
          >
            Tỉnh / Thành phố{mark}
          </label>
          <select
            id={`${idPrefix}-province`}
            value={values.province}
            onChange={(e) => handleProvinceChange(e.target.value)}
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-smart-blue/20 ${
              errors.province
                ? 'border-smart-red bg-red-50/40'
                : 'border-slate-200 focus:border-smart-blue'
            }`}
          >
            <option value="">Chọn Tỉnh / Thành phố</option>
            {PROVINCES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          {errors.province && (
            <p className="text-xs font-semibold text-smart-red">
              {errors.province}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <label
            htmlFor={`${idPrefix}-district`}
            className="block text-xs font-bold text-slate-700"
          >
            Quận / Huyện{mark}
          </label>
          <select
            id={`${idPrefix}-district`}
            value={values.district}
            onChange={(e) => onFieldChange('district', e.target.value)}
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-smart-blue/20 ${
              errors.district
                ? 'border-smart-red bg-red-50/40'
                : 'border-slate-200 focus:border-smart-blue'
            }`}
          >
            <option value="">Chọn Quận / Huyện</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          {errors.district && (
            <p className="text-xs font-semibold text-smart-red">
              {errors.district}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <label
          htmlFor={`${idPrefix}-street`}
          className="block text-xs font-bold text-slate-700"
        >
          Địa chỉ nhận hàng chi tiết{mark}
        </label>
        <input
          id={`${idPrefix}-street`}
          type="text"
          value={values.street_address}
          onChange={(e) => onFieldChange('street_address', e.target.value)}
          placeholder="Tầng 8, Tòa nhà TechHub, Phố Duy Tân"
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-smart-blue/20 ${
            errors.street_address
              ? 'border-smart-red bg-red-50/40'
              : 'border-slate-200 focus:border-smart-blue'
          }`}
        />
        {errors.street_address && (
          <p className="text-xs font-semibold text-smart-red">
            {errors.street_address}
          </p>
        )}
      </div>
    </div>
  );
};
