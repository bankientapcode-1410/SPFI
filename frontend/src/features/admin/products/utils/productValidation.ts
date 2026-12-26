import type { FieldErrorMap } from '@/hooks/useFieldErrors';
import type { FieldDefinitionDTO } from '@/features/product-catalog/types/product.types';
import { isIntegerBetween } from '@/utils/numberInput';

export const PRODUCT_FIELDS = [
  'name',
  'brand',
  'price',
  'stock_quantity',
  'benchmark_score',
  'image_url',
  'gallery_urls',
] as const;

const MAX_PRICE = 2_000_000_000;
const MAX_IMAGES = 10;
const MAX_URL_LENGTH = 2048;
const SPEC_KEY_REGEX = /^[a-z][a-z0-9_]{0,63}$/;

export interface ProductFormValues {
  name: string;
  brand: string;
  price?: number;
  stock_quantity?: number;
  benchmark_score?: number;
  image_url: string;
  specs: Record<string, unknown>;
}

export const specFieldName = (key: string) => `specs.${key}`;

export const parseGallery = (input: string): string[] =>
  input
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

function validateGallery(input: string): string | undefined {
  const count = parseGallery(input).length;
  if (count > MAX_IMAGES) return `Tối đa ${MAX_IMAGES} ảnh, đang có ${count}`;

  const lines = input.split('\n').map((line) => line.trim());
  const wrongPath = lines.findIndex((line) => line && !/^(\/|https?:\/\/)/.test(line));
  if (wrongPath >= 0) return `Dòng ${wrongPath + 1} phải bắt đầu bằng /, http:// hoặc https://`;
  const tooLong = lines.findIndex((line) => line.length > MAX_URL_LENGTH);
  if (tooLong >= 0) return `Dòng ${tooLong + 1} dài quá ${MAX_URL_LENGTH} ký tự`;
  return undefined;
}

// Khớp với SpecSchemaValidator.java.
function validateSpec(field: FieldDefinitionDTO, value: unknown): string | undefined {
  const isEmpty =
    value === undefined ||
    value === null ||
    (typeof value === 'string' && !value.trim()) ||
    (Array.isArray(value) && value.length === 0);
  if (isEmpty) {
    if (!field.required) return undefined;
    const isChoice = field.type === 'BOOLEAN' || Boolean(field.allowedValues?.length);
    return `Vui lòng ${isChoice ? 'chọn' : 'nhập'} ${field.label}`;
  }
  if (field.type !== 'NUMBER' && field.type !== 'INTEGER') return undefined;

  const amount = Number(value);
  if (!Number.isFinite(amount)) return `${field.label} phải là số`;
  if (field.type === 'INTEGER' && !Number.isInteger(amount)) {
    return `${field.label} phải là số nguyên`;
  }
  if (field.minValue != null && amount < field.minValue) {
    return `${field.label} phải từ ${field.minValue} trở lên`;
  }
  return undefined;
}

// Khớp với CreateProductRequest.java.
export function validateProduct(
  form: ProductFormValues,
  galleryInput: string,
  specFields: FieldDefinitionDTO[]
): FieldErrorMap {
  const name = form.name.trim();
  const brand = form.brand.trim();
  const benchmark = form.benchmark_score;
  const errors: FieldErrorMap = {
    name:
      name.length < 3 || name.length > 255
        ? 'Tên sản phẩm phải có từ 3 đến 255 ký tự'
        : undefined,
    brand:
      brand.length < 1 || brand.length > 100
        ? 'Thương hiệu phải có từ 1 đến 100 ký tự'
        : undefined,
    price: isIntegerBetween(form.price, 1, MAX_PRICE)
      ? undefined
      : 'Giá bán phải là số nguyên từ 1đ đến 2.000.000.000đ',
    stock_quantity: isIntegerBetween(form.stock_quantity, 0)
      ? undefined
      : 'Số lượng tồn kho phải là số nguyên từ 0 trở lên',
    benchmark_score:
      benchmark === undefined || (benchmark >= 0 && benchmark <= 100)
        ? undefined
        : 'Điểm Benchmark phải trong khoảng 0 – 100',
    image_url:
      form.image_url.trim().length > MAX_URL_LENGTH
        ? `Đường dẫn ảnh tối đa ${MAX_URL_LENGTH} ký tự`
        : undefined,
    gallery_urls: validateGallery(galleryInput),
  };
  specFields.forEach((field) => {
    errors[specFieldName(field.key)] = validateSpec(field, form.specs[field.key]);
  });
  return errors;
}

/** Khóa để trống chỉ là lỗi khi đã nhập giá trị cho nó. */
export function validateCustomSpecKey(
  key: string,
  value: string,
  existingKeys: string[]
): string | undefined {
  const trimmed = key.trim();
  if (!trimmed) return value.trim() ? 'Vui lòng nhập tên thông số' : undefined;
  if (!SPEC_KEY_REGEX.test(trimmed)) {
    return 'Tên thông số bắt đầu bằng chữ cái, chỉ gồm chữ thường không dấu, số và dấu _ (VD: warranty_months)';
  }
  return existingKeys.includes(trimmed) ? 'Thông số này đã có' : undefined;
}
