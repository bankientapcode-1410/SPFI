import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/useAuthStore';
import { userService } from '@/services/userService';
import type { UserProfile } from '../types/auth.types';
import { AccountProfilePage } from './AccountProfilePage';

const PHONE_ERROR = 'Số điện thoại không hợp lệ (VD: 0988123456)';
const initialState = useAuthStore.getState();
const updateProfile = vi.fn();

const phoneInput = () => screen.getByLabelText('Số điện thoại');
const typePhone = (value: string) => fireEvent.change(phoneInput(), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

describe('TC-AUTH-34: Số điện thoại trên trang hồ sơ', () => {
  beforeEach(() => {
    updateProfile.mockReset().mockResolvedValue(undefined);
    useAuthStore.setState({
      user: { user_id: 'u-1', name: 'An', email: 'an@gmail.com', role: 'USER' } as UserProfile,
      isAuthenticated: true,
      refreshProfile: vi.fn(),
      updateProfile,
    });
    render(
      <MemoryRouter initialEntries={['/account']}>
        <AccountProfilePage />
      </MemoryRouter>
    );
  });

  afterEach(() => {
    useAuthStore.setState(initialState, true);
  });

  it('báo lỗi khi rời ô, không lưu số sai, sửa đúng thì hết lỗi và gửi số đã bỏ khoảng trắng', async () => {
    typePhone('0123456789');
    expect(screen.queryByText(PHONE_ERROR)).not.toBeInTheDocument();
    fireEvent.blur(phoneInput());
    expect(screen.getByText(PHONE_ERROR)).toBeInTheDocument();

    save();
    expect(updateProfile).not.toHaveBeenCalled();
    expect(phoneInput()).toHaveFocus();
    expect(phoneInput()).toHaveAttribute('aria-invalid', 'true');

    typePhone('0901 234 567');
    expect(screen.queryByText(PHONE_ERROR)).not.toBeInTheDocument();
    save();
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ phone: '0901234567' }))
    );
  });

  it('cho phép để trống', async () => {
    typePhone('');
    save();
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ phone: undefined }))
    );
  });
});

describe('TC-UI-03: Hồ sơ và đổi mật khẩu báo lỗi khi rời ô', () => {
  const leave = (input: HTMLElement, value: string) => {
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  };

  const renderTab = (tab: string) => {
    useAuthStore.setState({
      user: {
        user_id: 'u-1',
        name: 'An',
        email: 'an@gmail.com',
        role: 'USER',
        has_password: true,
      } as UserProfile,
      isAuthenticated: true,
      refreshProfile: vi.fn(),
      updateProfile: updateProfile.mockReset().mockResolvedValue(undefined),
    });
    render(
      <MemoryRouter initialEntries={[`/account?tab=${tab}`]}>
        <AccountProfilePage />
      </MemoryRouter>
    );
  };

  afterEach(() => {
    useAuthStore.setState(initialState, true);
    vi.restoreAllMocks();
  });

  it('họ tên quá ngắn và địa chỉ dở dang thì không lưu', () => {
    renderTab('profile');
    leave(screen.getByLabelText('Họ và tên *'), 'A');
    expect(screen.getAllByRole('alert')).toHaveLength(1);

    const province = screen.getByLabelText(/Tỉnh \/ Thành phố/);
    fireEvent.change(province, { target: { value: 'Hà Nội' } });
    fireEvent.blur(province, { relatedTarget: screen.getByLabelText(/Quận \/ Huyện/) });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    fireEvent.blur(province);
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(1);

    save();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('đổi mật khẩu: từng ô báo lỗi riêng, bấm lưu không gọi API', () => {
    const changePassword = vi.spyOn(userService, 'changeMyPassword');
    renderTab('security');
    leave(screen.getByLabelText(/Mật khẩu hiện tại/), '');
    leave(screen.getByLabelText(/^Mật khẩu mới/), 'abc');
    leave(screen.getByLabelText(/Xác nhận mật khẩu/), 'khac');
    expect(screen.getAllByRole('alert')).toHaveLength(3);

    fireEvent.submit(screen.getByLabelText(/Mật khẩu hiện tại/).closest('form')!);
    expect(changePassword).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Mật khẩu hiện tại/)).toHaveFocus();
  });
});
