import React from 'react';
import { Link } from 'react-router-dom';
import { Lock, Unlock, Eye, ShieldAlert, KeyRound, ShoppingBag, AlertTriangle } from 'lucide-react';
import { AdminUser, UserRole } from '../../../auth/types/auth.types';
import { UserStatusBadge } from './UserStatusBadge';

interface UserTableProps {
  users: AdminUser[];
  currentAdminId?: string;
  busyUserId: string | null;
  onToggleStatus: (user: AdminUser) => void;
  onUnlockTempLock: (user: AdminUser) => void;
  onChangeRole: (user: AdminUser, nextRole: UserRole) => void;
  onViewDetail: (user: AdminUser) => void;
}

export const UserTable: React.FC<UserTableProps> = ({
  users,
  currentAdminId,
  busyUserId,
  onToggleStatus,
  onUnlockTempLock,
  onChangeRole,
  onViewDetail,
}) => {
  if (users.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-sm">
        Không tìm thấy tài khoản nào phù hợp với điều kiện lọc.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-900/[0.08] shadow-ink-xs overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-ink-bg border-b border-slate-900/[0.08] text-ink-muted text-xs">
              <th className="py-3 px-4 font-medium">Tài khoản</th>
              <th className="py-3 px-3 font-medium">Nguồn</th>
              <th className="py-3 px-3 font-medium">Vai trò</th>
              <th className="py-3 px-3 font-medium">Trạng thái</th>
              <th className="py-3 px-3 font-medium text-center">Đơn hàng</th>
              <th className="py-3 px-3 font-medium">Đăng nhập cuối</th>
              <th className="py-3 px-4 font-medium text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-900/[0.06]">
            {users.map((u) => {
              const isSelf = u.user_id === currentAdminId;
              const isBusy = busyUserId === u.user_id;

              return (
                <tr key={u.user_id} className={`hover:bg-ink-bg/70 transition-colors duration-150 ease-smooth ${!u.is_active ? 'bg-red-50/30' : ''}`}>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center font-medium text-xs flex-shrink-0 ${
                          u.role === 'ADMIN'
                            ? 'bg-smart-blue/[0.08] text-smart-blue border border-smart-blue/20'
                            : 'bg-ink-raised text-ink-secondary border border-slate-900/[0.08]'
                        }`}
                      >
                        {u.name?.charAt(0)?.toUpperCase() || 'U'}
                      </div>
                      <div className="min-w-0">
                        <div className="font-medium text-ink-primary flex items-center gap-1.5">
                          <span className="truncate">{u.name}</span>
                          {isSelf && (
                            <span className="spec-tag">Bạn</span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted truncate">{u.email}</p>
                        {u.phone && <p className="text-xs font-mono text-ink-muted tabular-nums">{u.phone}</p>}
                      </div>
                    </div>
                  </td>

                  <td className="py-3.5 px-3">
                    <span className="spec-tag">{u.auth_provider}</span>
                  </td>

                  <td className="py-3.5 px-3">
                    <select
                      value={u.role}
                      disabled={isSelf || isBusy}
                      onChange={(e) => onChangeRole(u, e.target.value as UserRole)}
                      className="px-2.5 py-1 rounded-[6px] text-xs font-mono font-medium border border-slate-900/[0.1] bg-white text-ink-primary transition-colors duration-150 ease-smooth disabled:opacity-50"
                    >
                      <option value="USER">USER</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                  </td>

                  <td className="py-3.5 px-3">
                    <UserStatusBadge user={u} />
                  </td>

                  <td className="py-3.5 px-3 text-center">
                    <div className="font-bold text-slate-700 font-mono tabular-nums">
                      {u.order_count}
                    </div>
                    {(u.cancelled_order_count ?? 0) > 0 && (
                      <div className="text-[11px] text-slate-500">
                        Hủy: {u.cancelled_order_count}
                      </div>
                    )}
                    {u.high_cancel_risk && (
                      <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-smart-red text-[10px] font-bold whitespace-nowrap">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Hay không nhận hàng</span>
                      </span>
                    )}
                  </td>

                  <td className="py-3.5 px-3 text-xs text-slate-500 whitespace-nowrap">
                    {u.last_login_at ? u.last_login_at.replace('T', ' ') : 'Chưa đăng nhập'}
                  </td>

                  <td className="py-3.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {u.is_temp_locked && u.is_active && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onUnlockTempLock(u)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-xs font-bold inline-flex items-center gap-1 transition"
                          title="Gỡ khóa tạm 15 phút"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Gỡ khóa tạm</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isSelf || isBusy}
                        onClick={() => onToggleStatus(u)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 border transition disabled:opacity-40 ${
                          u.is_active
                            ? 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                        }`}
                        title={
                          isSelf
                            ? 'Không thể tự khóa tài khoản đang đăng nhập'
                            : u.is_active
                            ? 'Khóa tài khoản (chặn đăng nhập)'
                            : 'Mở khóa tài khoản'
                        }
                      >
                        {u.is_active ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>Khóa</span>
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Mở khóa</span>
                          </>
                        )}
                      </button>

                      <Link
                        to={`/admin/orders?user_id=${encodeURIComponent(u.user_id)}`}
                        state={{ userName: u.name }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 hover:border-blue-200 hover:text-smart-blue text-slate-600 text-xs font-bold inline-flex items-center gap-1 transition"
                        title="Xem đơn hàng"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Xem đơn hàng</span>
                      </Link>

                      <button
                        type="button"
                        onClick={() => onViewDetail(u)}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition"
                        title="Xem chi tiết tài khoản"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex items-center gap-1.5">
        <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
        <span>Khóa tài khoản sẽ đăng xuất người dùng khỏi mọi thiết bị.</span>
      </div>
    </div>
  );
};
