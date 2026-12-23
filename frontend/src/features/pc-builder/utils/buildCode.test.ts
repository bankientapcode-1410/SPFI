import { describe, expect, it } from 'vitest';
import type { BuildItemInput } from '@/features/pc-builder/types/builder.types';
import {
  BUILD_CODE_MAX_LENGTH,
  decodeBuildCode,
  encodeBuildCode,
} from './buildCode';

const VECTOR_ITEMS: BuildItemInput[] = [
  { product_id: 'e0000001-0000-0000-0000-000000000001', quantity: 1 },
  { product_id: 'g0000001-0000-0000-0000-000000000001', quantity: 2 },
];
const VECTOR_CODE =
  'SPC1.AgDgAAABAAAAAAAAAAAAAAABgSRnMDAwMDAwMS0wMDAwLTAwMDAtMDAwMC0wMDAwMDAwMDAwMDH-Rw';

const makeItems = (count: number, prefix = 'e'): BuildItemInput[] =>
  Array.from({ length: count }, (_, index) => ({
    product_id: `${prefix}0000001-0000-0000-0000-${String(index).padStart(12, '0')}`,
    quantity: (index % 16) + 1,
  }));

describe('TC-UC2-41: Mã hóa rồi giải mã', () => {
  it('khớp vector trong thiết kế theo cả hai chiều', () => {
    expect(encodeBuildCode(VECTOR_ITEMS)).toBe(VECTOR_CODE);
    expect(decodeBuildCode(VECTOR_CODE)).toEqual({ ok: true, items: VECTOR_ITEMS });
  });

  it.each([1, 8, 30])('giữ nguyên %i linh kiện, số lượng 1..16', (count) => {
    for (const prefix of ['e', 'g']) {
      const items = makeItems(count, prefix);
      expect(decodeBuildCode(encodeBuildCode(items))).toEqual({ ok: true, items });
    }
  });

  it('mã dài nhất có thể vẫn nằm trong giới hạn ô nhập', () => {
    const items = Array.from({ length: 30 }, (_, index) => ({
      product_id: 'x'.repeat(62) + String(index).padStart(2, '0'),
      quantity: 16,
    }));
    const code = encodeBuildCode(items);
    expect(code.length).toBeLessThanOrEqual(BUILD_CODE_MAX_LENGTH);
    expect(decodeBuildCode(code)).toEqual({ ok: true, items });
  });

  it('chỉ chứa ID và số lượng, không có slot_code', () => {
    const code = encodeBuildCode([{ product_id: 'cpu-1', quantity: 1, slot_code: 'CPU' }]);
    expect(decodeBuildCode(code)).toEqual({
      ok: true,
      items: [{ product_id: 'cpu-1', quantity: 1 }],
    });
  });

  it('từ chối mã hóa dữ liệu ngoài giới hạn', () => {
    expect(() => encodeBuildCode([])).toThrow(RangeError);
    expect(() => encodeBuildCode(makeItems(31))).toThrow(RangeError);
    expect(() => encodeBuildCode([{ product_id: 'cpu', quantity: 17 }])).toThrow(RangeError);
    expect(() => encodeBuildCode([{ product_id: 'cpu có dấu', quantity: 1 }])).toThrow(RangeError);
  });
});

describe('TC-UC2-42: Mã lỗi', () => {
  it.each([
    ['', 'EMPTY'],
    ['  \n ', 'EMPTY'],
    ['xin chào', 'INVALID_FORMAT'],
    ['https://smartpc.vn/builder?items=cpu:1', 'INVALID_FORMAT'],
    ['SPC2.AgDgAAAB', 'UNSUPPORTED_VERSION'],
    ['SPC1.', 'CORRUPTED'],
    ['SPC1.A', 'CORRUPTED'],
    ['SPC1.@@@@', 'CORRUPTED'],
  ])('%j -> %s', (input, reason) => {
    expect(decodeBuildCode(input)).toEqual({ ok: false, reason });
  });

  it('phát hiện mọi trường hợp sai 1 ký tự và cắt cụt', () => {
    for (let index = 5; index < VECTOR_CODE.length; index += 1) {
      const truncated = decodeBuildCode(VECTOR_CODE.slice(0, index));
      expect(truncated).toEqual({ ok: false, reason: 'CORRUPTED' });

      const replacement = VECTOR_CODE[index] === 'A' ? 'B' : 'A';
      const typo = decodeBuildCode(
        VECTOR_CODE.slice(0, index) + replacement + VECTOR_CODE.slice(index + 1)
      );
      expect(typo).toEqual({ ok: false, reason: 'CORRUPTED' });
    }
  });
});

describe('TC-UC2-43: Mã bị ngắt dòng', () => {
  it('bỏ khoảng trắng và xuống dòng ở giữa mã', () => {
    const wrapped = `  ${VECTOR_CODE.match(/.{1,20}/g)!.join('\r\n ')}\t`;
    expect(decodeBuildCode(wrapped)).toEqual({ ok: true, items: VECTOR_ITEMS });
  });
});
