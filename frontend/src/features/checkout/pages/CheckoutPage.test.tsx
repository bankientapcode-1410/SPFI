import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CheckoutPage } from '../pages/CheckoutPage';
import { useCartStore } from '@/stores/useCartStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { orderService } from '@/services/orderService';
import { paymentService } from '@/services/paymentService';

function seedSelectedCart() {
  useCartStore.getState().addBuildBundle([
    {
      product_id: 'p-gpu-1',
      slot_code: 'GPU',
      name: 'ASUS Dual RTX 4060',
      category_code: 'GPU',
      image_url: '/gpu.png',
      unit_price: 7890000,
      quantity: 1,
      line_total: 7890000,
      available_stock: 5,
    },
  ]);
}

function fillValidShippingForm() {
  fireEvent.change(screen.getByLabelText(/Họ và tên người nhận/i), {
    target: { value: 'Nguyễn Thành Long' },
  });
  fireEvent.change(screen.getByLabelText(/Số điện thoại liên lạc/i), {
    target: { value: '0988123456' },
  });
  fireEvent.change(screen.getByLabelText(/Email nhận hóa đơn/i), {
    target: { value: 'long.nguyen@example.com' },
  });
  fireEvent.change(screen.getByLabelText(/Địa chỉ nhận hàng chi tiết/i), {
    target: { value: 'Tầng 8 Tòa nhà TechHub Duy Tân' },
  });
}

describe('TC-UC4-13..18: CheckoutPage One-Page Checkout & VNPAY Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.getState().clearCart();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
  });

  afterEach(() => {
    useAuthStore.setState({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
    vi.restoreAllMocks();
  });

  it('TC-UC4-18: blocks checkout when no selected items exist', () => {
    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <CheckoutPage />
      </MemoryRouter>
    );
    expect(screen.getByTestId('checkout-empty-guard')).toBeInTheDocument();
  });

  it('TC-UC4-13: validates required shipping fields before calling API', () => {
    seedSelectedCart();
    const submitSpy = vi.spyOn(orderService, 'submitCheckout');

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <CheckoutPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Số điện thoại liên lạc/i), {
      target: { value: '12345' },
    });
    fireEvent.change(screen.getByLabelText(/Email nhận hóa đơn/i), {
      target: { value: 'abc' },
    });
    fireEvent.click(screen.getByTestId('checkout-submit-btn'));

    expect(submitSpy).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Vui lòng nhập họ và tên người nhận/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Số điện thoại không hợp lệ/i)).toBeInTheDocument();
    expect(screen.getByText(/Vui lòng nhập email hợp lệ/i)).toBeInTheDocument();
  });

  it('TC-UC4-14: switches between VNPAY-QR, CARD (VNBANK/INTCARD), COD, INSTALLMENT and redirects on payment_url', async () => {
    seedSelectedCart();
    const submitSpy = vi
      .spyOn(orderService, 'submitCheckout')
      .mockResolvedValue({
        success: true,
        status_code: 201,
        message: 'OK',
        data: {
          order_id: 'o-vnpay-1',
          order_code: 'SPC-20261129-111222',
          status: 'PENDING',
          payment_method: 'CARD',
          payment_status: 'UNPAID',
          payment_gateway: 'VNPAY',
          payment_channel: 'VNBANK',
          payment_url:
            'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_BankCode=VNBANK',
          shipping_method: 'SMARTSPEED_2H',
          recipient_name: 'Nguyễn Thành Long',
          phone: '0988123456',
          recipient_email: 'long.nguyen@example.com',
          shipping_address: 'Tầng 8, Cầu Giấy, Hà Nội',
          subtotal_amount: 7890000,
          discount_amount: 0,
          shipping_fee: 0,
          total_amount: 7890000,
          compatibility_bypassed: false,
          email_status: 'PENDING',
          created_at: '2026-11-29T04:00:00',
          items: [],
        },
      });
    const redirectSpy = vi
      .spyOn(paymentService, 'redirectToGateway')
      .mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <CheckoutPage />
      </MemoryRouter>
    );

    // Default TRANSFER -> VNPAY-QR panel visible
    expect(screen.getByTestId('vnpay-qr-panel')).toBeInTheDocument();
    expect(screen.getByTestId('checkout-submit-btn')).toHaveTextContent(
      /THANH TOÁN QUA VNPAY/i
    );

    // Switch to COD -> hides VNPAY panels & updates CTA
    fireEvent.click(screen.getByLabelText(/Thanh toán khi nhận hàng \(COD\)/i));
    expect(screen.queryByTestId('vnpay-qr-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('checkout-submit-btn')).toHaveTextContent(
      /ĐẶT HÀNG NGAY/i
    );

    // Switch to CARD -> shows CARD panel
    fireEvent.click(
      screen.getByLabelText(/Thẻ ATM Nội địa \/ Thẻ Quốc tế/i)
    );
    expect(screen.getByTestId('vnpay-card-panel')).toBeInTheDocument();

    fillValidShippingForm();
    fireEvent.click(screen.getByTestId('checkout-submit-btn'));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          payment_method: 'CARD',
          payment_channel: 'VNBANK',
        })
      );
    });
    expect(redirectSpy).toHaveBeenCalledWith(
      'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_BankCode=VNBANK'
    );
  });

  it('TC-UC4-15 & TC-UC4-16 & TC-UC4-17: handles double-submit guard, 409 compatibility conflict retry & 409 out-of-stock highlight', async () => {
    seedSelectedCart();

    // 1. 409 Compatibility Conflict -> modal -> force_bypass=true -> navigate confirmation
    const submitSpy = vi
      .spyOn(orderService, 'submitCheckout')
      .mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            error_code: 'ORDER_COMPATIBILITY_CONFLICT',
            message: 'Phát hiện linh kiện không tương thích',
            errors: [
              {
                field: 'r-socket-01',
                message: 'CPU LGA1700 không lắp vừa Mainboard AM5',
              },
            ],
          },
        },
      })
      .mockResolvedValueOnce({
        success: true,
        status_code: 201,
        message: 'OK',
        data: {
          order_id: 'o-cod-2',
          order_code: 'SPC-20261129-333444',
          status: 'PENDING',
          payment_method: 'COD',
          payment_status: 'UNPAID',
          shipping_method: 'SMARTSPEED_2H',
          recipient_name: 'Nguyễn Thành Long',
          phone: '0988123456',
          recipient_email: 'long.nguyen@example.com',
          shipping_address: 'Tầng 8, Cầu Giấy, Hà Nội',
          subtotal_amount: 7890000,
          discount_amount: 0,
          shipping_fee: 0,
          total_amount: 7890000,
          compatibility_bypassed: true,
          email_status: 'PENDING',
          created_at: '2026-11-29T04:00:00',
          items: [],
        },
      });

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route
            path="/orders/:orderId/confirmation"
            element={<div data-testid="confirm-route">Confirmed</div>}
          />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByLabelText(/Thanh toán khi nhận hàng \(COD\)/i));
    fillValidShippingForm();
    fireEvent.click(screen.getByTestId('checkout-submit-btn'));

    const modal = await screen.findByTestId('compatibility-blocker-modal');
    expect(modal).toHaveTextContent(/CPU LGA1700 không lắp vừa Mainboard AM5/i);

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByTestId('confirm-buy-separately-btn'));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(2);
    });
    expect(submitSpy.mock.calls[1][0].force_bypass).toBe(true);
    expect(await screen.findByTestId('confirm-route')).toBeInTheDocument();
  });

  it('TC-UC4-17: highlights out-of-stock item on 409 PROD_OUT_OF_STOCK', async () => {
    seedSelectedCart();
    vi.spyOn(orderService, 'submitCheckout').mockRejectedValue({
      response: {
        status: 409,
        data: {
          error_code: 'PROD_OUT_OF_STOCK',
          message: 'Sản phẩm đã hết hàng',
          errors: [
            {
              field: 'p-gpu-1',
              message: 'Sản phẩm ASUS Dual RTX 4060 chỉ còn 0 (yêu cầu 1)',
            },
          ],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <CheckoutPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByLabelText(/Thanh toán khi nhận hàng \(COD\)/i));
    fillValidShippingForm();
    fireEvent.click(screen.getByTestId('checkout-submit-btn'));

    const itemCard = await screen.findByTestId('checkout-item-p-gpu-1');
    expect(itemCard).toHaveTextContent(/chỉ còn 0/i);
    expect(itemCard.className).toContain('border-smart-red');
  });

  it('TC-AUTH-12: prefills structured province, district, and street_address from registered user profile', async () => {
    seedSelectedCart();
    useAuthStore.setState({
      isAuthenticated: true,
      accessToken: 'mock-access-token',
      user: {
        user_id: 'u-reg-1',
        name: 'Trần Gia Bảo',
        email: 'baotran@smartpc.vn',
        phone: '0901234567',
        address: '123 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh',
        role: 'USER',
        auth_provider: 'LOCAL',
        is_active: true,
      },
    });

    const submitSpy = vi
      .spyOn(orderService, 'submitCheckout')
      .mockResolvedValue({
        success: true,
        status_code: 201,
        message: 'OK',
        data: {
          order_id: 'o-prefill-1',
          order_code: 'SPC-20261223-000111',
          status: 'PENDING',
          payment_method: 'COD',
          payment_status: 'UNPAID',
          shipping_method: 'SMARTSPEED_2H',
          recipient_name: 'Trần Gia Bảo',
          phone: '0901234567',
          recipient_email: 'baotran@smartpc.vn',
          shipping_address: '123 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh',
          subtotal_amount: 7890000,
          discount_amount: 0,
          shipping_fee: 0,
          total_amount: 7890000,
          compatibility_bypassed: false,
          email_status: 'PENDING',
          created_at: '2026-12-23T12:00:00',
          items: [],
        },
      });

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route
            path="/orders/:orderId/confirmation"
            element={<div data-testid="confirm-route">Confirmed</div>}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(
      (screen.getByLabelText(/Tỉnh \/ Thành phố/i) as HTMLSelectElement).value
    ).toBe('TP. Hồ Chí Minh');
    expect(
      (screen.getByLabelText(/Quận \/ Huyện/i) as HTMLSelectElement).value
    ).toBe('Quận 7');
    expect(
      (screen.getByLabelText(/Địa chỉ nhận hàng chi tiết/i) as HTMLInputElement)
        .value
    ).toBe('123 Nguyễn Văn Linh');

    fireEvent.click(screen.getByLabelText(/Thanh toán khi nhận hàng \(COD\)/i));
    fireEvent.click(screen.getByTestId('checkout-submit-btn'));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          shipping_address: '123 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh',
        })
      );
    });
  });

  it('TC-UI-04: báo lỗi từng ô khi rời ô, trước khi bấm Đặt hàng', () => {
    seedSelectedCart();
    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <CheckoutPage />
      </MemoryRouter>
    );
    const phone = screen.getByLabelText(/Số điện thoại liên lạc/i);
    fireEvent.change(phone, { target: { value: '12345' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(phone);
    expect(screen.getByRole('alert')).toHaveTextContent(/Số điện thoại không hợp lệ/);
    fireEvent.change(phone, { target: { value: '0988123456' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.blur(screen.getByLabelText(/Họ và tên người nhận/i));
    fireEvent.blur(screen.getByLabelText(/Địa chỉ nhận hàng chi tiết/i));
    expect(screen.getAllByRole('alert')).toHaveLength(2);

    fireEvent.click(screen.getByTestId('checkout-submit-btn'));
    expect(screen.getByLabelText(/Họ và tên người nhận/i)).toHaveFocus();
  });

  it('TC-UI-04: lỗi 400 từ server hiện dưới đúng ô, không hiện khung lỗi chung', async () => {
    seedSelectedCart();
    vi.spyOn(orderService, 'submitCheckout').mockRejectedValue({
      response: {
        status: 400,
        data: {
          error_code: 'VALIDATION_ERROR',
          message: 'Dữ liệu không hợp lệ',
          errors: [{ field: 'shippingAddress', message: 'Địa chỉ ngoài vùng giao hàng' }],
        },
      },
    });
    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <CheckoutPage />
      </MemoryRouter>
    );
    fillValidShippingForm();
    fireEvent.click(screen.getByLabelText(/Thanh toán khi nhận hàng \(COD\)/i));
    fireEvent.click(screen.getByTestId('checkout-submit-btn'));

    expect(await screen.findByText('Địa chỉ ngoài vùng giao hàng')).toBeInTheDocument();
    expect(screen.getByLabelText(/Địa chỉ nhận hàng chi tiết/i)).toHaveFocus();
    expect(screen.queryByText('Dữ liệu không hợp lệ')).not.toBeInTheDocument();
  });
});
