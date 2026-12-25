import { create } from 'zustand';
import {
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  RegistrationPending,
  UpdateProfilePayload,
  UserProfile,
} from '../features/auth/types/auth.types';
import { authService } from '../services/authService';
import { userService } from '../services/userService';
import { clearStoredAuth } from '../services/apiClient';
import { useCartStore } from './useCartStore';
import { usePersonalizationStore } from './usePersonalizationStore';

const TOKEN_KEY = 'smartpc_token';
const REFRESH_KEY = 'smartpc_refresh_token';
const USER_KEY = 'smartpc_user';

interface AuthState {
  user: UserProfile | null;
  accessToken: string | null;
  refreshToken: string | null;
  rememberMe: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  setSession: (auth: AuthResponse, rememberMe?: boolean) => void;
  clearSession: () => void;
  login: (payload: LoginPayload) => Promise<AuthResponse>;
  register: (payload: RegisterPayload) => Promise<RegistrationPending>;
  verifyRegistration: (registrationId: string, otpCode: string) => Promise<AuthResponse>;
  resendRegistrationOtp: (registrationId: string) => Promise<RegistrationPending>;
  logout: (logoutAll?: boolean) => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<UserProfile>;
}

function hydrateInitialAuth(): {
  user: UserProfile | null;
  accessToken: string | null;
  refreshToken: string | null;
  rememberMe: boolean;
} {
  try {
    const localToken = localStorage.getItem(TOKEN_KEY);
    const sessionToken = sessionStorage.getItem(TOKEN_KEY);
    const useLocal = Boolean(localToken);
    const storage = useLocal ? localStorage : sessionStorage;

    const accessToken = localToken || sessionToken;
    const refreshToken = storage.getItem(REFRESH_KEY);
    const userRaw = storage.getItem(USER_KEY);
    const user = userRaw ? (JSON.parse(userRaw) as UserProfile) : null;

    if (accessToken && user) {
      return { user, accessToken, refreshToken, rememberMe: useLocal };
    }
  } catch {}
  return { user: null, accessToken: null, refreshToken: null, rememberMe: false };
}

function persistSession(auth: AuthResponse, rememberMe: boolean): void {
  clearStoredAuth();
  const storage = rememberMe ? localStorage : sessionStorage;
  storage.setItem(TOKEN_KEY, auth.access_token);
  if (auth.refresh_token) {
    storage.setItem(REFRESH_KEY, auth.refresh_token);
  }
  storage.setItem(USER_KEY, JSON.stringify(auth.user));
}

const initial = hydrateInitialAuth();

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initial.user,
  accessToken: initial.accessToken,
  refreshToken: initial.refreshToken,
  rememberMe: initial.rememberMe,
  isAuthenticated: Boolean(initial.accessToken && initial.user),
  isLoading: false,

  setSession: (auth: AuthResponse, rememberMe = true) => {
    persistSession(auth, rememberMe);
    set({
      user: auth.user,
      accessToken: auth.access_token,
      refreshToken: auth.refresh_token,
      rememberMe,
      isAuthenticated: true,
    });
  },

  clearSession: () => {
    clearStoredAuth();
    useCartStore.getState().resetAuthSessionState();
    usePersonalizationStore.getState().reset();
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
    });
  },

  login: async (payload: LoginPayload) => {
    set({ isLoading: true });
    try {
      const res = await authService.login(payload);
      if (res.success && res.data) {
        get().setSession(res.data, Boolean(payload.remember_me));
        void useCartStore.getState().mergeGuestCartToServer().catch(() => {});
        return res.data;
      }
      throw new Error(res.message || 'Đăng nhập thất bại');
    } finally {
      set({ isLoading: false });
    }
  },

  register: async (payload: RegisterPayload) => {
    set({ isLoading: true });
    try {
      const res = await authService.register(payload);
      if (res.success && res.data) return res.data;
      throw new Error(res.message || 'Đăng ký thất bại');
    } finally {
      set({ isLoading: false });
    }
  },

  verifyRegistration: async (registrationId: string, otpCode: string) => {
    const res = await authService.verifyRegistration(registrationId, otpCode);
    if (res.success && res.data) {
      get().setSession(res.data, true);
      void useCartStore.getState().mergeGuestCartToServer().catch(() => {});
      return res.data;
    }
    throw new Error(res.message || 'Xác thực mã OTP thất bại');
  },

  resendRegistrationOtp: async (registrationId: string) => {
    const res = await authService.resendRegistrationOtp(registrationId);
    if (res.success && res.data) return res.data;
    throw new Error(res.message || 'Gửi lại mã OTP thất bại');
  },

  logout: async (logoutAll = false) => {
    const { refreshToken } = get();
    await authService.logout(refreshToken, logoutAll);
    get().clearSession();
  },

  refreshProfile: async () => {
    if (!get().accessToken) return;
    try {
      const res = await authService.getMe();
      if (res.success && res.data) {
        const storage = get().rememberMe ? localStorage : sessionStorage;
        storage.setItem(USER_KEY, JSON.stringify(res.data));
        set({ user: res.data, isAuthenticated: true });
      }
    } catch {
      // Nếu token hết hạn hoặc bị khóa, giữ trạng thái đồng bộ với interceptor
    }
  },

  updateProfile: async (payload: UpdateProfilePayload) => {
    const res = await userService.updateMyProfile(payload);
    if (res.success && res.data) {
      const storage = get().rememberMe ? localStorage : sessionStorage;
      storage.setItem(USER_KEY, JSON.stringify(res.data));
      set({ user: res.data });
      return res.data;
    }
    throw new Error(res.message || 'Không thể cập nhật hồ sơ');
  },
}));
