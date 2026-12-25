import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useAuthStore } from '@/stores/useAuthStore';
import type { RegistrationPending } from '../types/auth.types';
import { RegisterOtpStep } from './RegisterOtpStep';

const PENDING: RegistrationPending = {
  registration_id: 'reg-1',
  email: 'mock.user@gmail.com',
  expires_in_seconds: 300,
  resend_after_seconds: 60,
};

const { verifyRegistration, resendRegistrationOtp } = useAuthStore.getState();
const box = (n: number) => screen.getByLabelText(`Chữ số thứ ${n}`);
const enterCode = (value: string) =>
  fireEvent.paste(box(1), { clipboardData: { getData: () => value } });
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function renderStep(pending = PENDING) {
  const onBack = vi.fn();
  const onVerified = vi.fn();
  render(<RegisterOtpStep pending={pending} onBack={onBack} onVerified={onVerified} />);
  return { onBack, onVerified };
}

describe('TC-AUTH-25: RegisterOtpStep', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    useAuthStore.setState({ verifyRegistration, resendRegistrationOtp });
  });

  it('focus ô đầu, che email và chỉ bật Xác nhận khi đủ 6 số', () => {
    renderStep();
    expect(box(1)).toHaveFocus();
    expect(screen.getByText('mo***@gmail.com')).toBeInTheDocument();
    expect(screen.getByText('Mã có hiệu lực trong 5 phút')).toBeInTheDocument();
    expect(screen.queryByText(/Demo offline/)).not.toBeInTheDocument();

    const submit = screen.getByRole('button', { name: 'Xác nhận' });
    expect(submit).toBeDisabled();
    enterCode('482917');
    expect(submit).toBeEnabled();
  });

  it('sai mã: hiện lý do, xóa 6 ô và focus lại ô đầu', async () => {
    useAuthStore.setState({
      verifyRegistration: vi.fn().mockRejectedValue({
        response: {
          data: { error_code: 'AUTH_REGISTER_OTP_INVALID', message: 'Mã OTP không chính xác. Bạn còn 4 lần thử' },
        },
      }),
    });
    const { onBack, onVerified } = renderStep();
    enterCode('000000');
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await advance(0);

    expect(screen.getByRole('alert')).toHaveTextContent('Bạn còn 4 lần thử');
    expect(box(1)).toHaveValue('');
    expect(box(1)).toHaveFocus();
    expect(box(1)).toHaveAttribute('aria-invalid', 'true');
    expect(onBack).not.toHaveBeenCalled();
    expect(onVerified).not.toHaveBeenCalled();
  });

  it('khóa nút gửi lại 60 giây, gửi xong thì đếm lại', async () => {
    const resendMock = vi.fn().mockResolvedValue(PENDING);
    useAuthStore.setState({ resendRegistrationOtp: resendMock });
    renderStep();

    expect(screen.getByRole('button', { name: 'Gửi lại mã (60s)' })).toBeDisabled();
    await advance(59_000);
    expect(screen.getByRole('button', { name: 'Gửi lại mã (1s)' })).toBeDisabled();
    await advance(1_000);

    enterCode('123');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi lại mã' }));
    await advance(0);

    expect(resendMock).toHaveBeenCalledWith('reg-1');
    expect(box(1)).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent('Mã mới đã được gửi');
    expect(screen.getByRole('button', { name: 'Gửi lại mã (60s)' })).toBeDisabled();
  });
});

describe('TC-AUTH-26: RegisterOtpStep ở chế độ demo offline', () => {
  it('hiện mã kèm nhãn Demo offline và không nói là đã gửi email', () => {
    renderStep({ ...PENDING, offline_otp: '482917' });
    expect(screen.getByText('Demo offline:')).toBeInTheDocument();
    expect(screen.getByText('482917')).toBeInTheDocument();
    expect(screen.queryByText(/đã gửi tới/)).not.toBeInTheDocument();
  });
});
