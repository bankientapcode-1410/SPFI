import { useState } from 'react';
import type React from 'react';

export type FieldErrorMap<F extends string = string> = Partial<Record<F, string>>;

export const INVALID_INPUT_CLASS =
  'aria-[invalid=true]:border-smart-red aria-[invalid=true]:bg-red-50/40';

interface ServerFieldError {
  field?: string;
  message?: string;
}

export const fieldErrorId = (field: string) => `${field}-error`;

/**
 * Gắn vào `onMouseDown` của nút trong form: nếu ô nhập blur lúc nhấn chuột, dòng lỗi hiện ra
 * sẽ đẩy nút đi và làm hụt click.
 */
export const keepFocus = (e: React.MouseEvent) => e.preventDefault();

// Bean Validation trả tên thuộc tính Java (`recipientName`, `galleryUrls[0]`), validator nghiệp vụ trả
// tên JSON (`source_category`, `specs.socket_type`).
const toFieldName = (serverField: string) =>
  serverField.replace(/\[\d*\].*$/, '').replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

const focusField = (form: HTMLElement | null, field: string) =>
  form?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();

/**
 * Quyết định lúc nào một lỗi được hiện: sau khi người dùng nhập xong ô, hoặc khi bấm nộp.
 * `errors` phải được tính lại từ giá trị hiện tại ở mỗi lần render, nhờ vậy lỗi tự mất khi sửa đúng.
 */
export function useFieldErrors<F extends string>(errors: FieldErrorMap<F>) {
  const [touched, setTouched] = useState<Partial<Record<F, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<FieldErrorMap<F>>({});

  const errorOf = (field: F): string | undefined =>
    serverErrors[field] ?? (touched[field] ? errors[field] : undefined);

  const touch = (...fields: F[]) =>
    setTouched((prev) => {
      const next = { ...prev };
      fields.forEach((field) => {
        next[field] = true;
      });
      return next;
    });

  const fieldProps = (field: F) => {
    const invalid = Boolean(errorOf(field));
    return {
      name: field as string,
      onBlur: () => touch(field),
      'aria-invalid': invalid,
      'aria-describedby': invalid ? fieldErrorId(field) : undefined,
    };
  };

  /** Hiện mọi lỗi và focus ô sai đầu tiên theo `order`. Trả `true` khi form còn lỗi. */
  const revealAll = (form: HTMLElement | null, order: readonly F[]): boolean => {
    touch(...order);
    setServerErrors({});
    const firstInvalid = order.find((field) => errors[field]);
    if (!firstInvalid) return false;
    focusField(form, firstInvalid);
    return true;
  };

  /**
   * Đưa `errors[]` trong phản hồi lỗi về đúng ô và focus ô đầu tiên. `alias` đổi tên trường của
   * server sang tên ô. Trả `true` khi mọi lỗi đều có ô để hiện, tức không cần khung lỗi chung.
   */
  const showServerErrors = (
    err: unknown,
    form: HTMLElement | null,
    order: readonly F[],
    alias: Record<string, F> = {}
  ): boolean => {
    const details =
      (err as { response?: { data?: { errors?: ServerFieldError[] | null } } })?.response?.data
        ?.errors ?? [];
    const matched: FieldErrorMap<F> = {};
    let allMatched = details.length > 0;
    details.forEach(({ field = '', message }) => {
      const name = toFieldName(field);
      const target = alias[name] ?? order.find((known) => known === name);
      if (target && message) matched[target] ??= message;
      else allMatched = false;
    });
    setServerErrors(matched);
    const first = order.find((field) => matched[field]);
    if (first) focusField(form, first);
    return allMatched;
  };

  /** Gọi khi giá trị của ô đổi: lỗi server cũ không còn đúng với giá trị mới. */
  const clearServerError = (field: F) =>
    setServerErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  /** Đưa các ô về trạng thái chưa nhập; không truyền gì là toàn bộ form. */
  const reset = (...fields: F[]) => {
    const drop = <T extends object>(prev: T): T =>
      fields.length === 0
        ? ({} as T)
        : (Object.fromEntries(
            Object.entries(prev).filter(([field]) => !fields.includes(field as F))
          ) as T);
    setTouched(drop);
    setServerErrors(drop);
  };

  return { errorOf, fieldProps, touch, revealAll, showServerErrors, clearServerError, reset };
}
