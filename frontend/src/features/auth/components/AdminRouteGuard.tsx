import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ShieldAlert, Lock, ArrowRight, LogIn } from 'lucide-react';
import { useAuthStore } from '../../../stores/useAuthStore';

interface AdminRouteGuardProps {
  children: React.ReactNode;
}

export const AdminRouteGuard: React.FC<AdminRouteGuardProps> = ({ children }) => {
  const { isAuthenticated, user } = useAuthStore();
  const location = useLocation();

  if (isAuthenticated && user?.role === 'ADMIN' && user?.is_active) {
    return <>{children}</>;
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-16">
      <div className="bg-white rounded-2xl border border-amber-200 shadow-lg p-8 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
          {isAuthenticated ? <ShieldAlert className="w-7 h-7" /> : <Lock className="w-7 h-7" />}
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-black text-smart-navy">
            {isAuthenticated
              ? 'Khu vực dành riêng cho Quản trị viên (ROLE_ADMIN)'
              : 'Yêu cầu đăng nhập Quản trị viên'}
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            {isAuthenticated
              ? `Tài khoản hiện tại (${user?.email}) đang có vai trò USER và không có quyền truy cập Portal Quản trị.`
              : 'Để đảm bảo an toàn dữ liệu sản phẩm, tập luật tương thích và tài khoản người dùng, vui lòng đăng nhập bằng tài khoản Quản trị viên.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-smart-blue hover:bg-blue-700 text-white text-sm font-bold transition shadow-sm"
          >
            <LogIn className="w-4 h-4" />
            <span>Đăng nhập tài khoản Admin</span>
          </Link>
          <Link
            to="/products"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-bold transition"
          >
            <span>Về trang Storefront</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
};
