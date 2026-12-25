import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from './apiClient';
import { authService } from './authService';
import { loadMockUsers } from './mockAuthDb';

const OFFLINE = new Error('Network Error');
const payloadFor = (email: string) => ({
  name: 'Trần Gia Bảo',
  email,
  password: 'Strong@123',
  confirm_password: 'Strong@123',
});
const errorCode = (code: string) => ({ response: { data: { error_code: code } } });
const hasUser = (email: string) => loadMockUsers().some((u) => u.email === email);
const wrongCodeOf = (otp: string) => (otp === '111111' ? '222222' : '111111');

describe('TC-AUTH-26: đăng ký OTP khi backend tắt', () => {
  const post = vi.spyOn(apiClient, 'post');

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    post.mockReset().mockRejectedValue(OFFLINE);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('chỉ tạo tài khoản demo sau khi nhập đúng mã', async () => {
    const email = 'offline.ok@gmail.com';
    const { data } = await authService.register(payloadFor(email));
    expect(data.offline_otp).toMatch(/^\d{6}$/);
    expect(hasUser(email)).toBe(false);

    await expect(
      authService.verifyRegistration(data.registration_id, wrongCodeOf(data.offline_otp!))
    ).rejects.toMatchObject(errorCode('AUTH_REGISTER_OTP_INVALID'));
    expect(hasUser(email)).toBe(false);

    const res = await authService.verifyRegistration(data.registration_id, data.offline_otp!);
    expect(res.data.user.email).toBe(email);
    expect(hasUser(email)).toBe(true);
    await expect(authService.register(payloadFor(email))).rejects.toMatchObject(
      errorCode('AUTH_EMAIL_ALREADY_EXISTS')
    );
  });

  it('áp dụng giới hạn 5 lần sai, 60 giây gửi lại và 5 phút hiệu lực', async () => {
    const { data } = await authService.register(payloadFor('offline.limit@gmail.com'));
    const id = data.registration_id;
    for (let i = 0; i < 5; i += 1) {
      await authService.verifyRegistration(id, wrongCodeOf(data.offline_otp!)).catch(() => {});
    }
    await expect(authService.verifyRegistration(id, data.offline_otp!)).rejects.toMatchObject(
      errorCode('AUTH_REGISTER_OTP_EXPIRED')
    );
    await expect(authService.resendRegistrationOtp(id)).rejects.toMatchObject(
      errorCode('AUTH_OTP_RESEND_TOO_SOON')
    );

    vi.advanceTimersByTime(60_000);
    const resent = await authService.resendRegistrationOtp(id);
    vi.advanceTimersByTime(5 * 60_000);
    await expect(authService.verifyRegistration(id, resent.data.offline_otp!)).rejects.toMatchObject(
      errorCode('AUTH_REGISTER_OTP_EXPIRED')
    );
  });

  it('mất kết nối giữa chừng với mã do backend cấp thì chỉ báo lỗi, không tạo tài khoản demo', async () => {
    const before = loadMockUsers().length;
    await expect(authService.verifyRegistration('5b0c6c1e-real', '482917')).rejects.toMatchObject(
      errorCode('BACKEND_UNREACHABLE')
    );
    expect(loadMockUsers()).toHaveLength(before);
  });

  it('gửi mail lỗi (500 JSON) không chuyển sang demo offline', async () => {
    const failure = { response: { status: 500, data: { error_code: 'AUTH_OTP_SEND_FAILED' } } };
    post.mockRejectedValue(failure);
    await expect(authService.register(payloadFor('mailfail@gmail.com'))).rejects.toBe(failure);
  });
});
