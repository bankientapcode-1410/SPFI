import React from 'react';
import { Link } from 'react-router-dom';
import { X, Mail, Phone, MapPin, Shield, Clock, ShoppingBag, Award, AlertTriangle } from 'lucide-react';
import { AdminUser } from '../../../auth/types/auth.types';
import { UserStatusBadge } from './UserStatusBadge';

interface UserDetailModalProps {
  user: AdminUser | null;
  onClose: () => void;
}

export const UserDetailModal: React.FC<UserDetailModalProps> = ({ user, onClose }) => {
  if (!user) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="bg-smart-navy text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base">Chi tiết Tài khoản Người dùng</h3>
            <p className="text-[11px] text-slate-300 font-mono">{user.user_id}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs sm:text-sm">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h4 className="font-black text-lg text-smart-navy">{user.name}</h4>
              <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                <Mail className="w-3.5 h-3.5" />
                <span>{user.email}</span>
              </p>
            </div>
            <UserStatusBadge user={user} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <span className="text-slate-400 font-bold uppercase text-[10px]">Vai trò &amp; Xác thực</span>
              <div className="font-bold text-smart-navy flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-smart-blue" />
                <span>{user.role} • {user.auth_provider}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <span className="text-slate-400 font-bold uppercase text-[10px]">Số đơn hàng đã đặt</span>
              <div className="font-bold text-smart-navy flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
                <span>{user.order_count} đơn hàng</span>
              </div>
              <div className="text-[11px] text-slate-500">
                Giao: {user.delivered_order_count ?? 0} • Hủy: {user.cancelled_order_count ?? 0} • Không nhận: {user.failed_delivery_count ?? 0}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <span className="text-slate-400 font-bold uppercase text-[10px]">Hạng &amp; Điểm thành viên</span>
              <div className="font-bold text-amber-800 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  {user.member_tier || 'SILVER'} • {(user.loyalty_points ?? 0).toLocaleString('vi-VN')} điểm
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <span className="text-slate-400 font-bold uppercase text-[10px]">Số điện thoại</span>
              <div className="font-semibold text-slate-700 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                <span>{user.phone || 'Chưa cập nhật'}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <span className="text-slate-400 font-bold uppercase text-[10px]">Đăng nhập sai liên tiếp</span>
              <div className="font-semibold text-slate-700 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>{user.failed_login_attempts} / 5 lần</span>
              </div>
            </div>
          </div>

          {user.high_cancel_risk && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-smart-red text-xs font-bold">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>Hay không nhận hàng</span>
            </div>
          )}

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1 text-xs">
            <span className="text-slate-400 font-bold uppercase text-[10px]">Địa chỉ mặc định</span>
            <p className="font-medium text-slate-700 flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
              <span>{user.address || 'Chưa cập nhật địa chỉ'}</span>
            </p>
          </div>

          <div className="flex justify-end">
            <Link
              to={`/admin/orders?user_id=${encodeURIComponent(user.user_id)}`}
              state={{ userName: user.name }}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-smart-blue hover:bg-blue-700 text-white text-xs font-bold transition"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Xem đơn hàng</span>
            </Link>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100">
            <span>Ngày tạo: {user.created_at?.replace('T', ' ')}</span>
            <span>Đăng nhập cuối: {user.last_login_at ? user.last_login_at.replace('T', ' ') : 'Chưa có'}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
