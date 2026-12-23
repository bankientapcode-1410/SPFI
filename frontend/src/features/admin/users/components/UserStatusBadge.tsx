import React from 'react';
import { CheckCircle2, Ban, Clock } from 'lucide-react';
import { AdminUser } from '../../../auth/types/auth.types';

interface UserStatusBadgeProps {
  user: AdminUser;
}

export const UserStatusBadge: React.FC<UserStatusBadgeProps> = ({ user }) => {
  if (!user.is_active) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
        <Ban className="w-3 h-3" />
        <span>Đã khóa (Admin)</span>
      </span>
    );
  }

  if (user.is_temp_locked) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
        <Clock className="w-3 h-3" />
        <span>Khóa tạm 15p ({user.failed_login_attempts}/5)</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
      <CheckCircle2 className="w-3 h-3" />
      <span>Đang hoạt động</span>
    </span>
  );
};
