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
