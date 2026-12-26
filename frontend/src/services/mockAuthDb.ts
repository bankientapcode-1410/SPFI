import axios from 'axios';
import { AuthResponse, UserOrderSummary, UserProfile, UserRole } from '../features/auth/types/auth.types';

export interface MockUserRecord extends UserProfile {
  password?: string;
  failed_login_attempts: number;
  locked_until?: string | null;
}

const STORAGE_USERS_KEY = 'smartpc_mock_users_v1';
const STORAGE_OTPS_KEY = 'smartpc_mock_otps_v1';

const INITIAL_MOCK_USERS: MockUserRecord[] = [
  {
    user_id: 'u0000001-0000-0000-0000-000000000001',
    name: 'Admin SmartPC',
    email: 'admin@smartpc.vn',
    password: 'Admin@123',
    phone: '19008899',
    address: '45 Thái Hà, Quận Đống Đa, Hà Nội',
    role: 'ADMIN',
    auth_provider: 'LOCAL',
    is_active: true,
    has_password: true,
    failed_login_attempts: 0,
    locked_until: null,
    created_at: '2026-10-01T09:00:00',
    last_login_at: '2026-12-01T08:30:00',
  },
  {
    user_id: 'u0000001-0000-0000-0000-000000000002',
    name: 'Nguyễn Văn An',
    email: 'user@smartpc.vn',
    password: 'User@123',
    phone: '0901234567',
    address: '180 Nguyễn Thị Minh Khai, Quận 3, TP.HCM',
    role: 'USER',
    auth_provider: 'LOCAL',
    is_active: true,
    has_password: true,
    failed_login_attempts: 0,
    locked_until: null,
    created_at: '2026-10-15T14:20:00',
    last_login_at: '2026-11-30T19:15:00',
  },
  {
    user_id: 'u0000001-0000-0000-0000-000000000003',
    name: 'Trần Minh Khang',
    email: 'khang.tran@smartpc.vn',
    password: 'User@123',
    phone: '0987654321',
    address: '12 Cầu Giấy, Hà Nội',
    role: 'USER',
    auth_provider: 'LOCAL',
    is_active: true,
    has_password: true,
    failed_login_attempts: 0,
    locked_until: null,
    created_at: '2026-11-05T10:10:00',
    last_login_at: '2026-11-28T11:00:00',
  },
];

export const MOCK_USER_ORDERS: Record<string, UserOrderSummary[]> = {
  'u0000001-0000-0000-0000-000000000002': [
    {
      order_id: 'ord-20261128-001',
      status: 'DELIVERED',
      payment_method: 'VNPAY_QR',
      payment_status: 'PAID',
      total_amount: 15480000,
      discount_amount: 0,
      shipping_address: '180 Nguyễn Thị Minh Khai, Quận 3, TP.HCM',
      phone: '0901234567',
      item_count: 3,
      created_at: '2026-11-28T14:30:00',
    },
    {
      order_id: 'ord-20261201-002',
      status: 'PENDING',
      payment_method: 'COD',
      payment_status: 'UNPAID',
      total_amount: 7990000,
      discount_amount: 0,
      shipping_address: '180 Nguyễn Thị Minh Khai, Quận 3, TP.HCM',
      phone: '0901234567',
      item_count: 1,
      created_at: '2026-12-01T10:05:00',
    },
  ],
};

export function loadMockUsers(): MockUserRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {}
  saveMockUsers(INITIAL_MOCK_USERS);
  return [...INITIAL_MOCK_USERS];
}

export function saveMockUsers(users: MockUserRecord[]): void {
  try {
    localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));
  } catch {}
}

export function loadMockOtps(): Record<string, { otp: string; expiresAt: number; attempts: number }> {
  try {
    const raw = localStorage.getItem(STORAGE_OTPS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveMockOtps(otps: Record<string, { otp: string; expiresAt: number; attempts: number }>): void {
  try {
    localStorage.setItem(STORAGE_OTPS_KEY, JSON.stringify(otps));
  } catch {}
}

export function toPublicUserProfile(record: MockUserRecord): UserProfile {
  return {
    user_id: record.user_id,
    name: record.name,
    email: record.email,
    phone: record.phone,
    address: record.address,
    role: record.role,
    auth_provider: record.auth_provider,
    avatar_url: record.avatar_url,
    is_active: record.is_active,
    has_password: Boolean(record.password),
    created_at: record.created_at,
    last_login_at: record.last_login_at,
  };
}

export function buildMockJwtToken(userId: string, role: UserRole): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: userId,
      role,
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
  );
  return `${header}.${payload}.smartpc-local-demo`;
}

export function buildMockAuthResponse(record: MockUserRecord): AuthResponse {
  return {
    access_token: buildMockJwtToken(record.user_id, record.role),
    refresh_token: `mock-refresh-${record.user_id}-${Date.now()}`,
    token_type: 'Bearer',
    expires_in: 3600,
    redirect_to: record.role === 'ADMIN' ? '/admin/products' : '/',
    user: toPublicUserProfile(record),
  };
}

export function getCurrentMockUserIdFromStorage(): string | null {
  try {
    const rawUser = localStorage.getItem('smartpc_user') || sessionStorage.getItem('smartpc_user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      return parsed?.user_id || null;
    }
  } catch {}
  return null;
}

export function isBackendOfflineError(error: any): boolean {
  if (!error) return false;
  if (!error.response) return true;
  const status = error.response.status;
  // Khi Backend 8080 chưa chạy, proxy trả 500/502/504 với body rỗng hoặc HTML. Có `error_code` nghĩa là
  // backend vẫn chạy và tự trả lỗi đó, VD: 502/504 khi dịch vụ AI không phản hồi.
  if (status >= 502 && status <= 504) return !error.response.data?.error_code;
  if (status === 500 && typeof error.response.data === 'string') return true;
  return false;
}

export function isCanceledError(error: unknown): boolean {
  if (axios.isCancel(error)) return true;
  const errObj = error as { code?: string; name?: string } | null;
  return errObj?.code === 'ERR_CANCELED' || errObj?.name === 'AbortError';
}
