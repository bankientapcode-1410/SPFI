import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AdminOrderListPage } from './AdminOrderListPage';
import { orderAdminService } from '@/services/orderAdminService';
import type {
  AdminOrderDetail,
  AdminOrderPage,
  AdminOrderStats,
  AdminOrderSummary,
} from '../types/adminOrder.types';
import type { ApiResponse } from '@/features/product-catalog/types/product.types';

function ok<T>(data: T): ApiResponse<T> {
  return { success: true, status_code: 200, message: 'OK', data };
}

function makeStats(overrides: Partial<AdminOrderStats> = {}): AdminOrderStats {
  return {
    total_orders: 12,
    pending_count: 3,
    confirmed_count: 2,
    shipping_count: 3,
    delivered_count: 3,
    cancelled_count: 1,
    unpaid_vnpay_count: 1,
    compatibility_bypassed_count: 0,
    refund_attention_count: 0,
    ...overrides,
  };
}

function makeOrder(overrides: Partial<AdminOrderSummary> = {}): AdminOrderSummary {
  return {
    order_id: 'o-1',
    order_code: 'SPC-20261227-0001',
    user_id: 'u-1',
    is_guest_order: false,
    recipient_name: 'Nguyễn Văn A',
    phone: '0901234567',
    recipient_email: 'a@example.com',
    status: 'PENDING',
    payment_method: 'COD',
    payment_status: 'UNPAID',
    payment_gateway: null,
    shipping_method: 'SMARTSPEED_2H',
    shipping_carrier: null,
    tracking_code: null,
    total_amount: 10000000,
    discount_amount: 0,
    item_count: 2,
    compatibility_bypassed: false,
    refund_attention: false,
    email_status: 'SENT',
    created_at: '2026-12-27T08:00:00',
    updated_at: '2026-12-27T08:00:00',
    ...overrides,
  };
}

function makePage(content: AdminOrderSummary[]): AdminOrderPage {
  return {
    content,
    page: 0,
    size: 20,
    total_elements: content.length,
    total_pages: 1,
    first: true,
    last: true,
  };
}

function makeDetail(overrides: Partial<AdminOrderDetail> = {}): AdminOrderDetail {
  return {
    order_id: 'o-1',
    order_code: 'SPC-20261227-0001',
    user_id: 'u-risk',
    is_guest_order: false,
    recipient_name: 'Khách Rủi Ro',
    phone: '0988777666',
    recipient_email: 'risk@example.com',
    shipping_address: '12 Cầu Giấy, Hà Nội',
    status: 'CONFIRMED',
    payment_method: 'TRANSFER',
    payment_status: 'PAID',
    payment_gateway: 'VNPAY',
    payment_channel: 'VNPAYQR',
    payment_expires_at: null,
    email_status: 'SENT',
    shipping_method: 'SMARTSPEED_2H',
    shipping_carrier: null,
    tracking_code: null,
    subtotal_amount: 10000000,
    discount_amount: 0,
    shipping_fee: 0,
    total_amount: 10000000,
    voucher_code: null,
    points_earned: 200,
    points_awarded_at: '2026-12-27T08:01:00',
    note: null,
    cancel_reason: null,
    admin_note: '',
    stock_restored: false,
    compatibility_bypassed: false,
    refund_attention: false,
    created_at: '2026-12-27T08:00:00',
    updated_at: '2026-12-27T08:05:00',
    paid_at: '2026-12-27T08:01:00',
    confirmed_at: '2026-12-27T08:05:00',
    shipped_at: null,
    delivered_at: null,
    cancelled_at: null,
    refunded_at: null,
    items: [
      {
        order_detail_id: 'od-1',
        product_id: 'p-1',
        product_name: 'Intel Core i5-14600K',
        category_code: 'CPU',
        image_url: '/cpu.png',
        quantity: 1,
        unit_price: 10000000,
        line_total: 10000000,
      },
    ],
    compatibility_snapshot: null,
    payment_transactions: [],
    status_history: [
      {
        from_status: null,
        to_status: 'PENDING',
        from_payment_status: null,
        to_payment_status: 'UNPAID',
        changed_by_name: 'Khách Rủi Ro',
        actor_type: 'CUSTOMER',
        reason: 'Khách hàng tạo đơn hàng',
        shipping_carrier: null,
        tracking_code: null,
        created_at: '2026-12-27T08:00:00',
      },
    ],
    customer_summary: {
      user_id: 'u-risk',
      name: 'Khách Rủi Ro',
      email: 'risk@example.com',
      phone: '0988777666',
      is_active: true,
      member_tier: 'SILVER',
      loyalty_points: 200,
      total_orders: 5,
      cancelled_orders: 3,
      delivered_orders: 1,
      failed_deliveries: 3,
      high_cancel_risk: true,
    },
    ...overrides,
  };
}

function renderPage(
  initialEntry: string | { pathname: string; search?: string; state?: unknown } = '/admin/orders'
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/admin/orders" element={<AdminOrderListPage />} />
        <Route path="/admin/users" element={<div>Users Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('AdminOrderListPage (TC-UC7-22, 23, 24, 26, 38)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('TC-UC8-22: lọc theo status, from_date, to_date trên URL; đổi URL thì lọc lại; Đặt lại xóa URL', async () => {
    vi.spyOn(orderAdminService, 'getOrderStats').mockResolvedValue(ok(makeStats()));
    const getOrdersSpy = vi.spyOn(orderAdminService, 'getOrders').mockResolvedValue(ok(makePage([makeOrder()])));
    const Url = () => <output data-testid="url">{useLocation().search}</output>;
    render(
      <MemoryRouter initialEntries={['/admin/orders?status=SHIPPING&from_date=2026-12-01&to_date=2026-12-28']}>
        <Link to="/admin/orders?status=ABC&from_date=2026-12-28&to_date=2026-12-01">URL sai</Link>
        <Link to="/admin/orders?status=PENDING&from_date=2026-13-45">URL khác</Link>
        <AdminOrderListPage />
        <Url />
      </MemoryRouter>
    );
    await screen.findByTestId('order-row-SPC-20261227-0001');
    expect(getOrdersSpy).toHaveBeenCalledTimes(1);
    expect(getOrdersSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'SHIPPING', from_date: '2026-12-01', to_date: '2026-12-28' })
    );

    const none = { status: '', from_date: '', to_date: '' };
    fireEvent.click(screen.getByText('URL sai'));
    await waitFor(() => expect(getOrdersSpy).toHaveBeenLastCalledWith(expect.objectContaining(none)));

    fireEvent.click(screen.getByText('URL khác'));
    await waitFor(() =>
      expect(getOrdersSpy).toHaveBeenLastCalledWith(expect.objectContaining({ ...none, status: 'PENDING' }))
    );

    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại bộ lọc' }));
    await waitFor(() => expect(getOrdersSpy).toHaveBeenLastCalledWith(expect.objectContaining(none)));
    expect(screen.getByTestId('url')).toBeEmptyDOMElement();
  });

  it('TC-UC8-22: bấm dải hoàn tiền thì bỏ lọc trạng thái và ngày đến từ Dashboard', async () => {
    vi.spyOn(orderAdminService, 'getOrderStats').mockResolvedValue(ok(makeStats({ refund_attention_count: 5 })));
    const getOrdersSpy = vi.spyOn(orderAdminService, 'getOrders').mockResolvedValue(ok(makePage([])));
    renderPage('/admin/orders?status=PENDING&from_date=2026-12-28&to_date=2026-12-28');
    fireEvent.click(await screen.findByTestId('refund-attention-banner'));
    await waitFor(() =>
      expect(getOrdersSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ refund_attention: true, status: '', from_date: '', to_date: '' })
      )
    );
  });

  it('TC-UC7-22: renders 6 KPI cards, order rows without UC7/WBS labels, and retry notice on list error', async () => {
    vi.spyOn(orderAdminService, 'getOrderStats').mockResolvedValue(ok(makeStats()));
    const getOrdersSpy = vi
      .spyOn(orderAdminService, 'getOrders')
      .mockResolvedValueOnce(ok(makePage([makeOrder()])));

    const { unmount } = renderPage();
    expect(await screen.findByTestId('order-row-SPC-20261227-0001')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-card-total')).toHaveTextContent('12');
    expect(screen.getByTestId('kpi-card-pending')).toHaveTextContent('3');
    expect(screen.getByTestId('kpi-card-confirmed')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-card-shipping')).toHaveTextContent('3');
    expect(screen.getByTestId('kpi-card-delivered')).toHaveTextContent('3');
    expect(screen.getByTestId('kpi-card-cancelled')).toHaveTextContent('1');
    expect(document.body.textContent).not.toMatch(/\bUC7\b|\bWBS\b/);
    expect(getOrdersSpy).toHaveBeenCalledTimes(1);
    unmount();

    vi.spyOn(orderAdminService, 'getOrders')
      .mockRejectedValueOnce(new Error('Mất kết nối máy chủ'))
      .mockResolvedValueOnce(ok(makePage([makeOrder()])));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Mất kết nối máy chủ');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByTestId('order-row-SPC-20261227-0001')).toBeInTheDocument();
  });

  it('TC-UC7-23: filters by KPI card click and URL ?user_id= chip', async () => {
    vi.spyOn(orderAdminService, 'getOrderStats').mockResolvedValue(ok(makeStats()));
    const getOrdersSpy = vi
      .spyOn(orderAdminService, 'getOrders')
      .mockResolvedValue(ok(makePage([makeOrder()])));

    renderPage({ pathname: '/admin/orders', search: '?user_id=u-2', state: { userName: 'Trần Minh' } });

    await waitFor(() => {
      expect(getOrdersSpy).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'u-2' }));
    });
    expect(screen.getByTestId('order-user-filter-chip')).toHaveTextContent('Đơn của Trần Minh');

    fireEvent.click(screen.getByTestId('kpi-card-pending'));
    await waitFor(() => {
      expect(getOrdersSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'PENDING', user_id: 'u-2' })
      );
    });
  });

  it('TC-UC7-24: disables confirm on UNPAID VNPAY order, defaults carrier by shipping_method, auto-generates read-only tracking code, and validates carrier selection (TC-UC7-54)', async () => {
    const unpaidVNPay = makeOrder({
      order_id: 'o-vnpay',
      order_code: 'SPC-VNPAY-1',
      status: 'PENDING',
      payment_gateway: 'VNPAY',
      payment_status: 'UNPAID',
    });
    const confirmedExpress = makeOrder({
      order_id: 'o-conf',
      order_code: 'SPC-CONF-1',
      status: 'CONFIRMED',
      payment_status: 'PAID',
      shipping_method: 'SMARTSPEED_2H',
    });
    const confirmedStandard = makeOrder({
      order_id: 'o-std',
      order_code: 'SPC-STD-1',
      status: 'CONFIRMED',
      payment_status: 'PAID',
      shipping_method: 'STANDARD_ESD',
    });

    vi.spyOn(orderAdminService, 'getOrderStats').mockResolvedValue(ok(makeStats()));
    vi.spyOn(orderAdminService, 'getOrders').mockResolvedValue(
      ok(makePage([unpaidVNPay, confirmedExpress, confirmedStandard]))
    );
    const updateSpy = vi
      .spyOn(orderAdminService, 'updateOrderStatus')
      .mockResolvedValue(ok(makeDetail({ order_id: 'o-conf', status: 'SHIPPING' })));

    renderPage();
    const vnpayRow = await screen.findByTestId('order-row-SPC-VNPAY-1');
    const confirmBtn = within(vnpayRow).getByRole('button', { name: 'Xác nhận đơn' });
    expect(confirmBtn).toBeDisabled();

    // Standard order defaults to GHN
    const stdRow = screen.getByTestId('order-row-SPC-STD-1');
    fireEvent.click(within(stdRow).getByRole('button', { name: 'Bàn giao vận chuyển' }));
    const stdModal = await screen.findByTestId('order-transition-modal');
    expect(within(stdModal).getByLabelText('Đơn vị vận chuyển')).toHaveValue(
      'Giao Hàng Nhanh (GHN)'
    );
    expect(
      (within(stdModal).getByLabelText('Mã vận đơn') as HTMLInputElement).value
    ).toMatch(/^GHN-\d{8}-[A-Z2-9]{6}$/);
    fireEvent.click(within(stdModal).getByRole('button', { name: 'Hủy bỏ' }));

    // Express order defaults to SmartSpeed 2H with SS2H-... read-only tracking code
    const confRow = screen.getByTestId('order-row-SPC-CONF-1');
    fireEvent.click(within(confRow).getByRole('button', { name: 'Bàn giao vận chuyển' }));

    const modal = await screen.findByTestId('order-transition-modal');
    const carrierSelect = within(modal).getByLabelText('Đơn vị vận chuyển');
    const trackingInput = within(modal).getByLabelText('Mã vận đơn') as HTMLInputElement;
    const regenBtn = within(modal).getByRole('button', { name: 'Tạo mã mới' });

    expect(carrierSelect).toHaveValue('SmartSpeed 2H');
    expect(trackingInput).toHaveAttribute('readonly');
    expect(trackingInput.value).toMatch(/^SS2H-\d{8}-[A-Z2-9]{6}$/);

    // Switch carrier -> tracking code updates to matching prefix
    fireEvent.change(carrierSelect, { target: { value: 'Giao Hàng Nhanh (GHN)' } });
    const firstGhnCode = trackingInput.value;
    expect(firstGhnCode).toMatch(/^GHN-\d{8}-[A-Z2-9]{6}$/);

    // Regenerate keeps GHN prefix and yields a code
    fireEvent.click(regenBtn);
    const secondGhnCode = trackingInput.value;
    expect(secondGhnCode).toMatch(/^GHN-\d{8}-[A-Z2-9]{6}$/);

    // Clearing carrier shows inline validation error immediately, disables regenerate, blocks submit
    fireEvent.change(carrierSelect, { target: { value: '' } });
    expect(trackingInput.value).toBe('');
    expect(regenBtn).toBeDisabled();
    expect(
      await within(modal).findByText('Vui lòng chọn đơn vị vận chuyển hợp lệ')
    ).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Chuyển sang đang giao' }));
    expect(updateSpy).not.toHaveBeenCalled();

    // Select valid carrier and submit -> sends generated carrier & tracking_code
    fireEvent.change(carrierSelect, { target: { value: 'Viettel Post' } });
    const submittedCode = trackingInput.value;
    expect(submittedCode).toMatch(/^VTP-\d{8}-[A-Z2-9]{6}$/);
    fireEvent.click(within(modal).getByRole('button', { name: 'Chuyển sang đang giao' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('o-conf', {
        status: 'SHIPPING',
        shipping_carrier: 'Viettel Post',
        tracking_code: submittedCode,
      });
    });
  });

  it('TC-UC7-26: drawer saves admin note, shows high risk warning, locks customer, and surfaces offline error', async () => {
    const detail = makeDetail();
    vi.spyOn(orderAdminService, 'getOrderStats').mockResolvedValue(ok(makeStats()));
    vi.spyOn(orderAdminService, 'getOrders').mockResolvedValue(ok(makePage([makeOrder()])));
    vi.spyOn(orderAdminService, 'getOrderDetail').mockResolvedValue(ok(detail));
    const noteSpy = vi
      .spyOn(orderAdminService, 'updateAdminNote')
      .mockResolvedValue(ok({ ...detail, admin_note: 'Đã gọi xác minh' }));
    const lockSpy = vi
      .spyOn(orderAdminService, 'lockCustomer')
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'Mất kết nối máy chủ' } } })
      .mockResolvedValueOnce(
        ok({
          user_id: 'u-risk',
          name: 'Khách Rủi Ro',
          email: 'risk@example.com',
          role: 'USER',
          auth_provider: 'LOCAL',
          is_active: false,
          failed_login_attempts: 0,
          is_temp_locked: false,
          order_count: 5,
          created_at: '2026-10-01T10:00:00',
        })
      );

    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '#SPC-20261227-0001' }));

    const drawer = await screen.findByTestId('order-detail-drawer');
    expect(within(drawer).getByTestId('customer-high-risk-alert')).toHaveTextContent(
      'Khách không nhận hàng 3 lần'
    );

    fireEvent.change(within(drawer).getByLabelText('Ghi chú nội bộ'), {
      target: { value: 'Đã gọi xác minh' },
    });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Lưu ghi chú' }));
    await waitFor(() => {
      expect(noteSpy).toHaveBeenCalledWith('o-1', 'Đã gọi xác minh');
    });

    fireEvent.click(within(drawer).getByRole('button', { name: 'Khóa tài khoản' }));
    const lockModal = await screen.findByTestId('lock-customer-modal');
    fireEvent.change(within(lockModal).getByLabelText('Lý do khóa (gửi cho khách hàng)'), {
      target: { value: 'Không nhận hàng nhiều lần' },
    });

    // Offline / 500 shows error inside modal, does not report success
    fireEvent.click(within(lockModal).getByRole('button', { name: 'Xác nhận khóa' }));
    expect(await within(lockModal).findByRole('alert')).toHaveTextContent('Mất kết nối máy chủ');

    // Retry succeeds
    fireEvent.click(within(lockModal).getByRole('button', { name: 'Xác nhận khóa' }));
    await waitFor(() => {
      expect(lockSpy).toHaveBeenLastCalledWith('u-risk', 'Không nhận hàng nhiều lần');
    });
    expect(await screen.findByText('Đã khóa tài khoản risk@example.com')).toBeInTheDocument();
  });

  it('TC-UC7-38: handles refund attention banner, FAILED/UNKNOWN/ACCEPTED/surplus actions, and 409 conflict refresh', async () => {
    const detail = makeDetail({
      order_id: 'o-refund',
      order_code: 'SPC-REF-1',
      status: 'CANCELLED',
      payment_status: 'REFUNDED',
      refund_attention: true,
      payment_transactions: [
        {
          transaction_id: 'tx-failed',
          gateway: 'VNPAY',
          vnp_txn_ref: 'TX-FAILED',
          amount: 1000000,
          status: 'SUCCESS',
          vnp_transaction_no: '111',
          vnp_bank_code: 'NCB',
          vnp_response_code: '00',
          refundable: true,
          refund: {
            status: 'FAILED',
            amount: 1000000,
            attempt_count: 1,
            message: 'VNPAY từ chối',
            manual_reference: null,
            requested_by_name: 'Admin',
            last_attempt_at: '2026-12-27T09:00:00',
            completed_at: null,
          },
          created_at: '2026-12-27T08:00:00',
        },
        {
          transaction_id: 'tx-unknown',
          gateway: 'VNPAY',
          vnp_txn_ref: 'TX-UNKNOWN',
          amount: 2000000,
          status: 'SUCCESS',
          vnp_transaction_no: '222',
          vnp_bank_code: 'NCB',
          vnp_response_code: '00',
          refundable: true,
          refund: {
            status: 'UNKNOWN',
            amount: 2000000,
            attempt_count: 1,
            message: 'Không nhận được kết quả từ VNPAY',
            manual_reference: null,
            requested_by_name: 'Admin',
            last_attempt_at: '2026-12-27T09:05:00',
            completed_at: null,
          },
          created_at: '2026-12-27T08:01:00',
        },
        {
          transaction_id: 'tx-accepted',
          gateway: 'VNPAY',
          vnp_txn_ref: 'TX-ACCEPTED',
          amount: 3000000,
          status: 'SUCCESS',
          vnp_transaction_no: '333',
          vnp_bank_code: 'NCB',
          vnp_response_code: '00',
          refundable: false,
          refund: {
            status: 'ACCEPTED',
            amount: 3000000,
            attempt_count: 1,
            message: 'VNPAY đã nhận yêu cầu hoàn tiền',
            manual_reference: null,
            requested_by_name: 'Admin',
            last_attempt_at: '2026-12-27T09:10:00',
            completed_at: '2026-12-27T09:10:01',
          },
          created_at: '2026-12-27T08:02:00',
        },
        {
          transaction_id: 'tx-surplus',
          gateway: 'VNPAY',
          vnp_txn_ref: 'TX-SURPLUS',
          amount: 4000000,
          status: 'SUCCESS',
          vnp_transaction_no: '444',
          vnp_bank_code: 'NCB',
          vnp_response_code: '00',
          refundable: true,
          refund: null,
          created_at: '2026-12-27T08:03:00',
        },
      ],
    });

    vi.spyOn(orderAdminService, 'getOrderStats').mockResolvedValue(
      ok(makeStats({ refund_attention_count: 2 }))
    );
    const getOrdersSpy = vi
      .spyOn(orderAdminService, 'getOrders')
      .mockResolvedValue(
        ok(
          makePage([
            makeOrder({
              order_id: 'o-refund',
              order_code: 'SPC-REF-1',
              status: 'PENDING',
              refund_attention: true,
            }),
          ])
        )
      );
    vi.spyOn(orderAdminService, 'getOrderDetail').mockResolvedValue(ok(detail));
    const refundSpy = vi
      .spyOn(orderAdminService, 'requestRefund')
      .mockResolvedValue(ok(detail));
    vi.spyOn(orderAdminService, 'updateOrderStatus').mockRejectedValueOnce({
      response: {
        status: 409,
        data: { message: 'Đơn hàng đã bị hủy trước đó' },
      },
    });

    renderPage();
    const banner = await screen.findByTestId('refund-attention-banner');
    expect(banner).toHaveTextContent('Có 2 đơn cần xử lý hoàn tiền');
    fireEvent.click(banner);
    await waitFor(() => {
      expect(getOrdersSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ refund_attention: true })
      );
    });

    fireEvent.click(await screen.findByRole('button', { name: '#SPC-REF-1' }));
    const drawer = await screen.findByTestId('order-detail-drawer');

    const failedTx = within(drawer).getByTestId('payment-tx-tx-failed');
    expect(within(failedTx).getByRole('button', { name: 'Gửi lại' })).toBeInTheDocument();
    expect(within(failedTx).getByRole('button', { name: 'Đã hoàn thủ công' })).toBeInTheDocument();

    const acceptedTx = within(drawer).getByTestId('payment-tx-tx-accepted');
    expect(within(acceptedTx).queryByRole('button', { name: 'Gửi lại' })).not.toBeInTheDocument();
    expect(within(acceptedTx).getByRole('button', { name: 'Đã hoàn thủ công' })).toBeInTheDocument();

    const surplusTx = within(drawer).getByTestId('payment-tx-tx-surplus');
    expect(within(surplusTx).getByRole('button', { name: 'Hoàn tiền' })).toBeInTheDocument();

    const unknownTx = within(drawer).getByTestId('payment-tx-tx-unknown');
    fireEvent.click(within(unknownTx).getByRole('button', { name: 'Gửi lại' }));
    const refundModal = await screen.findByTestId('refund-modal');
    const submitBtn = within(refundModal).getByRole('button', { name: 'Gửi lại' });
    expect(submitBtn).toBeDisabled();

    fireEvent.click(
      within(refundModal).getByLabelText(
        'Tôi đã kiểm tra trên trang quản trị VNPAY và khoản này chưa được hoàn'
      )
    );
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(refundSpy).toHaveBeenCalledWith('o-refund', 'tx-unknown', true);
    });

    // 409 conflict refreshes list and shows backend message
    fireEvent.click(within(drawer).getByLabelText('Đóng chi tiết đơn hàng'));
    const callsBeforeConflict = getOrdersSpy.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đơn' }));
    const transModal = await screen.findByTestId('order-transition-modal');
    fireEvent.click(within(transModal).getByRole('button', { name: 'Xác nhận đơn' }));

    expect(await screen.findByText('Đơn hàng đã bị hủy trước đó')).toBeInTheDocument();
    await waitFor(() => {
      expect(getOrdersSpy.mock.calls.length).toBeGreaterThan(callsBeforeConflict);
    });
  });
});
