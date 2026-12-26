import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { authService } from '../../../services/authService';
import { ForgotPasswordModal } from './ForgotPasswordModal';

function submitEmailFailingWith(errorCode: string, message: string) {
  vi.spyOn(authService, 'forgotPassword').mockRejectedValue({
    response: { data: { error_code: errorCode, message } },
  });
  render(<ForgotPasswordModal isOpen initialEmail="user@smartpc.vn" onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Gửi mã xác nhận OTP' }));
}

describe('TC-AUTH-31: ForgotPasswordModal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('vừa gửi mã xong: cho nhập mã luôn và báo số giây phải chờ', async () => {
    const message = 'Mã vừa được gửi tới email này. Vui lòng đợi 42 giây để yêu cầu mã mới';
    submitEmailFailingWith('AUTH_OTP_RESEND_TOO_SOON', message);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Nhập 6 số OTP')).toBeInTheDocument();
  });

  it('gửi email lỗi: ở lại bước nhập email và hiện lỗi', async () => {
    const message = 'Không gửi được email chứa mã OTP. Vui lòng thử lại sau';
    submitEmailFailingWith('AUTH_OTP_SEND_FAILED', message);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Nhập 6 số OTP')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gửi mã xác nhận OTP' })).toBeEnabled();
  });
});

describe('TC-UI-02: ForgotPasswordModal báo lỗi khi rời ô', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const leave = (input: HTMLElement, value: string) => {
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  };

  it('email sai: báo dưới ô, bấm gửi không gọi API', () => {
    const forgotPassword = vi.spyOn(authService, 'forgotPassword');
    const { container } = render(<ForgotPasswordModal isOpen onClose={vi.fn()} />);
    const email = container.querySelector<HTMLInputElement>('[name="resetEmail"]')!;

    fireEvent.change(email, { target: { value: 'abc' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(email);
    expect(screen.getByRole('alert')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Gửi mã xác nhận OTP' }));
    expect(forgotPassword).not.toHaveBeenCalled();
    expect(email).toHaveFocus();
  });

  it('OTP, mật khẩu mới, xác nhận: mỗi ô báo lỗi riêng, sửa đúng thì hết', async () => {
    vi.spyOn(authService, 'forgotPassword').mockRejectedValue({
      response: { data: { error_code: 'AUTH_OTP_RESEND_TOO_SOON', message: 'Đợi 42 giây' } },
    });
    const resetPassword = vi.spyOn(authService, 'resetPassword');
    const { container } = render(
      <ForgotPasswordModal isOpen initialEmail="user@smartpc.vn" onClose={vi.fn()} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Gửi mã xác nhận OTP' }));
    await screen.findByText('Đợi 42 giây');
    const field = (name: string) => container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;

    leave(field('resetOtp'), '12');
    leave(field('resetPassword'), 'abc');
    leave(field('resetConfirmPassword'), 'khac');
    expect(screen.getAllByRole('alert')).toHaveLength(3);

    fireEvent.submit(field('resetOtp').form!);
    expect(resetPassword).not.toHaveBeenCalled();
    expect(field('resetOtp')).toHaveFocus();

    fireEvent.change(field('resetOtp'), { target: { value: '123456' } });
    fireEvent.change(field('resetPassword'), { target: { value: 'SmartPC@2026' } });
    fireEvent.change(field('resetConfirmPassword'), { target: { value: 'SmartPC@2026' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
