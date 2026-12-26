import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { AdminUser, UserFilterCriteria, UserRole } from '../../../auth/types/auth.types';
import { userService } from '../../../../services/userService';
import { extractErrorMessage } from '../../../../services/authService';
import { useAuthStore } from '../../../../stores/useAuthStore';
import { UserFilterBar } from '../components/UserFilterBar';
import { UserTable } from '../components/UserTable';
import { UserDetailModal } from '../components/UserDetailModal';
import { LockCustomerModal } from '../../orders/components/LockCustomerModal';

const DEFAULT_CRITERIA: UserFilterCriteria = {
  search: '',
  role: '',
  is_active: '',
  auth_provider: '',
  page: 0,
  size: 20,
};

export function AdminUserListPage() {
  const location = useLocation();
  const initialSearch =
    (location.state as { search?: string } | null)?.search || '';
  const { user: currentUser } = useAuthStore();
  const [criteria, setCriteria] = useState<UserFilterCriteria>(() => ({
    ...DEFAULT_CRITERIA,
    search: initialSearch,
  }));
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [lockTarget, setLockTarget] = useState<AdminUser | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await userService.getAdminUsers(criteria);
      if (res.success && res.data) {
        setUsers(res.data.content || []);
        setTotalElements(res.data.total_elements || 0);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Không thể tải danh sách người dùng') });
    } finally {
      setIsLoading(false);
    }
  }, [criteria]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleToggleStatus = async (target: AdminUser) => {
    const nextActive = !target.is_active;
    if (!nextActive) {
      setLockTarget(target);
      return;
    }

    setBusyUserId(target.user_id);
    setFeedback(null);
    try {
      const res = await userService.updateUserStatus(target.user_id, true);
      if (res.success && res.data) {
        setUsers((prev) => prev.map((u) => (u.user_id === target.user_id ? res.data : u)));
        setFeedback({
          type: 'success',
          text: `Đã mở khóa tài khoản ${target.email}`,
        });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Không thể cập nhật trạng thái tài khoản') });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmLock = async (reason?: string) => {
    if (!lockTarget) return;
    setBusyUserId(lockTarget.user_id);
    setFeedback(null);
    try {
      const res = await userService.updateUserStatus(lockTarget.user_id, false, reason);
      if (res.success && res.data) {
        setUsers((prev) => prev.map((u) => (u.user_id === lockTarget.user_id ? res.data : u)));
        setFeedback({
          type: 'success',
          text: `Đã khóa tài khoản ${lockTarget.email} và thu hồi phiên đăng nhập`,
        });
      }
      setLockTarget(null);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleUnlockTempLock = async (target: AdminUser) => {
    setBusyUserId(target.user_id);
    setFeedback(null);
    try {
      const res = await userService.unlockTempLock(target.user_id);
      if (res.success && res.data) {
        setUsers((prev) => prev.map((u) => (u.user_id === target.user_id ? res.data : u)));
        setFeedback({ type: 'success', text: `Đã gỡ khóa tạm thời 15 phút cho ${target.email}` });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Không thể gỡ khóa tạm thời') });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleChangeRole = async (target: AdminUser, nextRole: UserRole) => {
    if (target.role === nextRole) return;
    setBusyUserId(target.user_id);
    setFeedback(null);
    try {
      const res = await userService.updateUserRole(target.user_id, nextRole);
      if (res.success && res.data) {
        setUsers((prev) => prev.map((u) => (u.user_id === target.user_id ? res.data : u)));
        setFeedback({ type: 'success', text: `Đã cập nhật vai trò ${target.email} thành ${nextRole}` });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Không thể cập nhật vai trò tài khoản') });
    } finally {
      setBusyUserId(null);
    }
  };

  const activeCount = users.filter((u) => u.is_active).length;
  const bannedCount = users.filter((u) => !u.is_active).length;
  const adminCount = users.filter((u) => u.role === 'ADMIN').length;

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      {/* Header */}
      <h1 className="text-2xl font-medium tracking-[-0.015em] text-ink-primary">
        Quản lý tài khoản &amp; phân quyền
      </h1>

      {/* Stat Cards (numbers only, tabular-nums, hairline border) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-900/[0.08] p-4 shadow-ink-xs">
          <span className="text-xs text-ink-muted">Tổng tài khoản</span>
          <p className="text-[28px] leading-tight font-medium font-mono tabular-nums text-ink-primary mt-1">
            {totalElements}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-900/[0.08] p-4 shadow-ink-xs">
          <span className="text-xs text-ink-muted">Đang hoạt động</span>
          <p className="text-[28px] leading-tight font-medium font-mono tabular-nums text-[#16A34A] mt-1">
            {activeCount}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-900/[0.08] p-4 shadow-ink-xs">
          <span className="text-xs text-ink-muted">Đã khóa</span>
          <p className="text-[28px] leading-tight font-medium font-mono tabular-nums text-smart-red mt-1">
            {bannedCount}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-900/[0.08] p-4 shadow-ink-xs">
          <span className="text-xs text-ink-muted">Quản trị viên</span>
          <p className="text-[28px] leading-tight font-medium font-mono tabular-nums text-smart-blue mt-1">
            {adminCount}
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Filter Bar */}
      <UserFilterBar
        criteria={criteria}
        onChange={setCriteria}
        onReset={() => setCriteria(DEFAULT_CRITERIA)}
      />

      {/* Table */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 flex items-center justify-center gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-smart-blue" />
          <span>Đang tải danh sách tài khoản...</span>
        </div>
      ) : (
        <UserTable
          users={users}
          currentAdminId={currentUser?.user_id}
          busyUserId={busyUserId}
          onToggleStatus={handleToggleStatus}
          onUnlockTempLock={handleUnlockTempLock}
          onChangeRole={handleChangeRole}
          onViewDetail={setSelectedUser}
        />
      )}

      <UserDetailModal user={selectedUser} onClose={() => setSelectedUser(null)} />
      <LockCustomerModal
        customer={lockTarget}
        onClose={() => setLockTarget(null)}
        onConfirm={handleConfirmLock}
      />
    </div>
  );
}
