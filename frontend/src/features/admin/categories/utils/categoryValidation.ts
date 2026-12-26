import type { FieldErrorMap } from '@/hooks/useFieldErrors';

export const CATEGORY_FIELDS = ['category_code', 'category_name'] as const;
export type CategoryField = (typeof CATEGORY_FIELDS)[number];

const CATEGORY_CODE_REGEX = /^[A-Z][A-Z0-9_]{1,49}$/;

// Khớp với CreateCategoryRequest.java. Mã không đổi được sau khi tạo nên chỉ kiểm tra lúc tạo.
export function validateCategory(
  form: { category_code: string; category_name: string },
  isEdit: boolean
): FieldErrorMap<CategoryField> {
  const name = form.category_name.trim();
  return {
    category_code:
      isEdit || CATEGORY_CODE_REGEX.test(form.category_code.trim())
        ? undefined
        : 'Mã danh mục phải bắt đầu bằng chữ cái, dài 2–50 ký tự, chỉ gồm chữ hoa, số và dấu _',
    category_name: !name
      ? 'Tên danh mục không được để trống'
      : name.length > 255
        ? 'Tên danh mục tối đa 255 ký tự'
        : undefined,
  };
}
