import apiClient from './apiClient';
import { ApiResponse, PageResponse } from '../features/product-catalog/types/product.types';
import {
  AdminUser,
  ChangePasswordPayload,
  UpdateProfilePayload,
  UserFilterCriteria,
  UserOrderSummary,
  UserProfile,
  UserRole,
} from '../features/auth/types/auth.types';
import {
  getCurrentMockUserIdFromStorage,
  isBackendOfflineError,
  loadMockUsers,
  MOCK_USER_ORDERS,
  MockUserRecord,
  saveMockUsers,
  toPublicUserProfile,
} from './mockAuthDb';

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

function toAdminUser(u: MockUserRecord): AdminUser {
  const isTempLocked = Boolean(u.locked_until && new Date(u.locked_until).getTime() > Date.now());
  const orders = MOCK_USER_ORDERS[u.user_id] || [];
  const cancelledOrderCount = orders.filter((o) => o.status === 'CANCELLED').length;
  const deliveredOrderCount = orders.filter((o) => o.status === 'DELIVERED').length;
  const failedDeliveryCount = 0;
  return {
    user_id: u.user_id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    address: u.address,
    role: u.role,
    auth_provider: u.auth_provider,
    avatar_url: u.avatar_url,
    is_active: u.is_active,
    failed_login_attempts: u.failed_login_attempts || 0,
    locked_until: u.locked_until || null,
    is_temp_locked: isTempLocked,
    order_count: orders.length,
    cancelled_order_count: cancelledOrderCount,
    delivered_order_count: deliveredOrderCount,
    failed_delivery_count: failedDeliveryCount,
    high_cancel_risk: false,
    loyalty_points: u.loyalty_points ?? 0,
    member_tier: u.member_tier ?? 'SILVER',
    created_at: u.created_at || new Date().toISOString().slice(0, 19),
    last_login_at: u.last_login_at || null,
  };
}

export const userService = {
  // === User Profile APIs (/api/v1/users/me) ===
  async getMyProfile(): Promise<ApiResponse<UserProfile>> {
    try {
      const response = await apiClient.get<ApiResponse<UserProfile>>('/api/v1/users/me');
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;
      const uid = getCurrentMockUserIdFromStorage();
      const found = loadMockUsers().find((u) => u.user_id === uid);
      if (!found) throw createApiError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập');
      return {
        success: true,
        status_code: 200,
        message: 'Lấy hồ sơ cá nhân thành công (Local Demo)',
        data: toPublicUserProfile(found),
      };
    }
  },

  async updateMyProfile(payload: UpdateProfilePayload): Promise<ApiResponse<UserProfile>> {
    try {
      const response = await apiClient.put<ApiResponse<UserProfile>>('/api/v1/users/me', payload);
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;
      const uid = getCurrentMockUserIdFromStorage();
      const users = loadMockUsers();
      const idx = users.findIndex((u) => u.user_id === uid);
      if (idx === -1) throw createApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');

      users[idx].name = payload.name.trim();
      users[idx].phone = payload.phone?.trim() || null;
      users[idx].address = payload.address?.trim() || null;
      saveMockUsers(users);

      return {
        success: true,
        status_code: 200,
        message: 'Cập nhật hồ sơ cá nhân thành công (Local Demo)',
        data: toPublicUserProfile(users[idx]),
      };
    }
  },

  async changeMyPassword(payload: ChangePasswordPayload): Promise<ApiResponse<void>> {
    try {
      const response = await apiClient.patch<ApiResponse<void>>('/api/v1/users/me/password', payload);
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;
      if (payload.new_password !== payload.confirm_password) {
        throw createApiError(400, 'AUTH_PASSWORD_CONFIRM_MISMATCH', 'Mật khẩu xác nhận không khớp');
      }
      const uid = getCurrentMockUserIdFromStorage();
      const users = loadMockUsers();
      const idx = users.findIndex((u) => u.user_id === uid);
      if (idx === -1) throw createApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');

      if (users[idx].password && users[idx].password !== payload.current_password) {
        throw createApiError(400, 'AUTH_PASSWORD_MISMATCH', 'Mật khẩu hiện tại không chính xác');
      }

      users[idx].password = payload.new_password;
      users[idx].has_password = true;
      saveMockUsers(users);

      return {
        success: true,
        status_code: 200,
        message: 'Đổi mật khẩu thành công (Local Demo)',
        data: undefined as any,
      };
    }
  },

  async getMyOrders(page = 0, size = 10): Promise<ApiResponse<PageResponse<UserOrderSummary>>> {
    try {
      const response = await apiClient.get<ApiResponse<PageResponse<UserOrderSummary>>>('/api/v1/users/me/orders', {
        params: { page, size },
      });
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;
      const uid = getCurrentMockUserIdFromStorage();
      const list = (uid && MOCK_USER_ORDERS[uid]) || [];
      const paged = list.slice(page * size, (page + 1) * size);
      const totalPages = Math.ceil(list.length / size) || 0;
      return {
        success: true,
        status_code: 200,
        message: 'Lấy lịch sử đơn hàng thành công (Local Demo)',
        data: {
          content: paged,
          page,
          size,
          total_elements: list.length,
          total_pages: totalPages,
          first: page === 0,
          last: totalPages === 0 || page >= totalPages - 1,
        },
      };
    }
  },

  // === Admin User Management APIs (/api/v1/admin/users - UC7) ===
  async getAdminUsers(criteria: UserFilterCriteria): Promise<ApiResponse<PageResponse<AdminUser>>> {
    try {
      const params: Record<string, any> = {
        page: criteria.page ?? 0,
        size: criteria.size ?? 20,
      };
      if (criteria.search?.trim()) params.search = criteria.search.trim();
      if (criteria.role) params.role = criteria.role;
      if (criteria.is_active !== '' && criteria.is_active !== undefined) params.is_active = criteria.is_active;
      if (criteria.auth_provider) params.auth_provider = criteria.auth_provider;
      if (criteria.temp_locked_only) params.temp_locked_only = true;

      const response = await apiClient.get<ApiResponse<PageResponse<AdminUser>>>('/api/v1/admin/users', { params });
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;

      let items = loadMockUsers().map(toAdminUser);
      if (criteria.search?.trim()) {
        const q = criteria.search.trim().toLowerCase();
        items = items.filter(
          (u) =>
            u.name.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            (u.phone || '').toLowerCase().includes(q)
        );
      }
      if (criteria.role) {
        items = items.filter((u) => u.role === criteria.role);
      }
      if (criteria.is_active !== '' && criteria.is_active !== undefined) {
        items = items.filter((u) => u.is_active === criteria.is_active);
      }
      if (criteria.auth_provider) {
        items = items.filter((u) => u.auth_provider === criteria.auth_provider);
      }
      if (criteria.temp_locked_only) {
        items = items.filter((u) => u.is_temp_locked);
      }

      const page = criteria.page ?? 0;
      const size = criteria.size ?? 20;
      const total = items.length;
      const totalPages = Math.ceil(total / size) || 0;
      const content = items.slice(page * size, (page + 1) * size);

      return {
        success: true,
        status_code: 200,
        message: 'Lấy danh sách tài khoản thành công (Local Demo)',
        data: {
          content,
          page,
          size,
          total_elements: total,
          total_pages: totalPages,
          first: page === 0,
          last: totalPages === 0 || page >= totalPages - 1,
        },
      };
    }
  },

  async updateUserStatus(userId: string, isActive: boolean, reason?: string): Promise<ApiResponse<AdminUser>> {
    try {
      const response = await apiClient.patch<ApiResponse<AdminUser>>(`/api/v1/admin/users/${userId}/status`, {
        is_active: isActive,
        reason,
      });
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;

      const currentAdminId = getCurrentMockUserIdFromStorage();
      const users = loadMockUsers();
      const idx = users.findIndex((u) => u.user_id === userId);
      if (idx === -1) throw createApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng');

      if (!isActive) {
        if (users[idx].user_id === currentAdminId) {
          throw createApiError(400, 'USER_SELF_LOCK_FORBIDDEN', 'Không thể tự khóa tài khoản Quản trị viên đang đăng nhập');
        }
        const activeAdmins = users.filter((u) => u.role === 'ADMIN' && u.is_active).length;
        if (users[idx].role === 'ADMIN' && users[idx].is_active && activeAdmins <= 1) {
          throw createApiError(409, 'USER_LAST_ADMIN_FORBIDDEN', 'Hệ thống phải giữ lại ít nhất một Quản trị viên hoạt động');
        }
      }

      users[idx].is_active = isActive;
      if (isActive) {
        users[idx].failed_login_attempts = 0;
        users[idx].locked_until = null;
      }
      saveMockUsers(users);

      return {
        success: true,
        status_code: 200,
        message: isActive ? 'Mở khóa tài khoản thành công' : 'Đã khóa tài khoản người dùng',
        data: toAdminUser(users[idx]),
      };
    }
  },

  async updateUserRole(userId: string, role: UserRole): Promise<ApiResponse<AdminUser>> {
    try {
      const response = await apiClient.patch<ApiResponse<AdminUser>>(`/api/v1/admin/users/${userId}/role`, { role });
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;

      const currentAdminId = getCurrentMockUserIdFromStorage();
      const users = loadMockUsers();
      const idx = users.findIndex((u) => u.user_id === userId);
      if (idx === -1) throw createApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng');

      if (users[idx].user_id === currentAdminId && role !== 'ADMIN') {
        throw createApiError(400, 'USER_SELF_LOCK_FORBIDDEN', 'Không thể tự hạ quyền tài khoản Quản trị viên đang đăng nhập');
      }
      const activeAdmins = users.filter((u) => u.role === 'ADMIN' && u.is_active).length;
      if (users[idx].role === 'ADMIN' && role !== 'ADMIN' && users[idx].is_active && activeAdmins <= 1) {
        throw createApiError(409, 'USER_LAST_ADMIN_FORBIDDEN', 'Hệ thống phải giữ lại ít nhất một Quản trị viên hoạt động');
      }

      users[idx].role = role;
      saveMockUsers(users);

      return {
        success: true,
        status_code: 200,
        message: 'Cập nhật vai trò tài khoản thành công',
        data: toAdminUser(users[idx]),
      };
    }
  },

  async unlockTempLock(userId: string): Promise<ApiResponse<AdminUser>> {
    try {
      const response = await apiClient.post<ApiResponse<AdminUser>>(`/api/v1/admin/users/${userId}/unlock`);
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;

      const users = loadMockUsers();
      const idx = users.findIndex((u) => u.user_id === userId);
      if (idx === -1) throw createApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng');

      users[idx].failed_login_attempts = 0;
      users[idx].locked_until = null;
      saveMockUsers(users);

      return {
        success: true,
        status_code: 200,
        message: 'Đã gỡ khóa tạm thời cho tài khoản',
        data: toAdminUser(users[idx]),
      };
    }
  },
};
