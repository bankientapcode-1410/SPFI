import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthPage } from './AuthPage';
import { useAuthStore } from '@/stores/useAuthStore';
import { PROVINCES, getDistrictsByProvince } from '@/utils/vietnamAddress';

function renderRegisterPage() {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <Routes>
        <Route path="/register" element={<AuthPage />} />
        <Route path="/" element={<div data-testid="home-route">Home</div>} />
      </Routes>
    </MemoryRouter>
  );
}

function fillRequiredAccountFields() {
  fireEvent.change(screen.getByPlaceholderText('Nguyễn Văn A'), {
    target: { value: 'Trần Gia Bảo' },
  });
  fireEvent.change(screen.getByPlaceholderText('email@smartpc.vn'), {
    target: { value: 'baotran@smartpc.vn' },
  });
  fireEvent.change(screen.getByPlaceholderText('0901234567'), {
    target: { value: '0901234567' },
  });
  fireEvent.change(screen.getByPlaceholderText('>=8 ký tự, Hoa, thường, số'), {
    target: { value: 'Strong@123' },
  });
  fireEvent.change(screen.getByPlaceholderText('Nhập lại mật khẩu'), {
    target: { value: 'Strong@123' },
  });
}

describe('TC-AUTH-12: AuthPage Register structured delivery address', () => {
  const originalRegister = useAuthStore.getState().register;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
  });

  afterEach(() => {
    useAuthStore.setState({ register: originalRegister });
    vi.restoreAllMocks();
  });

  it('renders the same province, district, and street fields as Checkout', () => {
    renderRegisterPage();

    const provinceSelect = screen.getByLabelText(
      /Tỉnh \/ Thành phố/i
    ) as HTMLSelectElement;
    const districtSelect = screen.getByLabelText(
      /Quận \/ Huyện/i
    ) as HTMLSelectElement;
    const streetInput = screen.getByLabelText(
      /Địa chỉ nhận hàng chi tiết/i
    ) as HTMLInputElement;

    expect(provinceSelect).toBeInTheDocument();
    expect(districtSelect).toBeInTheDocument();
    expect(streetInput).toBeInTheDocument();

    const optionValues = Array.from(provinceSelect.options)
      .map((o) => o.value)
      .filter(Boolean);
    expect(optionValues).toEqual(PROVINCES);
  });

  it('cascades districts when choosing province and formats address identically to Checkout', async () => {
    const registerMock = vi.fn().mockResolvedValue({
      access_token: 'tok',
      refresh_token: 'ref',
      token_type: 'Bearer',
      expires_in: 3600,
      redirect_to: '/',
      user: {
        user_id: 'u-new-1',
        name: 'Trần Gia Bảo',
        email: 'baotran@smartpc.vn',
        role: 'USER',
        auth_provider: 'LOCAL',
        is_active: true,
      },
    });
    useAuthStore.setState({ register: registerMock });

    renderRegisterPage();
    fillRequiredAccountFields();

    const provinceSelect = screen.getByLabelText(
      /Tỉnh \/ Thành phố/i
    ) as HTMLSelectElement;
    const districtSelect = screen.getByLabelText(
      /Quận \/ Huyện/i
    ) as HTMLSelectElement;
    const streetInput = screen.getByLabelText(/Địa chỉ nhận hàng chi tiết/i);

    fireEvent.change(provinceSelect, { target: { value: 'TP. Hồ Chí Minh' } });
    const hcmDistricts = getDistrictsByProvince('TP. Hồ Chí Minh');
    expect(districtSelect.value).toBe(hcmDistricts[0]);
    expect(
      Array.from(districtSelect.options)
        .map((o) => o.value)
        .filter(Boolean)
    ).toEqual(hcmDistricts);

    fireEvent.change(districtSelect, { target: { value: 'Quận 7' } });
    fireEvent.change(streetInput, {
      target: { value: '123 Nguyễn Văn Linh' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: /ĐĂNG KÝ TÀI KHOẢN MỚI/i })
    );

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledTimes(1);
    });
    expect(registerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        address: '123 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh',
      })
    );
  });

  it('submits address as undefined when all address fields are left empty', async () => {
    const registerMock = vi.fn().mockResolvedValue({
      access_token: 'tok',
      refresh_token: 'ref',
      token_type: 'Bearer',
      expires_in: 3600,
      redirect_to: '/',
      user: {
        user_id: 'u-new-2',
        name: 'Trần Gia Bảo',
        email: 'baotran@smartpc.vn',
        role: 'USER',
        auth_provider: 'LOCAL',
        is_active: true,
      },
    });
    useAuthStore.setState({ register: registerMock });

    renderRegisterPage();
    fillRequiredAccountFields();

    fireEvent.click(
      screen.getByRole('button', { name: /ĐĂNG KÝ TÀI KHOẢN MỚI/i })
    );

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledTimes(1);
    });
    expect(registerMock.mock.calls[0][0].address).toBeUndefined();
  });

  it('blocks submission and shows inline errors when address is partially filled', () => {
    const registerMock = vi.fn();
    useAuthStore.setState({ register: registerMock });

    renderRegisterPage();
    fillRequiredAccountFields();

    fireEvent.change(screen.getByLabelText(/Tỉnh \/ Thành phố/i), {
      target: { value: 'Đà Nẵng' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: /ĐĂNG KÝ TÀI KHOẢN MỚI/i })
    );

    expect(registerMock).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Vui lòng nhập số nhà, tên đường chi tiết/i)
    ).toBeInTheDocument();
  });
});
