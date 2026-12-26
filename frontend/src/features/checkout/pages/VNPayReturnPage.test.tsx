import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { VNPayReturnPage } from '../pages/VNPayReturnPage';
import { paymentService } from '@/services/paymentService';
import type { VNPayCallbackResultDTO } from '../types/checkout.types';

describe('TC-UC4-38: VNPayReturnPage Verification & Retry Flow', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders success state with transaction details and confirmation link on 00', async () => {
    vi.spyOn(paymentService, 'verifyVNPayReturn').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        signature_valid: true,
        payment_succeeded: true,
        order_id: 'o-1',
        order_code: 'SPC-20261129-882419',
        payment_status: 'PAID',
        order_status: 'PENDING',
        amount: 15790000,
        vnp_txn_ref: 'SPC2026112988241901ABCD',
        vnp_transaction_no: '14592031',
        vnp_bank_code: 'NCB',
        vnp_card_type: 'ATM',
        vnp_response_code: '00',
        response_message: 'Giao dịch thanh toán thành công',
        paid_at: '2026-11-29T04:12:30',
        can_retry: false,
        late_payment_detected: false,
        awaiting_ipn: false,
      },
    });

    render(
      <MemoryRouter
        initialEntries={[
          '/payments/vnpay/return?vnp_ResponseCode=00&vnp_TxnRef=SPC2026112988241901ABCD',
        ]}
      >
        <Routes>
          <Route path="/payments/vnpay/return" element={<VNPayReturnPage />} />
        </Routes>
      </MemoryRouter>
    );

    const successCard = await screen.findByTestId('vnpay-return-success');
    expect(successCard).toHaveTextContent('#SPC-20261129-882419');
    expect(successCard).toHaveTextContent('14592031');
    expect(
      screen.getByRole('link', { name: /Xem chi tiết đơn hàng/i })
    ).toHaveAttribute('href', '/orders/o-1/confirmation');
  });

  it('TC-UC4-43: shows awaiting-IPN notice and polls until the order is confirmed', async () => {
    vi.useFakeTimers();
    const data: VNPayCallbackResultDTO = {
      signature_valid: true,
      payment_succeeded: true,
      order_id: 'o-3',
      order_code: 'SPC-20261129-333333',
      payment_status: 'UNPAID',
      order_status: 'PENDING',
      amount: 5000000,
      vnp_txn_ref: 'SPC2026112933333301AAAA',
      vnp_transaction_no: '14592033',
      vnp_bank_code: 'NCB',
      vnp_card_type: 'ATM',
      vnp_response_code: '00',
      response_message: 'Giao dịch thanh toán thành công',
      paid_at: null,
      can_retry: false,
      late_payment_detected: false,
      awaiting_ipn: true,
    };
    const response = { success: true, status_code: 200, message: 'OK' };
    const verifySpy = vi
      .spyOn(paymentService, 'verifyVNPayReturn')
      .mockResolvedValueOnce({ ...response, data })
      .mockResolvedValueOnce({ ...response, data })
      .mockResolvedValue({
        ...response,
        data: { ...data, payment_status: 'PAID', awaiting_ipn: false },
      });

    render(
      <MemoryRouter
        initialEntries={['/payments/vnpay/return?vnp_ResponseCode=00']}
      >
        <Routes>
          <Route path="/payments/vnpay/return" element={<VNPayReturnPage />} />
        </Routes>
      </MemoryRouter>
    );

    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByTestId('vnpay-awaiting-ipn')).toHaveTextContent(
      /không thanh toán lại/i
    );
    expect(screen.queryByTestId('vnpay-retry-btn')).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(screen.queryByTestId('vnpay-awaiting-ipn')).not.toBeInTheDocument();
    expect(screen.getByTestId('vnpay-return-success')).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(60000));
    expect(verifySpy).toHaveBeenCalledTimes(3);
  });

  it('renders failed state on code 24 and retries with selected VNBANK channel', async () => {
    vi.spyOn(paymentService, 'verifyVNPayReturn').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        signature_valid: true,
        payment_succeeded: false,
        order_id: 'o-2',
        order_code: 'SPC-20261129-999111',
        payment_status: 'UNPAID',
        order_status: 'PENDING',
        amount: 5000000,
        vnp_txn_ref: 'SPC2026112999911101AAAA',
        vnp_transaction_no: null,
        vnp_bank_code: 'VNPAYQR',
        vnp_card_type: 'QRCODE',
        vnp_response_code: '24',
        response_message: 'Khách hàng đã hủy giao dịch thanh toán',
        paid_at: null,
        can_retry: true,
        late_payment_detected: false,
        awaiting_ipn: false,
      },
    });

    const retrySpy = vi
      .spyOn(paymentService, 'retryVNPayPayment')
      .mockResolvedValue({
        success: true,
        status_code: 200,
        message: 'OK',
        data: {
          order_id: 'o-2',
          order_code: 'SPC-20261129-999111',
          vnp_txn_ref: 'SPC2026112999911102BBBB',
          payment_channel: 'VNBANK',
          payment_url: 'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_BankCode=VNBANK',
          expires_at: '2026-11-29T04:30:00',
        },
      });
    const redirectSpy = vi
      .spyOn(paymentService, 'redirectToGateway')
      .mockImplementation(() => {});

    render(
      <MemoryRouter
        initialEntries={[
          '/payments/vnpay/return?vnp_ResponseCode=24&vnp_TxnRef=SPC2026112999911101AAAA',
        ]}
      >
        <Routes>
          <Route path="/payments/vnpay/return" element={<VNPayReturnPage />} />
        </Routes>
      </MemoryRouter>
    );

    const failedCard = await screen.findByTestId('vnpay-return-failed');
    expect(failedCard).toHaveTextContent(/Khách hàng đã hủy giao dịch thanh toán/i);

    fireEvent.click(screen.getByRole('button', { name: /Thẻ ATM \(NCB\)/i }));
    fireEvent.click(screen.getByTestId('vnpay-retry-btn'));

    await waitFor(() => {
      expect(retrySpy).toHaveBeenCalledWith('o-2', 'VNBANK');
    });
    expect(redirectSpy).toHaveBeenCalledWith(
      'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_BankCode=VNBANK'
    );
  });

  it('TC-UC7-53: shows cancelled heading and backend message when order_status is CANCELLED', async () => {
    vi.spyOn(paymentService, 'verifyVNPayReturn').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        signature_valid: true,
        payment_succeeded: false,
        order_id: 'o-cancel-vnp',
        order_code: 'SPC-20261227-9999',
        payment_status: 'REFUNDED',
        order_status: 'CANCELLED',
        amount: 5000000,
        vnp_txn_ref: 'SPC202612279999',
        vnp_transaction_no: '14599999',
        vnp_bank_code: 'NCB',
        vnp_card_type: 'ATM',
        vnp_response_code: '00',
        response_message: 'Đơn hàng đã bị hủy sau khi thanh toán. SmartPC đang hoàn tiền cho bạn.',
        paid_at: null,
        can_retry: false,
        late_payment_detected: false,
        awaiting_ipn: false,
      },
    });

    render(
      <MemoryRouter initialEntries={['/payments/vnpay/return?vnp_ResponseCode=00']}>
        <Routes>
          <Route path="/payments/vnpay/return" element={<VNPayReturnPage />} />
        </Routes>
      </MemoryRouter>
    );

    const card = await screen.findByTestId('vnpay-return-cancelled');
    expect(card).toHaveTextContent('Đơn hàng đã bị hủy');
    expect(card).toHaveTextContent(
      'Đơn hàng đã bị hủy sau khi thanh toán. SmartPC đang hoàn tiền cho bạn.'
    );
    expect(document.body.textContent).not.toContain('Thanh toán VNPAY chưa hoàn tất');
    expect(document.body.textContent).not.toContain('vẫn giữ hàng cho bạn');
  });
});
