import type { BuildItemInput } from '@/features/pc-builder/types/builder.types';
import {
  MAX_DISTINCT_BUILD_PRODUCTS,
  MAX_SLOT_QUANTITY,
} from '@/features/pc-builder/constants/slotConfig';

/**
 * Mã cấu hình: "SPC1." + Base64URL([số linh kiện][linh kiện...][CRC-16]).
 * Mỗi linh kiện gồm 1 byte cờ (bit 0-3 = quantity - 1, bit 7 = ID không phải UUID)
 * rồi tới 16 byte UUID, hoặc 1 byte độ dài + ID dạng ASCII.
 */
const BUILD_CODE_PREFIX = 'SPC1.';
export const BUILD_CODE_MAX_LENGTH = 4096;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ASCII_ID_PATTERN = /^[\x21-\x7e]{1,64}$/;
const RAW_ID_FLAG = 0x80;
const QUANTITY_MASK = 0x0f;
const RESERVED_FLAG_BITS = 0x70;
const UUID_BYTES = 16;
const CHECKSUM_BYTES = 2;

export type BuildCodeErrorReason =
  | 'EMPTY'
  | 'UNSUPPORTED_VERSION'
  | 'INVALID_FORMAT'
  | 'CORRUPTED';

export const BUILD_CODE_ERROR_MESSAGES: Record<BuildCodeErrorReason, string> = {
  EMPTY: 'Vui lòng dán mã cấu hình',
  UNSUPPORTED_VERSION:
    'Mã này được tạo từ phiên bản mới hơn, vui lòng tải lại trang',
  INVALID_FORMAT: 'Đây không phải mã cấu hình SmartPC',
  CORRUPTED:
    'Mã bị thiếu hoặc sai ký tự, vui lòng sao chép lại toàn bộ mã',
};

export type DecodeResult =
  | { ok: true; items: BuildItemInput[] }
  | { ok: false; reason: BuildCodeErrorReason };

/** CRC-16/CCITT-FALSE. */
function crc16(bytes: number[]): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

function toBase64Url(bytes: number[]): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(text: string): number[] | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function uuidToBytes(uuid: string): number[] {
  const hex = uuid.replace(/-/g, '');
  return Array.from({ length: UUID_BYTES }, (_, index) =>
    Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
  );
}

function bytesToUuid(bytes: number[]): string {
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

export function encodeBuildCode(items: BuildItemInput[]): string {
  if (items.length < 1 || items.length > MAX_DISTINCT_BUILD_PRODUCTS) {
    throw new RangeError(`Cannot encode ${items.length} build items`);
  }

  const bytes: number[] = [items.length];
  for (const { product_id: productId, quantity } of items) {
    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_SLOT_QUANTITY
    ) {
      throw new RangeError(`Cannot encode quantity ${quantity}`);
    }
    if (UUID_PATTERN.test(productId)) {
      bytes.push(quantity - 1, ...uuidToBytes(productId));
    } else if (ASCII_ID_PATTERN.test(productId)) {
      bytes.push(
        RAW_ID_FLAG | (quantity - 1),
        productId.length,
        ...Array.from(productId, (char) => char.charCodeAt(0))
      );
    } else {
      throw new RangeError(`Cannot encode product id ${productId}`);
    }
  }

  const checksum = crc16(bytes);
  bytes.push(checksum >> 8, checksum & 0xff);
  return BUILD_CODE_PREFIX + toBase64Url(bytes);
}

function parseItems(body: number[]): BuildItemInput[] | null {
  const count = body[0];
  if (count < 1 || count > MAX_DISTINCT_BUILD_PRODUCTS) return null;

  const items: BuildItemInput[] = [];
  const seenIds = new Set<string>();
  let position = 1;

  for (let index = 0; index < count; index += 1) {
    if (position >= body.length) return null;
    const flag = body[position];
    position += 1;
    if (flag & RESERVED_FLAG_BITS) return null;

    const isRawId = (flag & RAW_ID_FLAG) !== 0;
    let idLength = UUID_BYTES;
    if (isRawId) {
      if (position >= body.length) return null;
      idLength = body[position];
      position += 1;
    }

    const idBytes = body.slice(position, position + idLength);
    if (idBytes.length !== idLength) return null;
    position += idLength;

    const productId = isRawId
      ? String.fromCharCode(...idBytes)
      : bytesToUuid(idBytes);
    if (!ASCII_ID_PATTERN.test(productId) || seenIds.has(productId)) return null;

    seenIds.add(productId);
    items.push({ product_id: productId, quantity: (flag & QUANTITY_MASK) + 1 });
  }

  return position === body.length ? items : null;
}

export function decodeBuildCode(input: string): DecodeResult {
  // Ứng dụng chat có thể chèn khoảng trắng hoặc ngắt dòng vào giữa mã.
  const code = input.replace(/\s+/g, '');
  if (!code) return { ok: false, reason: 'EMPTY' };
  if (!code.startsWith(BUILD_CODE_PREFIX)) {
    return {
      ok: false,
      reason: /^SPC\d+\./.test(code) ? 'UNSUPPORTED_VERSION' : 'INVALID_FORMAT',
    };
  }

  const bytes = fromBase64Url(code.slice(BUILD_CODE_PREFIX.length));
  if (!bytes || bytes.length <= CHECKSUM_BYTES) {
    return { ok: false, reason: 'CORRUPTED' };
  }

  const body = bytes.slice(0, -CHECKSUM_BYTES);
  const [high, low] = bytes.slice(-CHECKSUM_BYTES);
  const items = crc16(body) === ((high << 8) | low) ? parseItems(body) : null;
  return items ? { ok: true, items } : { ok: false, reason: 'CORRUPTED' };
}
