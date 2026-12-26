import React, { useState } from 'react';
import { X, Mail, KeyRound, Lock, Eye, EyeOff, CheckCircle2, AlertCircle, Loader2, Sparkles } from 'lucide-react';
import { FieldError } from '@/components/FieldError';
import { INVALID_INPUT_CLASS, keepFocus, useFieldErrors } from '@/hooks/useFieldErrors';
import {
  validateConfirmPassword,
  validateEmail,
  validateNewPassword,
  validateOtpCode,
} from '@/utils/authValidation';
import { authService, extractErrorMessage } from '../../../services/authService';

const EMAIL_FIELDS = ['resetEmail'] as const;
const RESET_FIELDS = ['resetOtp', 'resetPassword', 'resetConfirmPassword'] as const;
type FieldName = (typeof EMAIL_FIELDS)[number] | (typeof RESET_FIELDS)[number];

interface ForgotPasswordModalProps {
  isOpen: boolean;
  initialEmail?: string;
  onClose: () => void;
  onSuccessReset?: (email: string) => void;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  initialEmail = '',
  onClose,
  onSuccessReset,
}) => {
  const [step, setStep] = useState<'EMAIL' | 'OTP' | 'DONE'>('EMAIL');
  const [email, setEmail] = useState(initialEmail);
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const { errorOf, fieldProps, revealAll, reset } = useFieldErrors<FieldName>({
    resetEmail: validateEmail(email),
    resetOtp: validateOtpCode(otpCode),
    resetPassword: validateNewPassword(newPassword),
    resetConfirmPassword: validateConfirmPassword(newPassword, confirmPassword),
  });

  const renderFieldError = (field: FieldName) => (
    <FieldError field={field} message={errorOf(field)} />
  );

  if (!isOpen) return null;

  const handleSendOtp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (revealAll(e.currentTarget, EMAIL_FIELDS)) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setIsSubmitting(true);
    try {
      const res = await authService.forgotPassword(email.trim());
      setInfoMsg(res.data?.message || res.message);
      setDevOtpPreview(res.data?.dev_otp_preview || null);
      setStep('OTP');
    } catch (err: any) {
      setErrorMsg(extractErrorMessage(err, 'Không thể gửi mã OTP khôi phục mật khẩu'));
      // Mã vừa gửi vẫn dùng được, nên cho nhập luôn thay vì bắt chờ ở bước này.
      if (err?.response?.data?.error_code === 'AUTH_OTP_RESEND_TOO_SOON') setStep('OTP');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (revealAll(e.currentTarget, RESET_FIELDS)) return;
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await authService.resetPassword({
        email: email.trim(),
        otp_code: otpCode.trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setStep('DONE');
      onSuccessReset?.(email.trim());
    } catch (err) {
      setErrorMsg(extractErrorMessage(err, 'Không thể đặt lại mật khẩu'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setStep('EMAIL');
    setOtpCode('');
    setNewPassword('');
    setConfirmPassword('');
    setErrorMsg(null);
    setInfoMsg(null);
    setDevOtpPreview(null);
    reset();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="bg-smart-navy text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-smart-cyan" />
            <h3 className="font-bold text-base">Khôi phục mật khẩu SmartPC</h3>
          </div>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={handleClose}
            className="text-slate-300 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && step === 'OTP' && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs space-y-1.5">
              <p className="font-semibold">{infoMsg}</p>
              {devOtpPreview && (
                <div className="flex items-center justify-between bg-white px-3 py-1.5 rounded-lg border border-blue-200">
                  <span className="flex items-center gap-1 text-slate-600">
                    <Sparkles className="w-3.5 h-3.5 text-smart-blue" />
                    Mã OTP (Dev/Demo):
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpCode(devOtpPreview)}
                    className="font-mono font-black text-smart-blue text-sm hover:underline"
                    title="Nhấn để điền nhanh OTP"
                  >
                    {devOtpPreview}
                  </button>
                </div>
              )}
            </div>
          )}

          {step === 'EMAIL' && (
            <form noValidate onSubmit={handleSendOtp} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Nhập địa chỉ email đã đăng ký tài khoản SmartPC. Hệ thống sẽ gửi mã OTP gồm 6 chữ số (có hiệu lực 15 phút) để xác thực và đặt lại mật khẩu.
              </p>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Email tài khoản</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    {...fieldProps('resetEmail')}
                    placeholder="user@smartpc.vn"
                    className={`w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                  />
                </div>
                {renderFieldError('resetEmail')}
              </div>

              <button
                type="submit"
                onMouseDown={keepFocus}
                disabled={isSubmitting}
                className="w-full bg-smart-blue hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm py-2.5 rounded-xl transition flex items-center justify-center gap-2"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Gửi mã xác nhận OTP</span>
              </button>
            </form>
          )}

          {step === 'OTP' && (
            <form noValidate onSubmit={handleResetPassword} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Mã xác nhận OTP (6 chữ số)</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  {...fieldProps('resetOtp')}
                  placeholder="Nhập 6 số OTP"
                  className={`w-full px-4 py-2.5 text-sm font-mono tracking-widest border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                />
                {renderFieldError('resetOtp')}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Mật khẩu mới</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    {...fieldProps('resetPassword')}
                    placeholder="Tối thiểu 8 ký tự (Hoa, thường, số)"
                    className={`w-full pl-10 pr-10 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                  />
                  <button
                    type="button"
                    onMouseDown={keepFocus}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {renderFieldError('resetPassword')}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Xác nhận mật khẩu mới</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    {...fieldProps('resetConfirmPassword')}
                    placeholder="Nhập lại mật khẩu mới"
                    className={`w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none ${INVALID_INPUT_CLASS}`}
                  />
                </div>
                {renderFieldError('resetConfirmPassword')}
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => setStep('EMAIL')}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  onMouseDown={keepFocus}
                  disabled={isSubmitting}
                  className="flex-1 bg-smart-blue hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm py-2.5 rounded-xl transition flex items-center justify-center gap-2"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Xác nhận đặt lại mật khẩu</span>
                </button>
              </div>
            </form>
          )}

          {step === 'DONE' && (
            <div className="text-center space-y-4 py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h4 className="font-extrabold text-base text-smart-navy">Đổi mật khẩu thành công!</h4>
                <p className="text-xs text-slate-600">
                  Mật khẩu tài khoản <strong>{email}</strong> đã được cập nhật và mở khóa bảo mật. Bạn có thể đăng nhập ngay bây giờ.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="w-full bg-smart-blue hover:bg-blue-700 text-white font-bold text-sm py-2.5 rounded-xl transition"
              >
                Quay về Đăng nhập
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
