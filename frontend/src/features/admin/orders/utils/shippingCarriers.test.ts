import { describe, expect, it } from 'vitest';
import {
  ALLOWED_CARRIER_NAMES,
  SHIPPING_CARRIERS,
  generateTrackingCode,
  getDefaultCarrierForShippingMethod,
  isValidShippingCarrier,
} from './shippingCarriers';
import {
  validateShippingCarrier,
  validateTrackingCode,
} from './orderValidation';

describe('shippingCarriers (TC-UC7-54)', () => {
  it('defines the 6 supported carriers in order with expected prefixes', () => {
    expect(SHIPPING_CARRIERS).toEqual([
      { name: 'SmartSpeed 2H', prefix: 'SS2H' },
      { name: 'Giao Hàng Nhanh (GHN)', prefix: 'GHN' },
      { name: 'Giao Hàng Tiết Kiệm (GHTK)', prefix: 'GHTK' },
      { name: 'Viettel Post', prefix: 'VTP' },
      { name: 'J&T Express', prefix: 'JT' },
      { name: 'VNPost', prefix: 'VNP' },
    ]);
    expect(ALLOWED_CARRIER_NAMES).toHaveLength(6);
  });

  it('selects default carrier based on shipping_method', () => {
    expect(getDefaultCarrierForShippingMethod('SMARTSPEED_2H')).toBe(
      'SmartSpeed 2H'
    );
    expect(getDefaultCarrierForShippingMethod('STANDARD_ESD')).toBe(
      'Giao Hàng Nhanh (GHN)'
    );
    expect(getDefaultCarrierForShippingMethod(null)).toBe(
      'Giao Hàng Nhanh (GHN)'
    );
    expect(getDefaultCarrierForShippingMethod(undefined)).toBe(
      'Giao Hàng Nhanh (GHN)'
    );
  });

  it('generates tracking codes matching <PREFIX>-<YYYYMMDD>-<6 chars> for every carrier', () => {
    const fixedDate = new Date(2026, 11, 27); // 2026-12-27 local
    for (const carrier of SHIPPING_CARRIERS) {
      const code = generateTrackingCode(carrier.name, fixedDate);
      const pattern = new RegExp(
        `^${carrier.prefix}-20261227-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$`
      );
      expect(code).toMatch(pattern);
      expect(code.length).toBeLessThanOrEqual(100);
    }
    expect(generateTrackingCode('Hãng không hợp lệ', fixedDate)).toBe('');
    expect(generateTrackingCode('', fixedDate)).toBe('');
  });

  it('validates allowed carrier names and tracking code requirements', () => {
    for (const name of ALLOWED_CARRIER_NAMES) {
      expect(isValidShippingCarrier(name)).toBe(true);
      expect(validateShippingCarrier(name)).toBeUndefined();
    }
    expect(isValidShippingCarrier('')).toBe(false);
    expect(isValidShippingCarrier('Other Carrier')).toBe(false);
    expect(validateShippingCarrier('')).toBe(
      'Vui lòng chọn đơn vị vận chuyển hợp lệ'
    );
    expect(validateShippingCarrier('Other Carrier')).toBe(
      'Vui lòng chọn đơn vị vận chuyển hợp lệ'
    );

    expect(validateTrackingCode('')).toBe(
      'Vui lòng chọn đơn vị vận chuyển để tạo mã vận đơn'
    );
    expect(validateTrackingCode('   ')).toBe(
      'Vui lòng chọn đơn vị vận chuyển để tạo mã vận đơn'
    );
    expect(validateTrackingCode('A'.repeat(101))).toBe(
      'Mã vận đơn tối đa 100 ký tự'
    );
    expect(validateTrackingCode('GHN-20261227-8K4M92')).toBeUndefined();
  });
});
