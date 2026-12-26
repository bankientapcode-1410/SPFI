import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OrderCancelModal } from './OrderCancelModal';

describe('TC-UC7-25: OrderCancelModal validation, quick chips & paid refund warning', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates cancel_reason on blur, blocks submit, clears via quick chip, and warns for PAID orders', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <MemoryRouter>
        <OrderCancelModal
          order={{
            order_id: 'o-paid-1',
            order_code: 'SPC-20261227-100001',
            payment_status: 'PAID',
            total_amount: 15480000,
          }}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      </MemoryRouter>
    );

    const dialog = screen.getByTestId('order-cancel-modal');
    expect(within(dialog).getByTestId('cancel-paid-warning')).toHaveTextContent(
      /15\.480\.000.*VNPAY/i
    );

    const input = screen.getByLabelText(/Lý do hủy \(gửi cho khách hàng\)/i);
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.blur(input);

    expect(
      screen.getByText('Vui lòng nhập lý do hủy đơn hàng (từ 5 đến 500 ký tự)')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy đơn' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(input).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Khách hàng yêu cầu hủy' }));
    expect(
      screen.queryByText('Vui lòng nhập lý do hủy đơn hàng (từ 5 đến 500 ký tự)')
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy đơn' }));
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith('Khách hàng yêu cầu hủy');
    });
  });

  it('does not show refund warning for UNPAID orders', () => {
    render(
      <MemoryRouter>
        <OrderCancelModal
          order={{
            order_id: 'o-cod-1',
            order_code: 'SPC-20261227-100002',
            payment_status: 'UNPAID',
            total_amount: 5000000,
          }}
          onClose={vi.fn()}
          onConfirm={vi.fn().mockResolvedValue(undefined)}
        />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('cancel-paid-warning')).not.toBeInTheDocument();
  });
});
