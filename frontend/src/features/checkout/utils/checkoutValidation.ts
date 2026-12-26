import type { FieldErrorMap } from '@/hooks/useFieldErrors';
import { EMAIL_REGEX, VN_PHONE_REGEX } from '@/utils/authValidation';
import { ADDRESS_FIELDS, validateDeliveryAddress } from '@/utils/vietnamAddress';
import type { CheckoutFormState } from '../types/checkout.types';

export const SHIPPING_FIELDS = [
  'recipient_name',
  'phone',
  'recipient_email',
  ...ADDRESS_FIELDS,
  'note',
] as const;

export type ShippingField = (typeof SHIPPING_FIELDS)[number];

// Khớp với CheckoutRequest.java.
export function validateCheckout(form: CheckoutFormState): FieldErrorMap<ShippingField> {
  const name = form.recipient_name.trim();
  return {
    recipient_name:
      name.length < 2 || name.length > 100
        ? 'Vui lòng nhập họ và tên người nhận (2–100 ký tự)'
        : undefined,
    phone: VN_PHONE_REGEX.test(form.phone.replace(/\s+/g, ''))
      ? undefined
      : 'Số điện thoại không hợp lệ (VD: 0988123456)',
    recipient_email: EMAIL_REGEX.test(form.recipient_email.trim())
      ? undefined
      : 'Vui lòng nhập email hợp lệ để nhận xác nhận đơn hàng',
    ...validateDeliveryAddress(form, { required: true }),
    note: form.note.length > 500 ? 'Ghi chú tối đa 500 ký tự' : undefined,
  };
}
