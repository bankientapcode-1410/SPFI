// ==========================================
// SmartPC Auth & User Management Types (UC0 & UC7)
// ==========================================

export type UserRole = 'USER' | 'ADMIN';
export type AuthProvider = 'LOCAL' | 'GOOGLE' | 'FACEBOOK';

export interface UserProfile {
  user_id: string;
  name: string;
  email: string;
  phone?: string | null;
  address?: string | null;
  role: UserRole;
  auth_provider: AuthProvider;
  avatar_url?: string | null;
  is_active: boolean;
  has_password?: boolean;
  loyalty_points?: number;
  lifetime_spent_vnd?: number;
  member_tier?: 'SILVER' | 'GOLD' | 'PLATINUM';
  created_at?: string;
  last_login_at?: string | null;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  redirect_to: string;
  user: UserProfile;
}

export interface RegistrationPending {
  registration_id: string;
  email: string;
  expires_in_seconds: number;
  resend_after_seconds: number;
  /** Chỉ có ở chế độ demo offline, khi không có backend để gửi email. */
  offline_otp?: string;
}

export interface ForgotPasswordResponse {
  message: string;
  expires_in_minutes: number;
  dev_otp_preview?: string | null;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  confirm_password: string;
  phone?: string;
  address?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
  remember_me?: boolean;
}

export interface ResetPasswordPayload {
  email: string;
  otp_code: string;
  new_password: string;
  confirm_password: string;
}

export interface UpdateProfilePayload {
  name: string;
  phone?: string;
  address?: string;
}

export interface ChangePasswordPayload {
  current_password?: string;
  new_password: string;
  confirm_password: string;
}

export interface UserOrderSummary {
  order_id: string;
  order_code?: string;
  status: 'PENDING' | 'CONFIRMED' | 'SHIPPING' | 'DELIVERED' | 'CANCELLED' | string;
  payment_method: string;
  payment_status: 'UNPAID' | 'PAID' | 'REFUNDED' | string;
  total_amount: number;
  discount_amount: number;
  shipping_address: string;
  phone: string;
  item_count: number;
  shipping_carrier?: string | null;
  tracking_code?: string | null;
  cancel_reason?: string | null;
  created_at: string;
}

export interface AdminUser {
  user_id: string;
  name: string;
  email: string;
  phone?: string | null;
  address?: string | null;
  role: UserRole;
  auth_provider: AuthProvider;
  avatar_url?: string | null;
  is_active: boolean;
  failed_login_attempts: number;
  locked_until?: string | null;
  is_temp_locked: boolean;
  order_count: number;
  cancelled_order_count?: number;
  delivered_order_count?: number;
  /** Đơn bị hủy sau khi đã giao cho vận chuyển. */
  failed_delivery_count?: number;
  high_cancel_risk?: boolean;
  loyalty_points?: number;
  member_tier?: 'SILVER' | 'GOLD' | 'PLATINUM';
  created_at: string;
  last_login_at?: string | null;
}

export interface UserFilterCriteria {
  search?: string;
  role?: UserRole | '';
  is_active?: boolean | '';
  auth_provider?: AuthProvider | '';
  temp_locked_only?: boolean;
  page?: number;
  size?: number;
}
