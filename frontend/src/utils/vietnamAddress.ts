export interface DeliveryAddressParts {
  province: string;
  district: string;
  street_address: string;
}

export const PROVINCE_DISTRICTS: Record<string, string[]> = {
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

export const PROVINCES = Object.keys(PROVINCE_DISTRICTS);

const PROVINCE_ALIASES: Record<string, string> = {
  'hà nội': 'Hà Nội',
  'tp. hà nội': 'Hà Nội',
  'tp hà nội': 'Hà Nội',
  hn: 'Hà Nội',
  'tp. hồ chí minh': 'TP. Hồ Chí Minh',
  'tp hồ chí minh': 'TP. Hồ Chí Minh',
  'hồ chí minh': 'TP. Hồ Chí Minh',
  'tp.hcm': 'TP. Hồ Chí Minh',
  'tp hcm': 'TP. Hồ Chí Minh',
  hcm: 'TP. Hồ Chí Minh',
  'đà nẵng': 'Đà Nẵng',
  'tp. đà nẵng': 'Đà Nẵng',
  'tp đà nẵng': 'Đà Nẵng',
  'hải phòng': 'Hải Phòng',
  'tp. hải phòng': 'Hải Phòng',
  'tp hải phòng': 'Hải Phòng',
  'cần thơ': 'Cần Thơ',
  'tp. cần thơ': 'Cần Thơ',
  'tp cần thơ': 'Cần Thơ',
};

const ADMIN_PREFIX_REGEX = /^(quận|huyện|thị xã|thành phố|tp\.?)\s+/i;

export function getDistrictsByProvince(province: string): string[] {
  return PROVINCE_DISTRICTS[province] || [];
}

export const ADDRESS_FIELDS = ['province', 'district', 'street_address'] as const;

export function formatDeliveryAddress(
  parts: DeliveryAddressParts
): string | undefined {
  const province = parts.province.trim();
  const district = parts.district.trim();
  const street = parts.street_address.trim();
  if (!province || !district || !street) {
    return undefined;
  }
  return `${street}, ${district}, ${province}`;
}

export function validateDeliveryAddress(
  parts: DeliveryAddressParts,
  options: { required: boolean }
): Partial<Record<keyof DeliveryAddressParts, string>> {
  const province = parts.province.trim();
  const district = parts.district.trim();
  const street = parts.street_address.trim();

  if (!options.required && !province && !district && !street) {
    return {};
  }

  const errors: Partial<Record<keyof DeliveryAddressParts, string>> = {};
  if (!province) {
    errors.province = 'Vui lòng chọn Tỉnh/Thành phố';
  }
  if (!district) {
    errors.district = 'Vui lòng chọn Quận/Huyện';
  }
  if (street.length < 5 || street.length > 255) {
    errors.street_address = 'Vui lòng nhập số nhà, tên đường chi tiết';
  }
  return errors;
}

function normalizeProvince(segment: string): string | null {
  const normalized = segment.trim().toLowerCase().replace(/\s+/g, ' ');
  return PROVINCE_ALIASES[normalized] || null;
}

function matchDistrict(province: string, segment: string): string | null {
  const districts = getDistrictsByProvince(province);
  const rawLower = segment.trim().toLowerCase().replace(/\s+/g, ' ');
  const strippedLower = rawLower.replace(ADMIN_PREFIX_REGEX, '').trim();

  for (const district of districts) {
    const candidateLower = district.toLowerCase();
    if (candidateLower === rawLower || candidateLower === strippedLower) {
      return district;
    }
  }
  return null;
}

export function parseDeliveryAddress(
  rawAddress?: string | null
): DeliveryAddressParts {
  if (!rawAddress || !rawAddress.trim()) {
    return { province: '', district: '', street_address: '' };
  }

  const segments = rawAddress
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    return { province: '', district: '', street_address: '' };
  }

  const province = normalizeProvince(segments[segments.length - 1]);
  if (province) {
    if (segments.length >= 2) {
      const district = matchDistrict(province, segments[segments.length - 2]);
      if (district) {
        return {
          province,
          district,
          street_address: segments.slice(0, -2).join(', '),
        };
      }
    }
    return {
      province,
      district: '',
      street_address: segments.slice(0, -1).join(', '),
    };
  }

  return {
    province: '',
    district: '',
    street_address: rawAddress.trim(),
  };
}
