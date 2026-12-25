import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  User,
  Phone,
  MapPin,
  ShieldCheck,
  Cpu,
  Layers,
  Wrench,
  AlertCircle,
  Loader2,
  LogIn,
  UserPlus,
} from 'lucide-react';
import { useAuthStore } from '../../../stores/useAuthStore';
import { extractErrorMessage } from '../../../services/authService';
import { ForgotPasswordModal } from '../components/ForgotPasswordModal';
import { RegisterOtpStep } from '../components/RegisterOtpStep';
import type { RegistrationPending } from '../types/auth.types';
import { DeliveryAddressFields } from '@/components/DeliveryAddressFields';
import {
  formatDeliveryAddress,
  validateDeliveryAddress,
  type DeliveryAddressParts,
} from '@/utils/vietnamAddress';
import {
  validateConfirmPassword,
  validateEmail,
  validateName,
  validateNewPassword,
  validateOptionalPhone,
} from '@/utils/authValidation';

const LOGIN_FIELDS = ['loginEmail', 'loginPassword'] as const;
const REGISTER_FIELDS = [
  'regName',
  'regEmail',
  'regPhone',
  'regPassword',
  'regConfirmPassword',
] as const;
type FieldName =
  | (typeof LOGIN_FIELDS)[number]
  | (typeof REGISTER_FIELDS)[number];

const INVALID_INPUT_CLASS =
  'aria-[invalid=true]:border-smart-red aria-[invalid=true]:bg-red-50/40';

// Tên đăng nhập tắt cho tài khoản demo trong scripts/seed-demo-users.sql.
const resolveLoginEmail = (value: string) =>
  value.trim().toLowerCase() === 'admin' ? 'admin@demo.smartpc.vn' : value.trim();

// Giữ focus khi nhấn chuột: nếu ô nhập blur lúc này, dòng lỗi hiện ra đẩy nút đi và làm hụt click.
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

export function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirectParam = searchParams.get('redirect');

  const { login, register, isAuthenticated, user, isLoading } = useAuthStore();

  const [activeTab, setActiveTab] = useState<'login' | 'register'>(
    location.pathname === '/register' ? 'register' : 'login'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showForgotModal, setShowForgotModal] = useState(false);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAddress, setRegAddress] = useState<DeliveryAddressParts>({
    province: '',
    district: '',
    street_address: '',
  });
  const [regAddressErrors, setRegAddressErrors] = useState<
    Partial<Record<keyof DeliveryAddressParts, string>>
  >({});
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPwd, setShowRegPwd] = useState(false);
  const [pendingRegistration, setPendingRegistration] = useState<RegistrationPending | null>(null);

  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const fieldErrors: Record<FieldName, string | undefined> = {
    loginEmail: validateEmail(resolveLoginEmail(loginEmail)),
    loginPassword: loginPassword.trim() ? undefined : 'Mật khẩu không được để trống',
    regName: validateName(regName),
    regEmail: validateEmail(regEmail),
    regPhone: validateOptionalPhone(regPhone),
    regPassword: validateNewPassword(regPassword),
    regConfirmPassword: validateConfirmPassword(regPassword, regConfirmPassword),
  };

  const fieldProps = (field: FieldName) => {
    const invalid = Boolean(touched[field] && fieldErrors[field]);
    return {
      name: field,
      onBlur: () => setTouched((prev) => ({ ...prev, [field]: true })),
      'aria-invalid': invalid,
      'aria-describedby': invalid ? `${field}-error` : undefined,
    };
  };

  const renderFieldError = (field: FieldName) =>
    touched[field] && fieldErrors[field] ? (
      <p
        id={`${field}-error`}
        role="alert"
        className="text-xs font-semibold text-smart-red"
      >
        {fieldErrors[field]}
      </p>
    ) : null;

  const revealFieldErrors = (
    form: HTMLFormElement,
    fields: readonly FieldName[]
  ): boolean => {
    setTouched(Object.fromEntries(fields.map((f) => [f, true])));
    const firstInvalid = fields.find((f) => fieldErrors[f]);
    if (!firstInvalid) return false;
    form.querySelector<HTMLInputElement>(`[name="${firstInvalid}"]`)?.focus();
    return true;
  };

  const handleRegAddressBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setRegAddressErrors(validateDeliveryAddress(regAddress, { required: false }));
  };

  const handleRegAddressChange = (
    field: keyof DeliveryAddressParts,
    value: string
  ) => {
    setRegAddress((prev) => ({ ...prev, [field]: value }));
    setRegAddressErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  useEffect(() => {
    setActiveTab(location.pathname === '/register' ? 'register' : 'login');
    setErrorMsg(null);
    setRegAddressErrors({});
    setPendingRegistration(null);
  }, [location.pathname]);

  useEffect(() => {
    setTouched({});
  }, [activeTab]);

  useEffect(() => {
    if (isAuthenticated && user) {
      if (redirectParam) {
        navigate(redirectParam, { replace: true });
      } else {
        navigate(user.role === 'ADMIN' ? '/admin/products' : '/', { replace: true });
      }
    }
  }, [isAuthenticated, user, redirectParam, navigate]);

  const handleLoginSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    if (revealFieldErrors(e.currentTarget, LOGIN_FIELDS)) return;
    try {
      const auth = await login({
        email: resolveLoginEmail(loginEmail),
        password: loginPassword,
        remember_me: rememberMe,
      });
      if (redirectParam) {
        navigate(redirectParam, { replace: true });
      } else {
        navigate(auth.redirect_to || (auth.user.role === 'ADMIN' ? '/admin/products' : '/'), { replace: true });
      }
    } catch (err) {
      setErrorMsg(extractErrorMessage(err, 'Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.'));
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    const addressValidationErrors = validateDeliveryAddress(regAddress, {
      required: false,
    });
    setRegAddressErrors(addressValidationErrors);
    const hasFieldErrors = revealFieldErrors(e.currentTarget, REGISTER_FIELDS);
    if (hasFieldErrors || Object.keys(addressValidationErrors).length > 0) return;
    try {
      const pending = await register({
        name: regName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        confirm_password: regConfirmPassword,
        phone: regPhone.trim() || undefined,
        address: formatDeliveryAddress(regAddress),
      });
      setPendingRegistration(pending);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err, 'Đăng ký tài khoản thất bại'));
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-12">
      <div className="bg-white rounded-2xl shadow-ink-xs border border-slate-900/[0.08] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* LEFT COLUMN: Rich Hardware Showcase & Website Introduction */}
        <div className="lg:col-span-6 relative overflow-hidden bg-[#0F172A] text-white p-7 sm:p-10 flex flex-col justify-between gap-8">
          {/* Layered Ambient Color Accents & Subtle Engineering Grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#1A44D8]/40 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 -left-20 w-72 h-72 rounded-full bg-cyan-500/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.06]"
            style={{
              backgroundImage:
                'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
              backgroundSize: '32px 32px',
            }}
          />

          <div className="relative z-10 space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/30 text-sky-300 text-xs font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>Giới thiệu về SmartPC</span>
              </div>
              <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-white leading-[1.2]">
                Nền tảng linh kiện máy tính &amp;{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-300 via-cyan-300 to-blue-400">
                  xây dựng cấu hình PC
                </span>
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                SmartPC giúp người dùng tìm kiếm linh kiện chính hãng, kiểm tra tương thích phần cứng tự động và lên cấu hình phù hợp nhu cầu sử dụng trước khi đặt mua.
              </p>
            </div>

            {/* Platform Highlights Cards */}
            <div className="space-y-3">
              <div className="group bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] hover:border-sky-400/40 rounded-xl p-4 flex items-start gap-3.5 transition-colors duration-150 ease-smooth backdrop-blur-xs">
                <div className="w-9 h-9 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center flex-shrink-0 text-sky-300">
                  <Layers className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-medium text-white">Kho linh kiện chuẩn hóa thông số</h2>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded-[6px] bg-sky-500/15 text-sky-300 border border-sky-400/25 flex-shrink-0">
                      11+ nhóm
                    </span>
                  </div>
                  <p className="text-xs text-slate-300/90 leading-relaxed mt-1">
                    Đầy đủ CPU, VGA, Mainboard, RAM, SSD, nguồn, vỏ case và ngoại vi kèm bộ lọc thông số kỹ thuật chi tiết.
                  </p>
                </div>
              </div>

              <div className="group bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] hover:border-emerald-400/40 rounded-xl p-4 flex items-start gap-3.5 transition-colors duration-150 ease-smooth backdrop-blur-xs">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center flex-shrink-0 text-emerald-300">
                  <Cpu className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-medium text-white">Kiểm tra tương thích tự động</h2>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded-[6px] bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 flex-shrink-0">
                      &lt; 2 ms
                    </span>
                  </div>
                  <p className="text-xs text-slate-300/90 leading-relaxed mt-1">
                    Đối soát Socket CPU, chuẩn RAM, kích thước VGA và công suất nguồn PSU ngay khi bạn ghép cấu hình.
                  </p>
                </div>
              </div>

              <div className="group bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] hover:border-amber-400/40 rounded-xl p-4 flex items-start gap-3.5 transition-colors duration-150 ease-smooth backdrop-blur-xs">
                <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/30 flex items-center justify-center flex-shrink-0 text-amber-300">
                  <Wrench className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-medium text-white">Tư vấn cấu hình &amp; quản lý đơn hàng</h2>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded-[6px] bg-amber-500/15 text-amber-300 border border-amber-400/25 flex-shrink-0">
                      AI + Profile
                    </span>
                  </div>
                  <p className="text-xs text-slate-300/90 leading-relaxed mt-1">
                    Hỗ trợ gợi ý linh kiện theo ngân sách, lưu cấu hình PC cá nhân và theo dõi trạng thái đơn hàng trực tuyến.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom trust strip */}
          <div className="relative z-10 pt-4 border-t border-white/10 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" strokeWidth={1.75} />
              Bảo hành chính hãng 36T
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-sky-300">Giao nhanh nội thành 2H</span>
            <span className="text-slate-600">·</span>
            <span>Hỗ trợ lắp ráp miễn phí</span>
          </div>
        </div>

        {/* RIGHT COLUMN: Clean White Auth Forms */}
        <div className="lg:col-span-6 bg-white p-7 sm:p-10 flex flex-col justify-center">
          {/* Tabs */}
          {!pendingRegistration && (
            <div className="flex border-b border-slate-900/[0.08] mb-6">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('login');
                  setErrorMsg(null);
                  setRegAddressErrors({});
                }}
                className={`flex-1 pb-3 text-sm font-medium flex items-center justify-center gap-2 border-b-2 transition-colors duration-150 ease-smooth ${
                  activeTab === 'login'
                    ? 'border-smart-blue text-smart-blue'
                    : 'border-transparent text-ink-muted hover:text-ink-primary'
                }`}
              >
                <LogIn className="w-4 h-4" strokeWidth={1.5} />
                <span>Đăng nhập</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('register');
                  setErrorMsg(null);
                  setRegAddressErrors({});
                }}
                className={`flex-1 pb-3 text-sm font-medium flex items-center justify-center gap-2 border-b-2 transition-colors duration-150 ease-smooth ${
                  activeTab === 'register'
                    ? 'border-smart-blue text-smart-blue'
                    : 'border-transparent text-ink-muted hover:text-ink-primary'
                }`}
              >
                <UserPlus className="w-4 h-4" strokeWidth={1.5} />
                <span>Đăng ký mới</span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 flex items-start gap-2.5 p-3 rounded-[10px] bg-red-50 border border-red-200 text-smart-red text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" strokeWidth={1.5} />
              <span>{errorMsg}</span>
            </div>
          )}

          {pendingRegistration ? (
            <RegisterOtpStep
              pending={pendingRegistration}
              onBack={(message) => {
                setPendingRegistration(null);
                setErrorMsg(message ?? null);
              }}
              onVerified={(auth) =>
                navigate(redirectParam || auth.redirect_to || '/', { replace: true })
              }
            />
          ) : activeTab === 'login' ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-medium text-ink-primary">Đăng nhập tài khoản</h2>
                <p className="text-xs text-ink-muted mt-1">
                  Theo dõi đơn hàng, quản lý cấu hình PC và lịch sử mua linh kiện.
                </p>
              </div>

              <form noValidate onSubmit={handleLoginSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-secondary">Email</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      {...fieldProps('loginEmail')}
                      placeholder="ten@smartpc.vn"
                      className={`w-full h-10 pl-10 pr-4 text-sm bg-ink-bg focus:bg-white border border-slate-900/[0.1] rounded-[10px] focus:border-smart-blue focus:outline-none transition-colors duration-150 ease-smooth ${INVALID_INPUT_CLASS}`}
                    />
                  </div>
                  {renderFieldError('loginEmail')}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-secondary">Mật khẩu</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                    <input
                      type={showLoginPwd ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      {...fieldProps('loginPassword')}
                      placeholder="Nhập mật khẩu"
                      className={`w-full h-10 pl-10 pr-10 text-sm bg-ink-bg focus:bg-white border border-slate-900/[0.1] rounded-[10px] focus:border-smart-blue focus:outline-none transition-colors duration-150 ease-smooth ${INVALID_INPUT_CLASS}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPwd(!showLoginPwd)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
                    >
                      {showLoginPwd ? <EyeOff className="w-4 h-4" strokeWidth={1.5} /> : <Eye className="w-4 h-4" strokeWidth={1.5} />}
                    </button>
                  </div>
                  {renderFieldError('loginPassword')}
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-ink-secondary select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-smart-blue focus:ring-smart-blue"
                    />
                    <span>Ghi nhớ đăng nhập (30 ngày)</span>
                  </label>
                  <button
                    type="button"
                    onMouseDown={keepFocus}
                    onClick={() => setShowForgotModal(true)}
                    className="font-medium text-smart-blue hover:underline"
                  >
                    Quên mật khẩu?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-11 bg-smart-blue hover:bg-smart-blue-hover active:scale-[0.98] disabled:opacity-50 text-white font-medium text-sm rounded-[10px] transition-[background-color,transform] duration-150 ease-smooth flex items-center justify-center gap-2"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} /> : <Lock className="w-4 h-4" strokeWidth={1.5} />}
                  <span>Đăng nhập</span>
                </button>
              </form>

              <p className="text-center text-xs text-ink-muted pt-1">
                Chưa có tài khoản?{' '}
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => {
                    setActiveTab('register');
                    setErrorMsg(null);
                  }}
                  className="font-medium text-smart-blue hover:underline"
                >
                  Đăng ký tài khoản mới
                </button>
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-medium text-ink-primary">Tạo tài khoản SmartPC</h2>
                <p className="text-xs text-ink-muted mt-1">
                  Lưu cấu hình PC theo tài khoản, kiểm tra tương thích phần cứng và đặt hàng.
                </p>
              </div>

              <form noValidate onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Họ và tên *</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      {...fieldProps('regName')}
                      placeholder="Nguyễn Văn A"
                      className={`w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                    />
                  </div>
                  {renderFieldError('regName')}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">Email *</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        {...fieldProps('regEmail')}
                        placeholder="email@smartpc.vn"
                        className={`w-full pl-10 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                      />
                    </div>
                    {renderFieldError('regEmail')}
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">Số điện thoại</label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        {...fieldProps('regPhone')}
                        placeholder="0901234567"
                        className={`w-full pl-10 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                      />
                    </div>
                    {renderFieldError('regPhone')}
                  </div>
                </div>

                <div
                  onBlur={handleRegAddressBlur}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <MapPin className="w-3.5 h-3.5 text-smart-blue" />
                      Địa chỉ giao hàng
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Tùy chọn — đồng bộ tự động khi thanh toán
                    </span>
                  </div>
                  <DeliveryAddressFields
                    idPrefix="register"
                    compact
                    required={false}
                    values={regAddress}
                    errors={regAddressErrors}
                    onFieldChange={handleRegAddressChange}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">Mật khẩu *</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showRegPwd ? 'text' : 'password'}
                        required
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        {...fieldProps('regPassword')}
                        placeholder=">=8 ký tự, Hoa, thường, số"
                        className={`w-full pl-10 pr-9 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPwd(!showRegPwd)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showRegPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {renderFieldError('regPassword')}
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">Xác nhận mật khẩu *</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showRegPwd ? 'text' : 'password'}
                        required
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        {...fieldProps('regConfirmPassword')}
                        placeholder="Nhập lại mật khẩu"
                        className={`w-full pl-10 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                      />
                    </div>
                    {renderFieldError('regConfirmPassword')}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-smart-blue hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm py-3 rounded-xl transition shadow-md shadow-blue-500/20 flex items-center justify-center gap-2"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  <span>ĐĂNG KÝ TÀI KHOẢN MỚI</span>
                </button>
              </form>

              <p className="text-center text-xs text-slate-500 pt-1">
                Đã có tài khoản SmartPC?{' '}
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => {
                    setActiveTab('login');
                    setErrorMsg(null);
                  }}
                  className="font-bold text-smart-blue hover:underline"
                >
                  Đăng nhập ngay
                </button>
              </p>
            </div>
          )}
        </div>
      </div>

      <ForgotPasswordModal
        isOpen={showForgotModal}
        initialEmail={loginEmail}
        onClose={() => setShowForgotModal(false)}
        onSuccessReset={(resetEmail) => {
          setLoginEmail(resetEmail);
          setLoginPassword('');
          setTouched({});
        }}
      />
    </div>
  );
}
