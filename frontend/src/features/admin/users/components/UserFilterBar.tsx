import React from 'react';
import { Search, RotateCcw } from 'lucide-react';
import { UserFilterCriteria, UserRole } from '../../../auth/types/auth.types';

interface UserFilterBarProps {
  criteria: UserFilterCriteria;
  onChange: (next: UserFilterCriteria) => void;
  onReset: () => void;
}

export const UserFilterBar: React.FC<UserFilterBarProps> = ({ criteria, onChange, onReset }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      <div className="relative lg:col-span-2">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={criteria.search || ''}
          onChange={(e) => onChange({ ...criteria, search: e.target.value, page: 0 })}
          placeholder="Tìm theo họ tên, email hoặc số điện thoại..."
          className="w-full pl-10 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:outline-none"
        />
      </div>

      <select
        value={criteria.role || ''}
        onChange={(e) => onChange({ ...criteria, role: e.target.value as UserRole | '', page: 0 })}
        className="px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl bg-white focus:border-smart-blue focus:outline-none"
      >
        <option value="">Tất cả vai trò</option>
        <option value="USER">Khách hàng (USER)</option>
        <option value="ADMIN">Quản trị viên (ADMIN)</option>
      </select>

      <div className="flex items-center gap-2">
        <select
          value={criteria.is_active === '' || criteria.is_active === undefined ? '' : String(criteria.is_active)}
          onChange={(e) => {
            const val = e.target.value;
            onChange({
              ...criteria,
              is_active: val === '' ? '' : val === 'true',
              page: 0,
            });
          }}
          className="flex-1 px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl bg-white focus:border-smart-blue focus:outline-none"
        >
          <option value="">Mọi trạng thái</option>
          <option value="true">Đang hoạt động</option>
          <option value="false">Đã khóa (Banned)</option>
        </select>

        <button
          type="button"
          onClick={onReset}
          title="Đặt lại bộ lọc"
          className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
