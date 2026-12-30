import React, { useState, useEffect, useRef } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import {
  BarChart3,
  Cpu,
  ShoppingCart,
  Wrench,
  Layers,
  FolderTree,
  ShieldAlert,
  Search,
  Phone,
  User,
  Users,
  ClipboardList,
  LogOut,
  CheckCircle2,
  Zap,
  ChevronDown,
  ShieldCheck,
  MapPin,
  Headphones,
  Sliders,
  Award,
  Bookmark,
  Sparkles,
} from 'lucide-react';

import { CategoryBrowsePage } from './features/product-catalog/pages/CategoryBrowsePage';
import { ProductDetailPage } from './features/product-catalog/pages/ProductDetailPage';
import { AdminDashboardPage } from './features/admin/dashboard/pages/AdminDashboardPage';
import { AdminProductListPage } from './features/admin/products/pages/AdminProductListPage';
import { AdminCategoryPage } from './features/admin/categories/pages/AdminCategoryPage';
import { AdminRuleListPage } from './features/admin/rules/pages/AdminRuleListPage';
import { AdminUserListPage } from './features/admin/users/pages/AdminUserListPage';
import { AdminOrderListPage } from './features/admin/orders/pages/AdminOrderListPage';
import { SearchModeToggle } from './components/SearchModeToggle';
import { KEYWORD_PLACEHOLDER, useSearchMode } from './hooks/useSearchMode';
import { AIChatWidget } from './features/ai-chat/components/AIChatWidget';
import { AISearchPage } from './features/ai-chat/pages/AISearchPage';
import { PCBuilderPage } from './features/pc-builder/pages/PCBuilderPage';
import { CartPage } from './features/cart/pages/CartPage';
import { AddToCartSuccessModal } from './features/cart/components/AddToCartSuccessModal';
import { CheckoutPage } from './features/checkout/pages/CheckoutPage';
import { VNPayReturnPage } from './features/checkout/pages/VNPayReturnPage';
import { OrderConfirmationPage } from './features/checkout/pages/OrderConfirmationPage';
import { useCartStore } from './stores/useCartStore';
import { AuthPage } from './features/auth/pages/AuthPage';
import { AccountProfilePage } from './features/auth/pages/AccountProfilePage';
import { AdminRouteGuard } from './features/auth/components/AdminRouteGuard';
import { useAuthStore } from './stores/useAuthStore';
import { usePersonalizationStore } from './stores/usePersonalizationStore';

const POPULAR_CATEGORIES = [
  { label: 'CPU / Vi xử lý', code: 'CPU' },
  { label: 'VGA / Card đồ họa', code: 'GPU' },
  { label: 'Mainboard / Bo mạch chủ', code: 'MOTHERBOARD' },
  { label: 'RAM', code: 'RAM' },
  { label: 'SSD M.2 NVMe', code: 'SSD_M2' },
  { label: 'SSD SATA 2.5"', code: 'SSD_SATA' },
  { label: 'Nguồn PSU', code: 'PSU' },
  { label: 'Vỏ Case', code: 'CASE' },
  { label: 'Tản nhiệt & Phụ kiện', code: 'CPU_COOLER' },
  { label: 'Màn hình', code: 'MONITOR' },
  { label: 'Bàn phím', code: 'KEYBOARD' },
  { label: 'Chuột', code: 'MOUSE' },
];

function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const activeCategory = searchParams.get('category') || '';
  const urlSearch = searchParams.get('q') || searchParams.get('search') || '';
  const cartCount = useCartStore((s) => s.totalItemsCount());

  const [headerSearch, setHeaderSearch] = useState(urlSearch);
  const { mode: searchMode, maxLength: maxSearchLength, search, changeMode } = useSearchMode();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const { isAuthenticated, user, logout } = useAuthStore();
  const isAdmin = isAuthenticated && user?.role === 'ADMIN';

  useEffect(() => {
    setHeaderSearch(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    if (isAuthenticated && !isAdmin) {
      void usePersonalizationStore.getState().hydrateBookmarks();
    } else {
      usePersonalizationStore.getState().reset();
    }
  }, [isAuthenticated, isAdmin]);

  useEffect(() => {
    setUserMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleHeaderSearch = (e: React.FormEvent) => {
    e.preventDefault();
    search(headerSearch);
  };

  if (isAdmin && user) {
    return (
      <header className="sticky top-0 z-50 bg-white text-ink-primary border-b border-slate-900/[0.08]">
        <div className="bg-white border-b border-slate-900/[0.06]">
          <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-shrink-0">
              <Link to="/admin/dashboard" className="flex items-center gap-2.5 group">
                <div className="bg-smart-blue p-2 rounded-lg text-white flex items-center justify-center group-hover:bg-smart-blue-hover transition-colors duration-150 ease-smooth">
                  <Cpu className="w-4 h-4 text-white" strokeWidth={1.75} />
                </div>
                <span className="text-lg font-semibold tracking-tight text-ink-primary leading-none">
                  MT<span className="text-smart-blue">PC</span>
                </span>
              </Link>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-900 text-xs font-medium whitespace-nowrap">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-700" strokeWidth={1.5} />
                <span>Portal Quản Trị</span>
              </span>
            </div>

            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-ink-bg hover:bg-ink-raised text-ink-primary font-medium text-xs border border-slate-900/[0.08] transition-colors duration-150 ease-smooth"
              >
                <span className="w-6 h-6 rounded-[6px] bg-smart-blue text-white flex items-center justify-center font-medium text-xs">
                  {user.name?.charAt(0)?.toUpperCase() || 'A'}
                </span>
                <span className="hidden md:inline max-w-[140px] truncate">{user.name}</span>
                <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-ink-raised border border-slate-900/[0.08] text-ink-secondary font-mono text-[11px]">
                  Quản trị viên
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-ink-float border border-slate-900/[0.08] py-1.5 z-50 text-xs">
                  <div className="px-3.5 py-2 border-b border-slate-900/[0.06] space-y-1">
                    <p className="font-medium text-ink-primary truncate">{user.name}</p>
                    <p className="text-xs text-ink-muted truncate">{user.email}</p>
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 border border-amber-200/80 text-amber-900 text-[11px] font-medium">
                      Quản trị viên
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setUserMenuOpen(false);
                      await logout();
                      navigate('/login');
                    }}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-smart-red hover:bg-red-50 font-medium transition-colors duration-150 ease-smooth mt-1"
                  >
                    <LogOut className="w-4 h-4" strokeWidth={1.5} />
                    <span>Đăng xuất</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <nav
          aria-label="Điều hướng quản trị"
          className="bg-amber-50/70 border-t border-amber-200/70 px-4 py-2"
        >
          <div className="max-w-7xl mx-auto flex items-center gap-2 md:gap-3 text-xs font-medium overflow-x-auto scrollbar-none">
            <Link
              to="/admin/dashboard"
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-colors duration-150 ease-smooth whitespace-nowrap ${
                location.pathname === '/admin/dashboard'
                  ? 'bg-white text-ink-primary border border-slate-900/[0.1] shadow-ink-xs'
                  : 'text-ink-secondary hover:text-ink-primary hover:bg-white/70'
              }`}
            >
              <BarChart3 className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>Dashboard &amp; Thống kê</span>
            </Link>
            <Link
              to="/admin/products"
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-colors duration-150 ease-smooth whitespace-nowrap ${
                location.pathname === '/admin/products'
                  ? 'bg-white text-ink-primary border border-slate-900/[0.1] shadow-ink-xs'
                  : 'text-ink-secondary hover:text-ink-primary hover:bg-white/70'
              }`}
            >
              <Layers className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>Linh kiện &amp; Vector Specs</span>
            </Link>
            <Link
              to="/admin/categories"
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-colors duration-150 ease-smooth whitespace-nowrap ${
                location.pathname === '/admin/categories'
                  ? 'bg-white text-ink-primary border border-slate-900/[0.1] shadow-ink-xs'
                  : 'text-ink-secondary hover:text-ink-primary hover:bg-white/70'
              }`}
            >
              <FolderTree className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>Cây danh mục</span>
            </Link>
            <Link
              to="/admin/rules"
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-colors duration-150 ease-smooth whitespace-nowrap ${
                location.pathname === '/admin/rules'
                  ? 'bg-white text-ink-primary border border-slate-900/[0.1] shadow-ink-xs'
                  : 'text-ink-secondary hover:text-ink-primary hover:bg-white/70'
              }`}
            >
              <Sliders className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>Tập Luật Tương Thích</span>
            </Link>
            <Link
              to="/admin/orders"
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-colors duration-150 ease-smooth whitespace-nowrap ${
                location.pathname === '/admin/orders'
                  ? 'bg-white text-ink-primary border border-slate-900/[0.1] shadow-ink-xs'
                  : 'text-ink-secondary hover:text-ink-primary hover:bg-white/70'
              }`}
            >
              <ClipboardList className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>Quản lý đơn hàng</span>
            </Link>
            <Link
              to="/admin/users"
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-colors duration-150 ease-smooth whitespace-nowrap ${
                location.pathname === '/admin/users'
                  ? 'bg-white text-ink-primary border border-slate-900/[0.1] shadow-ink-xs'
                  : 'text-ink-secondary hover:text-ink-primary hover:bg-white/70'
              }`}
            >
              <Users className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>Quản lý tài khoản</span>
            </Link>
          </div>
        </nav>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-50 bg-white text-ink-primary border-b border-slate-900/[0.08]">
      {/* Tier 1: Main Top Bar (Bright White) */}
      <div className="bg-white border-b border-slate-900/[0.06]">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          {/* Logo */}
          <div className="flex items-center flex-shrink-0">
            <Link to="/" className="flex items-center gap-2.5 group">
              <div className="bg-smart-blue p-2 rounded-lg text-white flex items-center justify-center group-hover:bg-smart-blue-hover transition-colors duration-150 ease-smooth">
                <Cpu className="w-4 h-4 text-white" strokeWidth={1.75} />
              </div>
              <span className="text-lg font-semibold tracking-tight text-ink-primary leading-none">
                MT<span className="text-smart-blue">PC</span>
              </span>
            </Link>
          </div>

          {/* Center Global Search Bar */}
          <form
            onSubmit={handleHeaderSearch}
            className="hidden sm:flex flex-1 max-w-xl items-center bg-ink-bg hover:bg-ink-raised/70 focus-within:bg-white border border-slate-900/[0.1] focus-within:border-smart-blue rounded-full pl-4 md:pl-1.5 pr-1.5 py-1 transition-colors duration-150 ease-smooth"
          >
            <SearchModeToggle
              mode={searchMode}
              onChange={(next) => changeMode(next, headerSearch)}
              className="hidden md:inline-flex mr-3"
            />
            <Search className="w-4 h-4 text-ink-muted mr-2.5 flex-shrink-0" strokeWidth={1.5} />
            <input
              type="text"
              value={headerSearch}
              onChange={(e) => setHeaderSearch(e.target.value)}
              maxLength={maxSearchLength}
              placeholder={
                searchMode === 'keyword'
                  ? KEYWORD_PLACEHOLDER
                  : 'Tìm linh kiện hoặc hỏi cấu hình theo ngân sách'
              }
              className="w-full bg-transparent text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none"
            />
            <button
              type="submit"
              className="bg-smart-blue hover:bg-smart-blue-hover active:scale-[0.98] text-white text-xs font-medium px-4 py-1.5 rounded-full flex items-center gap-1.5 transition-[background-color,transform] duration-150 ease-smooth flex-shrink-0"
              title={
                searchMode === 'keyword' ? 'Tìm kiếm linh kiện' : 'Tìm kiếm và tư vấn cấu hình MTPC'
              }
            >
              <span>Tìm kiếm</span>
            </button>
          </form>

          {/* Right Utilities & Switcher */}
          <div className="flex items-center gap-2.5 md:gap-3 flex-shrink-0">
            {/* Hotline */}
            <div className="hidden lg:flex items-center gap-2 pr-1">
              <div className="w-8 h-8 rounded-lg bg-ink-raised text-ink-secondary flex items-center justify-center border border-slate-900/[0.06]">
                <Phone className="w-4 h-4" strokeWidth={1.5} />
              </div>
              <div className="leading-tight">
                <span className="text-xs text-ink-muted block">Tổng đài tư vấn</span>
                <span className="text-xs font-medium font-mono tabular-nums text-ink-primary">1900 8899</span>
              </div>
            </div>

            {/* Language Selector */}
            <div className="hidden xl:flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-900/[0.08] bg-ink-bg text-xs font-medium text-ink-secondary">
              <span>VN</span>
              <ChevronDown className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
            </div>

            {/* Cart Icon */}
            <Link
              to="/cart"
              className="relative p-2 text-ink-secondary hover:text-ink-primary hover:bg-ink-raised rounded-lg transition-colors duration-150 ease-smooth"
              title="Giỏ hàng MTPC"
            >
              <ShoppingCart className="w-[18px] h-[18px]" strokeWidth={1.5} />
              <span
                data-testid="header-cart-badge"
                className="absolute -top-0.5 -right-0.5 bg-smart-red text-white text-[11px] font-mono font-medium tabular-nums min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center"
              >
                {cartCount}
              </span>
            </Link>

            {/* User / Login Button */}
            {isAuthenticated && user ? (
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-ink-bg hover:bg-ink-raised text-ink-primary font-medium text-xs border border-slate-900/[0.08] transition-colors duration-150 ease-smooth"
                >
                  <span className="w-6 h-6 rounded-[6px] bg-smart-blue text-white flex items-center justify-center font-medium text-xs">
                    {user.name?.charAt(0)?.toUpperCase() || 'U'}
                  </span>
                  <span className="hidden md:inline max-w-[120px] truncate">{user.name}</span>
                  {user.role === 'ADMIN' && (
                    <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-ink-raised border border-slate-900/[0.08] text-ink-secondary font-mono text-[11px]">
                      Admin
                    </span>
                  )}
                  <ChevronDown className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-ink-float border border-slate-900/[0.08] py-1.5 z-50 text-xs">
                    <div className="px-3.5 py-2 border-b border-slate-900/[0.06] space-y-1.5">
                      <div>
                        <p className="font-medium text-ink-primary truncate">{user.name}</p>
                        <p className="text-xs text-ink-muted truncate">{user.email}</p>
                      </div>
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-mono font-semibold">
                        <Award className="w-3 h-3" />
                        <span>
                          {user.member_tier || 'SILVER'} · {(user.loyalty_points ?? 0).toLocaleString('vi-VN')} điểm
                        </span>
                      </div>
                    </div>
                    <Link
                      to="/account"
                      className="flex items-center gap-2 px-3.5 py-2 text-ink-secondary hover:bg-ink-bg hover:text-ink-primary font-medium transition-colors duration-150 ease-smooth"
                    >
                      <User className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
                      <span>Hồ sơ &amp; Đơn hàng</span>
                    </Link>
                    <Link
                      to="/account?tab=loyalty"
                      className="flex items-center gap-2 px-3.5 py-2 text-ink-secondary hover:bg-ink-bg hover:text-ink-primary font-medium transition-colors duration-150 ease-smooth"
                    >
                      <Award className="w-4 h-4 text-amber-600" strokeWidth={1.5} />
                      <span>Điểm thưởng thành viên</span>
                    </Link>
                    <Link
                      to="/account?tab=bookmarks"
                      className="flex items-center gap-2 px-3.5 py-2 text-ink-secondary hover:bg-ink-bg hover:text-ink-primary font-medium transition-colors duration-150 ease-smooth"
                    >
                      <Bookmark className="w-4 h-4 text-smart-blue" strokeWidth={1.5} />
                      <span>Sản phẩm đã lưu</span>
                    </Link>
                    <Link
                      to="/account?tab=for-you"
                      className="flex items-center gap-2 px-3.5 py-2 text-ink-secondary hover:bg-ink-bg hover:text-ink-primary font-medium transition-colors duration-150 ease-smooth"
                    >
                      <Sparkles className="w-4 h-4 text-smart-blue" strokeWidth={1.5} />
                      <span>Gợi ý cho bạn</span>
                    </Link>
                    {user.role === 'ADMIN' && (
                      <>
                        <Link
                          to="/admin/orders"
                          className="flex items-center gap-2 px-3.5 py-2 text-ink-secondary hover:bg-ink-bg hover:text-ink-primary font-medium transition-colors duration-150 ease-smooth"
                        >
                          <ClipboardList className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
                          <span>Quản lý đơn hàng</span>
                        </Link>
                        <Link
                          to="/admin/users"
                          className="flex items-center gap-2 px-3.5 py-2 text-ink-secondary hover:bg-ink-bg hover:text-ink-primary font-medium transition-colors duration-150 ease-smooth"
                        >
                          <Users className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
                          <span>Quản lý tài khoản</span>
                        </Link>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        setUserMenuOpen(false);
                        await logout();
                        navigate('/login');
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-smart-red hover:bg-red-50 font-medium transition-colors duration-150 ease-smooth border-t border-slate-900/[0.06] mt-1"
                    >
                      <LogOut className="w-4 h-4" strokeWidth={1.5} />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-ink-primary hover:bg-ink-raised font-medium text-xs border border-slate-900/[0.1] transition-colors duration-150 ease-smooth"
              >
                <User className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
                <span>Đăng nhập</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Tier 2: Secondary Navigation Bar (Bright White) */}
      <div className="bg-white border-b border-slate-900/[0.08]">
        <div className="max-w-7xl mx-auto px-4 h-11 flex items-center justify-between text-xs md:text-sm">
          <nav className="flex items-center gap-1 md:gap-2 overflow-x-auto scrollbar-none font-medium text-ink-secondary">
            <Link
              to="/products"
              className={`px-2.5 py-1.5 rounded-lg transition-colors duration-150 ease-smooth whitespace-nowrap ${
                (location.pathname === '/' || location.pathname === '/products') && !activeCategory
                  ? 'text-smart-blue bg-smart-blue/[0.08]'
                  : 'hover:text-ink-primary hover:bg-ink-bg'
              }`}
            >
              Sản phẩm
            </Link>

            <Link
              to="/products?category=CPU"
              className={`px-2.5 py-1.5 rounded-lg transition-colors duration-150 ease-smooth whitespace-nowrap ${
                activeCategory
                  ? 'text-smart-blue bg-smart-blue/[0.08]'
                  : 'hover:text-ink-primary hover:bg-ink-bg'
              }`}
            >
              Danh mục linh kiện
            </Link>

            <Link
              to="/builder"
              className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors duration-150 ease-smooth whitespace-nowrap ${
                location.pathname === '/builder'
                  ? 'text-smart-blue bg-smart-blue/[0.08]'
                  : 'hover:text-ink-primary hover:bg-ink-bg'
              }`}
            >
              <Wrench className="w-4 h-4 text-smart-blue" strokeWidth={1.5} />
              <span>PC Builder</span>
            </Link>

            <a
              href="/#support"
              className="px-2.5 py-1.5 rounded-lg hover:text-ink-primary hover:bg-ink-bg flex items-center gap-1.5 transition-colors duration-150 ease-smooth whitespace-nowrap"
            >
              <Headphones className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>Hỗ trợ kỹ thuật</span>
            </a>
          </nav>

          {/* Trust meta on Right */}
          <div className="hidden lg:flex items-center gap-4 text-xs text-ink-secondary">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A]" strokeWidth={1.5} />
              <span>Chính hãng 100%</span>
            </span>
            <span className="text-slate-300">|</span>
            <span className="flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>Giao nhanh 2h</span>
            </span>
          </div>
        </div>
      </div>

      {/* Tier 3: Popular Hardware Bar (Storefront) */}
      <div className="bg-ink-bg px-4 py-2">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none whitespace-nowrap">
            <span className="font-medium text-ink-primary">Phổ biến:</span>
            {POPULAR_CATEGORIES.map((item, index) => {
              const isSelected = activeCategory.toUpperCase() === item.code;
              return (
                <React.Fragment key={item.code}>
                  {index > 0 && <span className="text-slate-300">·</span>}
                  <Link
                    to={`/products?category=${item.code}`}
                    className={`transition-colors duration-150 ease-smooth ${
                      isSelected
                        ? 'text-smart-blue font-medium underline underline-offset-4'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {item.label}
                  </Link>
                </React.Fragment>
              );
            })}
          </div>

          <div className="hidden xl:flex items-center gap-4 flex-shrink-0 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              Bảo hành 36T 1 đổi 1 tận nơi
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}

function Footer() {
  const { isAuthenticated, user } = useAuthStore();
  if (isAuthenticated && user?.role === 'ADMIN') {
    return null;
  }

  return (
    <footer className="bg-white text-ink-secondary text-xs py-12 border-t border-slate-900/[0.08] mt-16">
      <div className="max-w-7xl mx-auto px-4 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Col 1: Brand Info */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="bg-smart-blue p-1.5 rounded-lg text-white flex items-center justify-center">
                <Cpu className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <span className="text-base font-semibold text-ink-primary">
                MT<span className="text-smart-blue">PC</span>
              </span>
            </div>
            <p className="text-ink-muted leading-relaxed">
              Phân phối linh kiện PC chính hãng tại Việt Nam.
            </p>
            <div className="space-y-1.5 text-ink-secondary pt-1">
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
                <span>
                  Hotline: <span className="font-mono font-medium text-ink-primary tabular-nums">1900 8899</span> (8:00 - 21:30)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
                <span>Hà Nội &amp; TP. Hồ Chí Minh</span>
              </div>
            </div>
          </div>

          {/* Col 2 */}
          <div className="space-y-3">
            <h4 className="font-medium text-ink-primary text-sm">Hệ sinh thái MTPC</h4>
            <ul className="space-y-2 text-ink-muted">
              <li>
                <Link to="/products" className="hover:text-ink-primary transition-colors duration-150 ease-smooth">
                  Kho linh kiện chính hãng
                </Link>
              </li>
              <li>
                <Link to="/builder" className="hover:text-ink-primary transition-colors duration-150 ease-smooth">
                  PC Builder
                </Link>
              </li>
              <li>
                <Link to="/admin/dashboard" className="hover:text-ink-primary transition-colors duration-150 ease-smooth">
                  Portal quản trị hệ thống
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3 */}
          <div className="space-y-3">
            <h4 className="font-medium text-ink-primary text-sm">Hỗ trợ khách hàng</h4>
            <ul className="space-y-2 text-ink-muted">
              <li>Chính sách bảo hành 36T 1 đổi 1</li>
              <li>Hướng dẫn build PC theo tiêu chuẩn tương thích</li>
              <li>Chính sách giao hàng nhanh 2H</li>
              <li>Tra cứu bảo hành theo Serial linh kiện</li>
            </ul>
          </div>

          {/* Col 4 */}
          <div className="space-y-3">
            <h4 className="font-medium text-ink-primary text-sm">Phương thức thanh toán</h4>
            <p className="text-ink-muted leading-relaxed">
              Chấp nhận thẻ Visa, MasterCard, VNPAY-QR, MoMo và trả góp 0% lãi suất.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {['VISA', 'MasterCard', 'VNPAY-QR', 'MoMo', 'COD'].map((item) => (
                <span key={item} className="spec-tag">
                  {item}
                </span>
              ))}
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs text-ink-secondary pt-1">
              <ShieldCheck className="w-4 h-4 text-[#16A34A]" strokeWidth={1.5} />
              <span>100% linh kiện phân phối chính ngạch</span>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-900/[0.06] text-center sm:text-left text-ink-muted">
          © 2026 MTPC Vietnam. Phân phối linh kiện PC chính hãng.
        </div>
      </div>
    </footer>
  );
}

function ConditionalAIChatWidget() {
  const location = useLocation();
  const { isAuthenticated, user } = useAuthStore();
  if (
    (isAuthenticated && user?.role === 'ADMIN') ||
    location.pathname === '/login' ||
    location.pathname === '/register'
  ) {
    return null;
  }
  return <AIChatWidget />;
}

function ConditionalAddToCartSuccessModal() {
  const { isAuthenticated, user } = useAuthStore();
  if (isAuthenticated && user?.role === 'ADMIN') {
    return null;
  }
  return <AddToCartSuccessModal />;
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen flex flex-col bg-smart-bg text-slate-800 font-sans">
        <Header />
        <main className="flex-1 w-full">
          <Routes>
            <Route path="/" element={<CategoryBrowsePage />} />
            <Route path="/products" element={<CategoryBrowsePage />} />
            <Route path="/products/:id" element={<ProductDetailPage />} />
            <Route path="/builder" element={<PCBuilderPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/payments/vnpay/return" element={<VNPayReturnPage />} />
            <Route path="/orders/:orderId/confirmation" element={<OrderConfirmationPage />} />
            <Route path="/ai-search" element={<AISearchPage />} />
            <Route path="/login" element={<AuthPage />} />
            <Route path="/register" element={<AuthPage />} />
            <Route path="/account" element={<AccountProfilePage />} />
            <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
            <Route
              path="/admin/dashboard"
              element={
                <AdminRouteGuard>
                  <AdminDashboardPage />
                </AdminRouteGuard>
              }
            />
            <Route
              path="/admin/products"
              element={
                <AdminRouteGuard>
                  <AdminProductListPage />
                </AdminRouteGuard>
              }
            />
            <Route
              path="/admin/categories"
              element={
                <AdminRouteGuard>
                  <AdminCategoryPage />
                </AdminRouteGuard>
              }
            />
            <Route
              path="/admin/rules"
              element={
                <AdminRouteGuard>
                  <AdminRuleListPage />
                </AdminRouteGuard>
              }
            />
            <Route
              path="/admin/orders"
              element={
                <AdminRouteGuard>
                  <AdminOrderListPage />
                </AdminRouteGuard>
              }
            />
            <Route
              path="/admin/users"
              element={
                <AdminRouteGuard>
                  <AdminUserListPage />
                </AdminRouteGuard>
              }
            />
          </Routes>
        </main>
        <Footer />
        <ConditionalAIChatWidget />
        <ConditionalAddToCartSuccessModal />
      </div>
    </BrowserRouter>
  );
}
