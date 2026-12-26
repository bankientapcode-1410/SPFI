import React, { useState, useEffect } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  User,
  Mail,
  Phone,
  MapPin,
  ShieldCheck,
  KeyRound,
  Package,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  ArrowRight,
  Award,
  Bookmark,
  Clock,
  Sparkles,
} from 'lucide-react';
import { useAuthStore } from '../../../stores/useAuthStore';
import { userService } from '../../../services/userService';
import { extractErrorMessage } from '../../../services/authService';
import { UserOrderSummary } from '../types/auth.types';
import { LoyaltyPointsTab } from '@/features/personalization/components/LoyaltyPointsTab';
import { BookmarksTab } from '@/features/personalization/components/BookmarksTab';
import { WatchHistoryTab } from '@/features/personalization/components/WatchHistoryTab';
import { ForYouRecommendationsTab } from '@/features/personalization/components/ForYouRecommendationsTab';
import { DeliveryAddressFields } from '@/components/DeliveryAddressFields';
import { FieldError } from '@/components/FieldError';
import { INVALID_INPUT_CLASS, keepFocus, useFieldErrors } from '@/hooks/useFieldErrors';
import {
  validateConfirmPassword,
  validateCurrentPassword,
  validateName,
  validateNewPassword,
  validateOptionalPhone,
} from '@/utils/authValidation';
import {
  ADDRESS_FIELDS,
  formatDeliveryAddress,
  parseDeliveryAddress,
  validateDeliveryAddress,
  type DeliveryAddressParts,
} from '@/utils/vietnamAddress';
import {
  getOrderStatusMeta,
  getPaymentMethodLabel,
  getPaymentStatusMeta,
} from '@/utils/orderLabels';

const PROFILE_FIELDS = ['profileName', 'profilePhone', ...ADDRESS_FIELDS] as const;
const PASSWORD_FIELDS = ['currentPassword', 'newPassword', 'confirmPassword'] as const;
type FieldName = (typeof PROFILE_FIELDS)[number] | (typeof PASSWORD_FIELDS)[number];

type AccountTabKey =
  | 'profile'
  | 'security'
  | 'orders'
  | 'loyalty'
  | 'bookmarks'
  | 'watch-history'
  | 'for-you';

const VALID_TABS: AccountTabKey[] = [
  'profile',
  'security',
  'orders',
  'loyalty',
  'bookmarks',
  'watch-history',
  'for-you',
];

export function AccountProfilePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isAuthenticated, updateProfile, refreshProfile, logout } = useAuthStore();

  const tabParam = searchParams.get('tab') as AccountTabKey | null;
  const activeTab: AccountTabKey =
    tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'profile';

  const setActiveTab = (next: AccountTabKey) => {
    setFeedback(null);
    reset();
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  };

  // Profile form
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [addressParts, setAddressParts] = useState<DeliveryAddressParts>(() =>
    parseDeliveryAddress(user?.address)
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const { errorOf, fieldProps, touch, revealAll, reset } = useFieldErrors<FieldName>({
    profileName: validateName(name),
    profilePhone: validateOptionalPhone(phone),
    ...validateDeliveryAddress(addressParts, { required: false }),
    currentPassword:
      user?.has_password === false ? undefined : validateCurrentPassword(currentPassword),
    newPassword: validateNewPassword(newPassword),
    confirmPassword: validateConfirmPassword(newPassword, confirmPassword),
  });

  const renderFieldError = (field: FieldName) => (
    <FieldError field={field} message={errorOf(field)} />
  );

  const handleAddressBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) touch(...ADDRESS_FIELDS);
  };

  // Orders
  const [orders, setOrders] = useState<UserOrderSummary[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login?redirect=/account', { replace: true });
      return;
    }
    refreshProfile();
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.phone || '');
      setAddressParts(parseDeliveryAddress(user.address));
      reset();
    }
  }, [user]);

  useEffect(() => {
    if (activeTab === 'orders' && isAuthenticated) {
      setLoadingOrders(true);
      userService
        .getMyOrders(0, 10)
        .then((res) => {
          if (res.success && res.data) {
            setOrders(res.data.content || []);
          }
        })
        .catch(() => {})
        .finally(() => setLoadingOrders(false));
    }
  }, [activeTab, isAuthenticated]);

  if (!user) return null;

  const handleSaveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    if (revealAll(e.currentTarget, PROFILE_FIELDS)) return;
    setSavingProfile(true);
    try {
      await updateProfile({
        name: name.trim(),
        phone: phone.replace(/\s+/g, '') || undefined,
        address: formatDeliveryAddress(addressParts),
      });
      setFeedback({ type: 'success', text: 'Đã lưu cập nhật thông tin hồ sơ cá nhân' });
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Không thể cập nhật hồ sơ') });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    if (revealAll(e.currentTarget, PASSWORD_FIELDS)) return;
    setSavingPassword(true);
    try {
      await userService.changeMyPassword({
        current_password: currentPassword || undefined,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      reset();
      setFeedback({ type: 'success', text: 'Đổi mật khẩu thành công. Các phiên đăng nhập khác đã được thu hồi.' });
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Không thể đổi mật khẩu') });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogoutAll = async () => {
    await logout(true);
    navigate('/login');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-900/[0.08] shadow-ink-xs p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-ink-primary text-white flex items-center justify-center font-medium text-lg">
            {user.name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-medium text-ink-primary">{user.name}</h1>
              <span className="spec-tag text-smart-blue bg-smart-blue/[0.06] border-smart-blue/20">
                {user.role}
              </span>
              <span className="spec-tag">{user.auth_provider}</span>
              <span className="inline-flex items-center gap-1 spec-tag text-amber-800 bg-amber-50 border-amber-200 font-mono">
                <Award className="w-3 h-3" />
                {user.member_tier || 'SILVER'} · {(user.loyalty_points ?? 0).toLocaleString('vi-VN')} điểm
              </span>
            </div>
            <p className="text-xs text-ink-muted mt-1">{user.email}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {user.role === 'ADMIN' && (
            <Link
              to="/admin/users"
              className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition"
            >
              Portal Quản trị
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogoutAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-slate-600 text-xs font-bold transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex border-b border-slate-200 bg-slate-50/70 px-4 overflow-x-auto scrollbar-none">
          {(
            [
              { key: 'profile', label: 'Hồ sơ cá nhân', Icon: User },
              { key: 'security', label: 'Bảo mật', Icon: KeyRound },
              { key: 'orders', label: 'Lịch sử đơn hàng', Icon: Package },
              { key: 'loyalty', label: 'Điểm thưởng', Icon: Award },
              { key: 'bookmarks', label: 'Đã lưu', Icon: Bookmark },
              { key: 'watch-history', label: 'Đã xem', Icon: Clock },
              { key: 'for-you', label: 'Gợi ý cho bạn', Icon: Sparkles },
            ] as Array<{ key: AccountTabKey; label: string; Icon: React.FC<{ className?: string }> }>
          ).map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              onMouseDown={keepFocus}
              onClick={() => setActiveTab(key)}
              className={`px-3.5 py-3.5 text-xs sm:text-sm font-bold flex items-center gap-1.5 border-b-2 transition whitespace-nowrap ${
                activeTab === key
                  ? 'border-smart-blue text-smart-blue bg-white'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="p-6">
          {feedback && (
            <div
              className={`mb-5 flex items-start gap-2.5 p-3.5 rounded-xl border text-xs font-medium ${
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

          {activeTab === 'profile' && (
            <form noValidate onSubmit={handleSaveProfile} className="max-w-xl space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Email đăng nhập</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    disabled
                    value={user.email}
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-100 text-slate-500 border border-slate-200 rounded-xl cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="profile-name" className="text-xs font-bold text-slate-700">Họ và tên *</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="profile-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    {...fieldProps('profileName')}
                    className={`w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                  />
                </div>
                {renderFieldError('profileName')}
              </div>

              <div className="space-y-1">
                <label htmlFor="profile-phone" className="text-xs font-bold text-slate-700">Số điện thoại</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="profile-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    {...fieldProps('profilePhone')}
                    placeholder="0901234567"
                    className={`w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                  />
                </div>
                {renderFieldError('profilePhone')}
              </div>

              <div
                onBlur={handleAddressBlur}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <MapPin className="w-3.5 h-3.5 text-smart-blue" />
                    Địa chỉ nhận hàng mặc định
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Tùy chọn
                  </span>
                </div>
                <DeliveryAddressFields
                  idPrefix="profile"
                  compact
                  required={false}
                  values={addressParts}
                  errors={{
                    province: errorOf('province'),
                    district: errorOf('district'),
                    street_address: errorOf('street_address'),
                  }}
                  onFieldChange={(field, value) =>
                    setAddressParts((prev) => ({ ...prev, [field]: value }))
                  }
                />
              </div>

              <button
                type="submit"
                onMouseDown={keepFocus}
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-smart-blue hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold transition shadow-sm"
              >
                {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Lưu thay đổi</span>
              </button>
            </form>
          )}

          {activeTab === 'security' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <form noValidate onSubmit={handleChangePassword} className="space-y-4">
                <h3 className="text-sm font-extrabold text-smart-navy">
                  {user.has_password === false ? 'Thiết lập mật khẩu' : 'Đổi mật khẩu tài khoản'}
                </h3>

                {user.has_password !== false && (
                  <div className="space-y-1">
                    <label htmlFor="current-password" className="text-xs font-bold text-slate-700">Mật khẩu hiện tại *</label>
                    <input
                      id="current-password"
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      {...fieldProps('currentPassword')}
                      className={`w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                    />
                    {renderFieldError('currentPassword')}
                  </div>
                )}

                <div className="space-y-1">
                  <label htmlFor="new-password" className="text-xs font-bold text-slate-700">Mật khẩu mới *</label>
                  <input
                    id="new-password"
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    {...fieldProps('newPassword')}
                    placeholder="Tối thiểu 8 ký tự (Hoa, thường, số)"
                    className={`w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                  />
                  {renderFieldError('newPassword')}
                </div>

                <div className="space-y-1">
                  <label htmlFor="confirm-password" className="text-xs font-bold text-slate-700">Xác nhận mật khẩu mới *</label>
                  <input
                    id="confirm-password"
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    {...fieldProps('confirmPassword')}
                    className={`w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                  />
                  {renderFieldError('confirmPassword')}
                </div>

                <button
                  type="submit"
                  onMouseDown={keepFocus}
                  disabled={savingPassword}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-smart-blue hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold transition"
                >
                  {savingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  <span>Cập nhật mật khẩu</span>
                </button>
              </form>

              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-5 space-y-3 self-start">
                <div className="flex items-center gap-2 text-smart-navy font-extrabold text-sm">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  <span>Bảo mật tài khoản</span>
                </div>
                <ul className="text-xs text-slate-600 space-y-2 leading-relaxed">
                  <li>• Phương thức liên kết: <strong>{user.auth_provider}</strong></li>
                  <li>• Trạng thái tài khoản: <strong className="text-emerald-600">Đang hoạt động</strong></li>
                </ul>
                <button
                  type="button"
                  onClick={handleLogoutAll}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-red-600 hover:underline"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Đăng xuất khỏi tất cả thiết bị</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-4">
              {loadingOrders ? (
                <div className="py-10 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tải lịch sử đơn hàng...</span>
                </div>
              ) : orders.length === 0 ? (
                <div className="py-12 text-center space-y-3 text-slate-500">
                  <Package className="w-10 h-10 mx-auto text-slate-300" />
                  <p className="text-sm font-semibold">Bạn chưa có đơn hàng nào tại SmartPC.</p>
                  <Link
                    to="/products"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-blue text-white text-xs font-bold hover:bg-blue-700 transition"
                  >
                    <span>Khám phá linh kiện ngay</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((ord) => {
                    const badge = getOrderStatusMeta(ord.status);
                    const paymentMeta = getPaymentStatusMeta(ord.payment_status);
                    return (
                      <div
                        key={ord.order_id}
                        className="p-4 rounded-xl border border-slate-200 hover:border-blue-200 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-xs text-smart-navy">
                              #{ord.order_code || ord.order_id}
                            </span>
                            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badge.badgeClass}`}>
                              {badge.label}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              • {getPaymentMethodLabel(ord.payment_method)} ({paymentMeta.label})
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            Giao tới: {ord.shipping_address} • {ord.phone}
                          </p>
                          {(ord.shipping_carrier || ord.tracking_code) && (
                            <p className="text-xs text-slate-700 font-mono">
                              Vận chuyển: {[ord.shipping_carrier, ord.tracking_code].filter(Boolean).join(' — ')}
                            </p>
                          )}
                          {ord.status === 'CANCELLED' && ord.cancel_reason && (
                            <p className="text-xs text-smart-red">
                              Lý do hủy: {ord.cancel_reason}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-400">
                            {ord.item_count} sản phẩm • Đặt lúc {ord.created_at?.replace('T', ' ')}
                          </p>
                        </div>

                        <div className="text-left sm:text-right space-y-1.5">
                          <div>
                            <span className="text-xs text-slate-500 block">Tổng thanh toán</span>
                            <span className="text-base font-black text-smart-red">
                              {Number(ord.total_amount || 0).toLocaleString('vi-VN')} ₫
                            </span>
                          </div>
                          <Link
                            to={`/orders/${ord.order_id}/confirmation`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-smart-blue hover:underline"
                          >
                            <span>Xem chi tiết</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'loyalty' && <LoyaltyPointsTab />}
          {activeTab === 'bookmarks' && <BookmarksTab />}
          {activeTab === 'watch-history' && <WatchHistoryTab />}
          {activeTab === 'for-you' && <ForYouRecommendationsTab />}
        </div>
      </div>
    </div>
  );
}
