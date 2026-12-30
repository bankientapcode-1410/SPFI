import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthPage } from './AuthPage';
import { useAuthStore } from '@/stores/useAuthStore';
import { PROVINCES, getDistrictsByProvince } from '@/utils/vietnamAddress';

const PENDING = {
  registration_id: 'reg-1',
  email: 'baotran@smartpc.vn',
  expires_in_seconds: 300,
  resend_after_seconds: 60,
};

const AUTH = {
  access_token: 'tok',
  refresh_token: 'ref',
  token_type: 'Bearer',
  expires_in: 3600,
  redirect_to: '/',
  user: {
    user_id: 'u-new-1',
    name: 'Trần Gia Bảo',
    email: 'baotran@smartpc.vn',
    role: 'USER' as const,
    auth_provider: 'LOCAL' as const,
    is_active: true,
  },
};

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
    const registerMock = vi.fn().mockResolvedValue(PENDING);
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
    const registerMock = vi.fn().mockResolvedValue(PENDING);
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

describe('TC-AUTH-13: AuthPage validates each field on blur', () => {
  const { login, register } = useAuthStore.getState();

  beforeEach(() => {
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
  });

  afterEach(() => {
    useAuthStore.setState({ login, register });
  });

  function blurWith(placeholder: string, value: string) {
    const input = screen.getByPlaceholderText(placeholder);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
    return input;
  }

  it.each([
    ['Nguyễn Văn A', '', 'Họ và tên không được để trống'],
    ['Nguyễn Văn A', 'A', 'Họ và tên phải từ 2 đến 255 ký tự'],
    ['email@smartpc.vn', '', 'Email không được để trống'],
    ['email@smartpc.vn', 'sai-email', 'Định dạng email không hợp lệ'],
    ['0901234567', '123', 'Số điện thoại không hợp lệ (VD: 0988123456)'],
    ['>=8 ký tự, Hoa, thường, số', '', 'Mật khẩu không được để trống'],
    ['>=8 ký tự, Hoa, thường, số', 'Abc1', 'Mật khẩu phải từ 8 đến 100 ký tự'],
    [
      '>=8 ký tự, Hoa, thường, số',
      'matkhau123',
      'Mật khẩu phải chứa ít nhất 1 chữ hoa, 1 chữ thường và 1 chữ số',
    ],
    ['Nhập lại mật khẩu', '', 'Vui lòng nhập xác nhận mật khẩu'],
    ['Nhập lại mật khẩu', 'khac', 'Mật khẩu xác nhận không khớp'],
  ])('register: "%s" = "%s" shows "%s"', (placeholder, value, message) => {
    renderRegisterPage();
    const input = blurWith(placeholder, value);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows no error before blur, accepts an empty phone, and clears once fixed', () => {
    renderRegisterPage();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    blurWith('0901234567', '');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const name = blurWith('Nguyễn Văn A', '');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.change(name, { target: { value: 'Trần Gia Bảo' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'false');
  });

  it('validates a partly filled address only after leaving the whole group', () => {
    renderRegisterPage();
    const province = screen.getByLabelText(/Tỉnh \/ Thành phố/i);
    const street = screen.getByLabelText(/Địa chỉ nhận hàng chi tiết/i);
    const message = 'Vui lòng nhập số nhà, tên đường chi tiết';
    fireEvent.change(province, { target: { value: 'Đà Nẵng' } });
    fireEvent.blur(province, { relatedTarget: street });
    expect(screen.queryByText(message)).not.toBeInTheDocument();
    fireEvent.blur(street);
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it('register: submitting an empty form reveals errors, focuses the first and skips the API', () => {
    const registerMock = vi.fn();
    useAuthStore.setState({ register: registerMock });
    renderRegisterPage();
    fireEvent.click(screen.getByRole('button', { name: /ĐĂNG KÝ TÀI KHOẢN MỚI/i }));
    expect(screen.getAllByRole('alert')).toHaveLength(4);
    expect(screen.getByPlaceholderText('Nguyễn Văn A')).toHaveFocus();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('login: validates on blur without a strength check, and blocks invalid submits', async () => {
    const loginMock = vi.fn().mockRejectedValue(new Error('x'));
    useAuthStore.setState({ login: loginMock });
    const { container } = render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthPage />
      </MemoryRouter>
    );
    blurWith('ten@smartpc.vn', 'sai-email');
    expect(screen.getByText('Định dạng email không hợp lệ')).toBeInTheDocument();
    blurWith('Nhập mật khẩu', '');
    expect(screen.getByText('Mật khẩu không được để trống')).toBeInTheDocument();

    const form = container.querySelector('form')!;
    fireEvent.submit(form);
    expect(loginMock).not.toHaveBeenCalled();

    blurWith('ten@smartpc.vn', 'user@smartpc.vn');
    blurWith('Nhập mật khẩu', 'yeu');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.submit(form);
    await waitFor(() => expect(loginMock).toHaveBeenCalledTimes(1));
  });

  it('login: accepts the "admin" shortcut and sends the demo admin email', async () => {
    const loginMock = vi.fn().mockRejectedValue(new Error('x'));
    useAuthStore.setState({ login: loginMock });
    const { container } = render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthPage />
      </MemoryRouter>
    );
    blurWith('ten@smartpc.vn', 'admin');
    blurWith('Nhập mật khẩu', 'admin123');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() =>
      expect(loginMock).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'admin@demo.smartpc.vn', password: 'admin123' })
      )
    );
  });
});

describe('TC-UC8-20: trang mở ra sau khi Admin đăng nhập', () => {
  const originalLogin = useAuthStore.getState().login;
  const admin = { ...AUTH.user, role: 'ADMIN' as const };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({ user: null, accessToken: null, isAuthenticated: false, isLoading: false });
  });

  afterEach(() => {
    useAuthStore.setState({ login: originalLogin, user: null, isAuthenticated: false });
  });

  it.each([
    ['/login', '/admin/dashboard'],
    ['/login?redirect=/admin/orders', '/admin/orders'],
  ])('%s mở %s', async (url, expected) => {
    useAuthStore.setState({
      login: vi.fn().mockImplementation(async () => {
        useAuthStore.setState({ user: admin, isAuthenticated: true });
        return { ...AUTH, user: admin, redirect_to: undefined };
      }),
    });
    const { container } = render(
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route path="/admin/dashboard" element={<div>/admin/dashboard</div>} />
          <Route path="/admin/orders" element={<div>/admin/orders</div>} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.change(screen.getByPlaceholderText('ten@smartpc.vn'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Nhập mật khẩu'), { target: { value: 'admin123' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(expected)).toBeInTheDocument();
  });
});

describe('TC-AUTH-25: AuthPage xác thực OTP trước khi tạo tài khoản', () => {
  const { register, verifyRegistration, resendRegistrationOtp } = useAuthStore.getState();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({ user: null, accessToken: null, isAuthenticated: false, isLoading: false });
  });

  afterEach(() => {
    useAuthStore.setState({ register, verifyRegistration, resendRegistrationOtp });
  });

  async function goToOtpStep() {
    useAuthStore.setState({ register: vi.fn().mockResolvedValue(PENDING) });
    renderRegisterPage();
    fillRequiredAccountFields();
    fireEvent.click(screen.getByRole('button', { name: /ĐĂNG KÝ TÀI KHOẢN MỚI/i }));
    await screen.findByRole('heading', { name: 'Xác thực email' });
  }

  it('thay form bằng bước OTP, chưa đăng nhập, và quay lại thì dữ liệu còn nguyên', async () => {
    await goToOtpStep();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(screen.getByText('ba***@smartpc.vn')).toBeInTheDocument();
    expect(screen.queryByText('Đăng ký mới')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Nguyễn Văn A')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Quay lại sửa thông tin/i }));
    expect(screen.getByPlaceholderText('Nguyễn Văn A')).toHaveValue('Trần Gia Bảo');
    expect(screen.getByPlaceholderText('email@smartpc.vn')).toHaveValue('baotran@smartpc.vn');
  });

  it('nhập đúng mã thì chuyển về trang chủ', async () => {
    const verifyMock = vi.fn().mockResolvedValue(AUTH);
    useAuthStore.setState({ verifyRegistration: verifyMock });
    await goToOtpStep();

    fireEvent.paste(screen.getByLabelText('Chữ số thứ 1'), {
      clipboardData: { getData: () => '482917' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));

    expect(await screen.findByTestId('home-route')).toBeInTheDocument();
    expect(verifyMock).toHaveBeenCalledWith('reg-1', '482917');
  });

  it('yêu cầu đăng ký hết hiệu lực thì về form kèm thông báo', async () => {
    useAuthStore.setState({
      verifyRegistration: vi.fn().mockRejectedValue({
        response: { data: { error_code: 'AUTH_REGISTRATION_NOT_FOUND', message: 'Vui lòng đăng ký lại' } },
      }),
    });
    await goToOtpStep();

    fireEvent.paste(screen.getByLabelText('Chữ số thứ 1'), {
      clipboardData: { getData: () => '482917' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));

    expect(await screen.findByText('Vui lòng đăng ký lại')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Nguyễn Văn A')).toHaveValue('Trần Gia Bảo');
  });
});
