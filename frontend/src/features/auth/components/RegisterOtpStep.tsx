import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { useAuthStore } from '../../../stores/useAuthStore';
import { extractErrorMessage } from '../../../services/authService';
import type { AuthResponse, RegistrationPending } from '../types/auth.types';
import { EMPTY_OTP, OtpCodeInput } from './OtpCodeInput';

interface RegisterOtpStepProps {
  pending: RegistrationPending;
  onBack: (errorMessage?: string) => void;
  onVerified: (auth: AuthResponse) => void;
}

// Các lỗi khiến mã hiện tại không còn dùng được: phải quay về form đăng ký.
const RESTART_ERROR_CODES = ['AUTH_REGISTRATION_NOT_FOUND', 'AUTH_EMAIL_ALREADY_EXISTS'];

function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return email;
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`;
}

const resendTimeOf = (pending: RegistrationPending) =>
  Date.now() + pending.resend_after_seconds * 1000;

export const RegisterOtpStep: React.FC<RegisterOtpStepProps> = ({ pending, onBack, onVerified }) => {
  const { verifyRegistration, resendRegistrationOtp } = useAuthStore();
  const [current, setCurrent] = useState(pending);
  const [digits, setDigits] = useState(EMPTY_OTP);
  const [resendAt, setResendAt] = useState(() => resendTimeOf(pending));
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<'verify' | 'resend' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const firstInputRef = useRef<HTMLInputElement | null>(null);

  const code = digits.join('');
  const secondsLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const isCoolingDown = secondsLeft > 0;

  useEffect(() => {
    firstInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!isCoolingDown) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isCoolingDown]);

  const resetCode = () => {
    setDigits(EMPTY_OTP);
    firstInputRef.current?.focus();
  };

  const handleFailure = (err: any, fallback: string) => {
    const message = extractErrorMessage(err, fallback);
    if (RESTART_ERROR_CODES.includes(err?.response?.data?.error_code)) {
      onBack(message);
      return;
    }
    setErrorMsg(message);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== EMPTY_OTP.length || busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy('verify');
    try {
      onVerified(await verifyRegistration(current.registration_id, code));
    } catch (err) {
      handleFailure(err, 'Không thể xác thực mã OTP');
      resetCode();
    } finally {
      setBusy(null);
    }
  };

  const handleResend = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy('resend');
    try {
      const next = await resendRegistrationOtp(current.registration_id);
      setCurrent(next);
      setResendAt(resendTimeOf(next));
      setNow(Date.now());
      setInfoMsg('Mã mới đã được gửi. Mã cũ không còn hiệu lực.');
      resetCode();
    } catch (err) {
      handleFailure(err, 'Không thể gửi lại mã OTP');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => onBack()}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-smart-blue transition-colors"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
        Quay lại sửa thông tin
      </button>

      <div>
        <div className="w-11 h-11 mb-3 rounded-xl bg-blue-50 border border-blue-100 text-smart-blue flex items-center justify-center">
          <MailCheck className="w-5 h-5" strokeWidth={1.5} />
        </div>
        <h2 className="text-xl font-medium text-ink-primary">Xác thực email</h2>
        <p className="text-sm text-ink-muted mt-1">
          {current.offline_otp ? 'Nhập mã 6 số để hoàn tất đăng ký ' : 'Mã 6 số đã gửi tới '}
          <strong className="font-semibold text-ink-primary">{maskEmail(current.email)}</strong>
        </p>
      </div>

      {current.offline_otp && (
        <div className="p-3 rounded-[10px] bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <span className="font-semibold">Demo offline:</span> không gửi được email, mã của bạn là{' '}
          <span className="font-mono font-bold text-sm">{current.offline_otp}</span>
        </div>
      )}

      <form noValidate onSubmit={handleVerify} className="space-y-4">
        <div className="space-y-2">
          <OtpCodeInput
            digits={digits}
            onChange={(next) => {
              setDigits(next);
              setErrorMsg(null);
            }}
            invalid={Boolean(errorMsg)}
            readOnly={busy === 'verify'}
            describedBy="register-otp-status"
            firstInputRef={firstInputRef}
          />
          <div id="register-otp-status" className="text-xs">
            {errorMsg ? (
              <p role="alert" className="flex items-start gap-1.5 font-semibold text-smart-red">
                <AlertCircle className="w-4 h-4 flex-shrink-0" strokeWidth={1.5} />
                {errorMsg}
              </p>
            ) : infoMsg ? (
              <p role="status" className="flex items-start gap-1.5 font-medium text-emerald-700">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" strokeWidth={1.5} />
                {infoMsg}
              </p>
            ) : (
              <p className="text-ink-muted">
                Mã có hiệu lực trong {Math.round(current.expires_in_seconds / 60)} phút
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleResend}
          disabled={isCoolingDown || busy !== null}
          className="text-xs font-bold text-smart-blue hover:underline disabled:text-ink-muted disabled:no-underline disabled:cursor-not-allowed"
        >
          {isCoolingDown ? `Gửi lại mã (${secondsLeft}s)` : 'Gửi lại mã'}
        </button>

        <button
          type="submit"
          disabled={code.length !== EMPTY_OTP.length || busy !== null}
          className="w-full bg-smart-blue hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm py-3 rounded-xl transition shadow-md shadow-blue-500/20 flex items-center justify-center gap-2"
        >
          {busy === 'verify' && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>Xác nhận</span>
        </button>
      </form>
    </div>
  );
};
