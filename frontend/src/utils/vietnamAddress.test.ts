import { describe, it, expect } from 'vitest';
import {
  formatDeliveryAddress,
  parseDeliveryAddress,
  validateDeliveryAddress,
} from './vietnamAddress';

describe('vietnamAddress utility', () => {
  describe('formatDeliveryAddress', () => {
    it('formats trimmed street, district, and province', () => {
      expect(
        formatDeliveryAddress({
          street_address: '  123 Nguyễn Văn Linh ',
          district: ' Quận 7 ',
          province: ' TP. Hồ Chí Minh ',
        })
      ).toBe('123 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh');
    });

    it('returns undefined when any part is missing', () => {
      expect(
        formatDeliveryAddress({
          street_address: '',
          district: '',
          province: '',
        })
      ).toBeUndefined();
      expect(
        formatDeliveryAddress({
          street_address: '123 Nguyễn Văn Linh',
          district: '',
          province: 'TP. Hồ Chí Minh',
        })
      ).toBeUndefined();
    });
  });

  describe('validateDeliveryAddress', () => {
    it('allows all-empty optional address when required is false', () => {
      expect(
        validateDeliveryAddress(
          { province: '', district: '', street_address: '' },
          { required: false }
        )
      ).toEqual({});
    });

    it('requires all 3 fields when optional address is partially filled', () => {
      const errors = validateDeliveryAddress(
        { province: 'Hà Nội', district: '', street_address: '12' },
        { required: false }
      );
      expect(errors.province).toBeUndefined();
      expect(errors.district).toBe('Vui lòng chọn Quận/Huyện');
      expect(errors.street_address).toBe(
        'Vui lòng nhập số nhà, tên đường chi tiết'
      );
    });

    it('requires all 3 fields when required is true', () => {
      const errors = validateDeliveryAddress(
        { province: '', district: '', street_address: '' },
        { required: true }
      );
      expect(errors.province).toBe('Vui lòng chọn Tỉnh/Thành phố');
      expect(errors.district).toBe('Vui lòng chọn Quận/Huyện');
      expect(errors.street_address).toBe(
        'Vui lòng nhập số nhà, tên đường chi tiết'
      );
    });

    it('passes when all 3 fields are valid', () => {
      expect(
        validateDeliveryAddress(
          {
            province: 'TP. Hồ Chí Minh',
            district: 'Quận 7',
            street_address: '123 Nguyễn Văn Linh',
          },
          { required: true }
        )
      ).toEqual({});
    });
  });

  describe('parseDeliveryAddress', () => {
    it('parses canonical formatted address', () => {
      expect(
        parseDeliveryAddress('123 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh')
      ).toEqual({
        province: 'TP. Hồ Chí Minh',
        district: 'Quận 7',
        street_address: '123 Nguyễn Văn Linh',
      });
    });

    it('preserves commas in street address', () => {
      expect(
        parseDeliveryAddress(
          'Tầng 8, Tòa nhà TechHub, Phố Duy Tân, Cầu Giấy, Hà Nội'
        )
      ).toEqual({
        province: 'Hà Nội',
        district: 'Cầu Giấy',
        street_address: 'Tầng 8, Tòa nhà TechHub, Phố Duy Tân',
      });
    });

    it('parses legacy seeded address variants', () => {
      expect(
        parseDeliveryAddress('45 Thái Hà, Quận Đống Đa, Hà Nội')
      ).toEqual({
        province: 'Hà Nội',
        district: 'Đống Đa',
        street_address: '45 Thái Hà',
      });
      expect(
        parseDeliveryAddress('180 Nguyễn Thị Minh Khai, Quận 3, TP.HCM')
      ).toEqual({
        province: 'TP. Hồ Chí Minh',
        district: 'Quận 3',
        street_address: '180 Nguyễn Thị Minh Khai',
      });
      expect(parseDeliveryAddress('12 Cầu Giấy, Hà Nội')).toEqual({
        province: 'Hà Nội',
        district: '',
        street_address: '12 Cầu Giấy',
      });
    });

    it('falls back safely for unrecognized text and empty values', () => {
      expect(parseDeliveryAddress('Some unknown street')).toEqual({
        province: '',
        district: '',
        street_address: 'Some unknown street',
      });
      expect(parseDeliveryAddress(null)).toEqual({
        province: '',
        district: '',
        street_address: '',
      });
      expect(parseDeliveryAddress('   ')).toEqual({
        province: '',
        district: '',
        street_address: '',
      });
    });
  });
});
