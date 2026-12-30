import type { ShippingMethod } from '@/features/checkout/types/checkout.types';

export interface ShippingCarrierOption {
  name: string;
  prefix: string;
}

export const SHIPPING_CARRIERS: readonly ShippingCarrierOption[] = [
  { name: 'SmartSpeed 2H', prefix: 'SS2H' },
  { name: 'Giao Hàng Nhanh (GHN)', prefix: 'GHN' },
  { name: 'Giao Hàng Tiết Kiệm (GHTK)', prefix: 'GHTK' },
  { name: 'Viettel Post', prefix: 'VTP' },
  { name: 'J&T Express', prefix: 'JT' },
  { name: 'VNPost', prefix: 'VNP' },
] as const;

export const ALLOWED_CARRIER_NAMES: readonly string[] = SHIPPING_CARRIERS.map(
  (carrier) => carrier.name
);

const CARRIER_PREFIX_MAP = new Map<string, string>(
  SHIPPING_CARRIERS.map((carrier) => [carrier.name, carrier.prefix])
);

const TRACKING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TRACKING_RANDOM_LENGTH = 6;

export function isValidShippingCarrier(value: string): boolean {
  return CARRIER_PREFIX_MAP.has(value.trim());
}

export function getDefaultCarrierForShippingMethod(
  shippingMethod?: ShippingMethod | null
): string {
  return shippingMethod === 'SMARTSPEED_2H'
    ? 'SmartSpeed 2H'
    : 'Giao Hàng Nhanh (GHN)';
}

function formatDateYYYYMMDD(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

function generateRandomCode(length: number): string {
  const alphabetLen = TRACKING_ALPHABET.length;
  const randomValues = new Uint32Array(length);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(randomValues);
    return Array.from(
      randomValues,
      (val) => TRACKING_ALPHABET[val % alphabetLen]
    ).join('');
  }
  return Array.from(
    { length },
    () => TRACKING_ALPHABET[Math.floor(Math.random() * alphabetLen)]
  ).join('');
}

export function generateTrackingCode(
  carrierName: string,
  now: Date = new Date()
): string {
  const prefix = CARRIER_PREFIX_MAP.get(carrierName.trim());
  if (!prefix) {
    return '';
  }
  return `${prefix}-${formatDateYYYYMMDD(now)}-${generateRandomCode(TRACKING_RANDOM_LENGTH)}`;
}
