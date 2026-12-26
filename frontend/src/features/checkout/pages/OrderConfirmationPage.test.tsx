import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { OrderConfirmationPage } from '../pages/OrderConfirmationPage';
import { orderService } from '@/services/orderService';
import type { OrderResponseDTO } from '../types/checkout.types';

describe('TC-UC4-30: OrderConfirmationPage Render, Builder Link & Print Modal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders order details, VNPAY paid badge, PC Builder link, and Print Invoice modal', async () => {
    vi.spyOn(orderService, 'getOrderById').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        order_id: 'o-confirm-1',
        order_code: 'SPC-20261129-882419',
        status: 'PENDING',
        payment_method: 'CARD',
        payment_status: 'PAID',
        payment_gateway: 'VNPAY',
        payment_channel: 'VNBANK',
        vnp_transaction_no: '14592031',
        paid_at: '2026-11-29T04:12:30',
        shipping_method: 'SMARTSPEED_2H',
        recipient_name: 'Nguyễn Thành Long',
        phone: '0988123456',
        recipient_email: 'long.nguyen@example.com',
        shipping_address: 'Cầu Giấy, Hà Nội',
        subtotal_amount: 5250000,
        discount_amount: 0,
        shipping_fee: 30000,
        total_amount: 5280000,
        compatibility_bypassed: false,
        email_status: 'SENT',
        created_at: '2026-11-29T04:10:00',
        items: [
          {
            order_detail_id: 'od-1',
            product_id: 'p-cpu-1',
            product_name: 'Intel Core i5-13400F',
            category_code: 'CPU',
            image_url: '/cpu.png',
            quantity: 1,
            unit_price: 5250000,
            line_total: 5250000,
          },
        ],
      },
    });

    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/orders/o-confirm-1/confirmation']}>
        <Routes>
          <Route
            path="/orders/:orderId/confirmation"
            element={<OrderConfirmationPage />}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('confirm-order-code')).toHaveTextContent(
      '#SPC-20261129-882419'
    );
    expect(screen.getByTestId('confirm-vnpay-paid-badge')).toHaveTextContent(
      '14592031'
    );
    expect(screen.getByTestId('open-in-builder-btn')).toHaveAttribute(
      'href',
      '/builder?items=p-cpu-1:1'
    );

    fireEvent.click(screen.getByTestId('open-print-invoice-btn'));
    const printModal = screen.getByTestId('order-print-invoice-modal');
    expect(printModal).toBeInTheDocument();
    expect(printModal).toHaveClass('smartpc-print-portal');
    expect(printModal.parentElement).toBe(document.body);
    expect(document.body).toHaveClass('smartpc-print-active');
    expect(printModal).toHaveTextContent('CARD (PAID)');
    expect(printModal).toHaveTextContent('14592031');
    expect(printModal).toHaveTextContent('Phí vận chuyển');

    fireEvent.click(screen.getByTestId('order-print-trigger-btn'));
    expect(printSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('order-print-close-btn'));
    expect(document.body).not.toHaveClass('smartpc-print-active');
  });

  it('TC-UC4-43: hides retry while awaiting IPN and refreshes the order status', async () => {
    const unpaidOrder: OrderResponseDTO = {
      order_id: 'o-await-1',
      order_code: 'SPC-20261129-333333',
      status: 'PENDING',
      payment_method: 'CARD',
      payment_status: 'UNPAID',
      payment_gateway: 'VNPAY',
      payment_channel: 'VNBANK',
      shipping_method: 'SMARTSPEED_2H',
      recipient_name: 'Nguyễn Thành Long',
      phone: '0988123456',
      recipient_email: 'long.nguyen@example.com',
      shipping_address: 'Cầu Giấy, Hà Nội',
      subtotal_amount: 5000000,
      discount_amount: 0,
      shipping_fee: 0,
      total_amount: 5000000,
      compatibility_bypassed: false,
      email_status: 'PENDING',
      created_at: '2026-11-29T04:10:00',
      items: [],
    };
    const response = { success: true, status_code: 200, message: 'OK' };
    vi.spyOn(orderService, 'getOrderById')
      .mockResolvedValueOnce({ ...response, data: unpaidOrder })
      .mockResolvedValue({
        ...response,
        data: { ...unpaidOrder, payment_status: 'PAID' },
      });

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/orders/o-await-1/confirmation',
            state: { awaitingIpn: true },
          },
        ]}
      >
        <Routes>
          <Route
            path="/orders/:orderId/confirmation"
            element={<OrderConfirmationPage />}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(
      await screen.findByTestId('confirm-vnpay-awaiting-ipn-box')
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Thanh toán lại qua VNPAY/i })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cập nhật trạng thái/i }));
    expect(
      await screen.findByTestId('confirm-vnpay-paid-badge')
    ).toBeInTheDocument();
  });
});
