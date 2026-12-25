import apiClient from './apiClient';
import { ApiResponse } from '../features/product-catalog/types/product.types';
import {
  AuthResponse,
  ForgotPasswordResponse,
  LoginPayload,
  RegisterPayload,
  RegistrationPending,
  ResetPasswordPayload,
  UserProfile,
} from '../features/auth/types/auth.types';
import {
  buildMockAuthResponse,
  isBackendOfflineError,
  loadMockOtps,
  loadMockUsers,
  MockUserRecord,
  saveMockOtps,
  saveMockUsers,
  toPublicUserProfile,
} from './mockAuthDb';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

function createApiError(status: number, errorCode: string, message: string) {
  const err: any = new Error(message);
  err.response = {
    status,
    data: {
      success: false,
      status_code: status,
      error_code: errorCode,
      message,
    },
  };
  return err;
}

export function extractErrorMessage(err: any, fallback = 'Đã xảy ra lỗi. Vui lòng thử lại.'): string {
  const data = err?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map((e: any) => e.message).join(' • ');
  }
  return data?.message || err?.message || fallback;
}

// Đăng ký tạm của chế độ demo offline. Chỉ giữ trong bộ nhớ: tải lại trang là phải đăng ký lại, giống khi có backend.
const MOCK_REGISTRATION_PREFIX = 'mock-reg-';
const REGISTER_OTP_TTL_SECONDS = 5 * 60;
const REGISTER_OTP_COOLDOWN_SECONDS = 60;

interface MockRegistration {
  payload: RegisterPayload;
  otp: string;
  expiresAt: number;
  sentAt: number;
  attempts: number;
}

const mockRegistrations = new Map<string, MockRegistration>();

function getMockRegistration(registrationId: string): MockRegistration {
  const entry = mockRegistrations.get(registrationId);
  if (!entry) {
    throw createApiError(
      404,
      'AUTH_REGISTRATION_NOT_FOUND',
      'Yêu cầu đăng ký không còn hiệu lực. Vui lòng đăng ký lại'
    );
  }
  return entry;
}

function assertMockEmailAvailable(email: string): void {
  if (loadMockUsers().some((u) => u.email.toLowerCase() === email)) {
    throw createApiError(409, 'AUTH_EMAIL_ALREADY_EXISTS', 'Email đã được đăng ký sử dụng trong hệ thống');
  }
}

function assertMockCooldownPassed(entry: MockRegistration): void {
  const remaining = Math.ceil(REGISTER_OTP_COOLDOWN_SECONDS - (Date.now() - entry.sentAt) / 1000);
  if (remaining > 0) {
    throw createApiError(
      429,
      'AUTH_OTP_RESEND_TOO_SOON',
      `Mã vừa được gửi tới email này. Vui lòng đợi ${remaining} giây để yêu cầu mã mới`
    );
  }
}

function issueMockRegistrationOtp(
  registrationId: string,
  payload: RegisterPayload
): ApiResponse<RegistrationPending> {
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const now = Date.now();
  mockRegistrations.set(registrationId, {
    payload,
    otp,
    expiresAt: now + REGISTER_OTP_TTL_SECONDS * 1000,
    sentAt: now,
    attempts: 0,
  });
  return {
    success: true,
    status_code: 200,
    message: 'Mã xác thực đã được tạo (Local Demo)',
    data: {
      registration_id: registrationId,
      email: payload.email,
      expires_in_seconds: REGISTER_OTP_TTL_SECONDS,
      resend_after_seconds: REGISTER_OTP_COOLDOWN_SECONDS,
      offline_otp: otp,
    },
  };
}

// Mã đăng ký do backend thật cấp không được xử lý bằng dữ liệu giả khi mất kết nối giữa chừng.
function toConnectionError(error: unknown): unknown {
  return isBackendOfflineError(error)
    ? createApiError(503, 'BACKEND_UNREACHABLE', 'Không kết nối được tới máy chủ. Vui lòng thử lại')
    : error;
}

export const authService = {
  async register(payload: RegisterPayload): Promise<ApiResponse<RegistrationPending>> {
    try {
      const response = await apiClient.post<ApiResponse<RegistrationPending>>('/api/v1/auth/register', payload);
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;

      const email = payload.email.trim().toLowerCase();
      if (payload.password !== payload.confirm_password) {
        throw createApiError(400, 'AUTH_PASSWORD_CONFIRM_MISMATCH', 'Mật khẩu xác nhận không khớp');
      }
      assertMockEmailAvailable(email);
      for (const existing of mockRegistrations.values()) {
        if (existing.payload.email === email) assertMockCooldownPassed(existing);
      }

      const registrationId = `${MOCK_REGISTRATION_PREFIX}${Date.now()}`;
      return issueMockRegistrationOtp(registrationId, { ...payload, email });
    }
  },

  async verifyRegistration(registrationId: string, otpCode: string): Promise<ApiResponse<AuthResponse>> {
    if (!registrationId.startsWith(MOCK_REGISTRATION_PREFIX)) {
      try {
        const response = await apiClient.post<ApiResponse<AuthResponse>>('/api/v1/auth/register/verify', {
          registration_id: registrationId,
          otp_code: otpCode,
        });
        return response.data;
      } catch (error) {
        throw toConnectionError(error);
      }
    }

    const entry = getMockRegistration(registrationId);
    if (entry.attempts >= MAX_FAILED_ATTEMPTS || entry.expiresAt <= Date.now()) {
      throw createApiError(
        400,
        'AUTH_REGISTER_OTP_EXPIRED',
        'Mã OTP đã hết hạn hoặc nhập sai quá 5 lần. Vui lòng gửi lại mã mới'
      );
    }
    if (entry.otp !== otpCode) {
      entry.attempts += 1;
      const remaining = MAX_FAILED_ATTEMPTS - entry.attempts;
      throw remaining > 0
        ? createApiError(400, 'AUTH_REGISTER_OTP_INVALID', `Mã OTP không chính xác. Bạn còn ${remaining} lần thử`)
        : createApiError(
            400,
            'AUTH_REGISTER_OTP_EXPIRED',
            `Bạn đã nhập sai ${MAX_FAILED_ATTEMPTS} lần. Vui lòng gửi lại mã mới`
          );
    }

    const { payload } = entry;
    assertMockEmailAvailable(payload.email);
    const nowIso = new Date().toISOString().slice(0, 19);
    const newUser: MockUserRecord = {
      user_id: `u-local-${Date.now()}`,
      name: payload.name.trim(),
      email: payload.email,
      password: payload.password,
      phone: payload.phone?.trim() || null,
      address: payload.address?.trim() || null,
      role: 'USER',
      auth_provider: 'LOCAL',
      is_active: true,
      has_password: true,
      failed_login_attempts: 0,
      locked_until: null,
      created_at: nowIso,
      last_login_at: nowIso,
    };
    saveMockUsers([newUser, ...loadMockUsers()]);
    mockRegistrations.delete(registrationId);

    return {
      success: true,
      status_code: 201,
      message: 'Đăng ký tài khoản thành công (Local Demo)',
      data: buildMockAuthResponse(newUser),
    };
  },

  async resendRegistrationOtp(registrationId: string): Promise<ApiResponse<RegistrationPending>> {
    if (!registrationId.startsWith(MOCK_REGISTRATION_PREFIX)) {
      try {
        const response = await apiClient.post<ApiResponse<RegistrationPending>>('/api/v1/auth/register/resend', {
          registration_id: registrationId,
        });
        return response.data;
      } catch (error) {
        throw toConnectionError(error);
      }
    }

    const entry = getMockRegistration(registrationId);
    assertMockCooldownPassed(entry);
    return issueMockRegistrationOtp(registrationId, entry.payload);
  },

  async login(payload: LoginPayload): Promise<ApiResponse<AuthResponse>> {
    try {
      const response = await apiClient.post<ApiResponse<AuthResponse>>('/api/v1/auth/login', payload);
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;

      const email = payload.email.trim().toLowerCase();
      const users = loadMockUsers();
      const idx = users.findIndex((u) => u.email.toLowerCase() === email);
      if (idx === -1) {
        throw createApiError(401, 'AUTH_INVALID_CREDENTIALS', 'Email hoặc mật khẩu không chính xác');
      }

      const user = users[idx];
      if (!user.is_active) {
        throw createApiError(403, 'AUTH_ACCOUNT_BANNED', 'Tài khoản của bạn đã bị khóa do vi phạm chính sách. Vui lòng liên hệ Admin');
      }

      const now = Date.now();
      if (user.locked_until && new Date(user.locked_until).getTime() > now) {
        const minsLeft = Math.max(1, Math.ceil((new Date(user.locked_until).getTime() - now) / 60000));
        throw createApiError(
          423,
          'AUTH_ACCOUNT_TEMP_LOCKED',
          `Tài khoản tạm thời bị khóa do đăng nhập sai quá 5 lần. Vui lòng thử lại sau ${minsLeft} phút.`
        );
      }

      if (user.locked_until) {
        user.locked_until = null;
        user.failed_login_attempts = 0;
      }

      if (!user.password || user.password !== payload.password) {
        user.failed_login_attempts = (user.failed_login_attempts || 0) + 1;
        if (user.failed_login_attempts >= MAX_FAILED_ATTEMPTS) {
          user.locked_until = new Date(now + LOCK_MINUTES * 60_000).toISOString();
          users[idx] = user;
          saveMockUsers(users);
          throw createApiError(
            423,
            'AUTH_ACCOUNT_TEMP_LOCKED',
            `Bạn đã nhập sai mật khẩu ${MAX_FAILED_ATTEMPTS} lần liên tiếp. Tài khoản tạm khóa ${LOCK_MINUTES} phút.`
          );
        }
        users[idx] = user;
        saveMockUsers(users);
        throw createApiError(401, 'AUTH_INVALID_CREDENTIALS', 'Email hoặc mật khẩu không chính xác');
      }

      user.failed_login_attempts = 0;
      user.locked_until = null;
      user.last_login_at = new Date().toISOString().slice(0, 19);
      users[idx] = user;
      saveMockUsers(users);

      return {
        success: true,
        status_code: 200,
        message: 'Đăng nhập thành công (Local Demo)',
        data: buildMockAuthResponse(user),
      };
    }
  },

  async logout(refreshToken?: string | null, logoutAll = false): Promise<void> {
    if (!refreshToken || refreshToken.startsWith('mock-refresh-')) {
      return;
    }
    try {
      await apiClient.post('/api/v1/auth/logout', {
        refresh_token: refreshToken,
        logout_all: logoutAll,
      });
    } catch {
      // Bỏ qua lỗi mạng khi đăng xuất
    }
  },

  async forgotPassword(email: string): Promise<ApiResponse<ForgotPasswordResponse>> {
    try {
      const response = await apiClient.post<ApiResponse<ForgotPasswordResponse>>('/api/v1/auth/forgot-password', {
        email,
      });
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;

      const normalized = email.trim().toLowerCase();
      const users = loadMockUsers();
      const user = users.find((u) => u.email.toLowerCase() === normalized);
      if (!user) {
        throw createApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản với email này');
      }
      if (!user.is_active) {
        throw createApiError(403, 'AUTH_ACCOUNT_BANNED', 'Tài khoản của bạn đã bị khóa do vi phạm chính sách.');
      }

      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const otps = loadMockOtps();
      otps[normalized] = { otp, expiresAt: Date.now() + 15 * 60_000, attempts: 0 };
      saveMockOtps(otps);

      return {
        success: true,
        status_code: 200,
        message: `Mã OTP khôi phục mật khẩu đã được gửi tới ${normalized}`,
        data: {
          message: `Mã OTP khôi phục mật khẩu đã được gửi tới ${normalized}`,
          expires_in_minutes: 15,
          dev_otp_preview: otp,
        },
      };
    }
  },

  async resetPassword(payload: ResetPasswordPayload): Promise<ApiResponse<void>> {
    try {
      const response = await apiClient.post<ApiResponse<void>>('/api/v1/auth/reset-password', payload);
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;

      if (payload.new_password !== payload.confirm_password) {
        throw createApiError(400, 'AUTH_PASSWORD_CONFIRM_MISMATCH', 'Mật khẩu xác nhận không khớp');
      }

      const normalized = payload.email.trim().toLowerCase();
      const otps = loadMockOtps();
      const entry = otps[normalized];
      if (!entry || entry.expiresAt < Date.now() || entry.attempts >= 5) {
        throw createApiError(400, 'AUTH_RESET_OTP_INVALID', 'Mã xác nhận (OTP) không chính xác hoặc đã hết hạn');
      }

      if (entry.otp !== payload.otp_code.trim()) {
        entry.attempts += 1;
        saveMockOtps(otps);
        throw createApiError(400, 'AUTH_RESET_OTP_INVALID', 'Mã xác nhận (OTP) không chính xác hoặc đã hết hạn');
      }

      const users = loadMockUsers();
      const idx = users.findIndex((u) => u.email.toLowerCase() === normalized);
      if (idx === -1) {
        throw createApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản với email này');
      }

      users[idx].password = payload.new_password;
      users[idx].has_password = true;
      users[idx].failed_login_attempts = 0;
      users[idx].locked_until = null;
      saveMockUsers(users);

      delete otps[normalized];
      saveMockOtps(otps);

      return {
        success: true,
        status_code: 200,
        message: 'Đặt lại mật khẩu thành công (Local Demo)',
        data: undefined as any,
      };
    }
  },

  async getMe(): Promise<ApiResponse<UserProfile>> {
    try {
      const response = await apiClient.get<ApiResponse<UserProfile>>('/api/v1/auth/me');
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;
      const rawUser = localStorage.getItem('smartpc_user') || sessionStorage.getItem('smartpc_user');
      if (!rawUser) {
        throw createApiError(401, 'UNAUTHORIZED', 'Yêu cầu xác thực tài khoản');
      }
      const parsed = JSON.parse(rawUser) as UserProfile;
      const fresh = loadMockUsers().find((u) => u.user_id === parsed.user_id);
      if (!fresh) throw createApiError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ');
      return {
        success: true,
        status_code: 200,
        message: 'Thành công',
        data: toPublicUserProfile(fresh),
      };
    }
  },
};
