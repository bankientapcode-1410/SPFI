export const VN_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)\d{8}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Quy tắc và thông báo khớp với LoginRequest.java / RegisterRequest.java.
export function validateEmail(value: string): string | undefined {
  const email = value.trim();
  if (!email) return 'Email không được để trống';
  if (!EMAIL_REGEX.test(email)) return 'Định dạng email không hợp lệ';
  if (email.length > 255) return 'Email tối đa 255 ký tự';
  return undefined;
}

export function validateName(value: string): string | undefined {
  const name = value.trim();
  if (!name) return 'Họ và tên không được để trống';
  if (name.length < 2 || name.length > 255) {
    return 'Họ và tên phải từ 2 đến 255 ký tự';
  }
  return undefined;
}

export function validateOptionalPhone(value: string): string | undefined {
  const phone = value.replace(/\s+/g, '');
  if (phone && !VN_PHONE_REGEX.test(phone)) {
    return 'Số điện thoại không hợp lệ (VD: 0988123456)';
  }
  return undefined;
}

export function validateCurrentPassword(value: string): string | undefined {
  return value.trim() ? undefined : 'Vui lòng nhập mật khẩu hiện tại';
}

export function validateOtpCode(value: string): string | undefined {
  const code = value.trim();
  if (!code) return 'Mã xác nhận OTP không được để trống';
  if (!/^\d{6}$/.test(code)) return 'Mã OTP gồm đúng 6 chữ số';
  return undefined;
}

export function validateNewPassword(value: string): string | undefined {
  if (!value.trim()) return 'Mật khẩu không được để trống';
  if (value.length < 8 || value.length > 100) {
    return 'Mật khẩu phải từ 8 đến 100 ký tự';
  }
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/.test(value)) {
    return 'Mật khẩu phải chứa ít nhất 1 chữ hoa, 1 chữ thường và 1 chữ số';
  }
  return undefined;
}

export function validateConfirmPassword(
  password: string,
  confirm: string
): string | undefined {
  if (!confirm.trim()) return 'Vui lòng nhập xác nhận mật khẩu';
  if (confirm !== password) return 'Mật khẩu xác nhận không khớp';
  return undefined;
}
