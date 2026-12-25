import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/useAuthStore';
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
