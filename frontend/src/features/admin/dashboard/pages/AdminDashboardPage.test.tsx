import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import { serverError } from '@/test/apiErrors';
import { makeDashboard, makeEmptyDashboard } from '@/test/dashboardFixture';
import { AdminDashboardPage } from './AdminDashboardPage';
import type { DashboardData } from '../types/dashboard.types';

const BASE_URL = '/api/v1/admin/dashboard';
const EMPTY = 'Không có dữ liệu trong khoảng thời gian đã chọn';
const ok = (data: DashboardData) => ({ data: { success: true, status_code: 200, message: 'OK', data } });

const Url = () => <output data-testid="url">{useLocation().search}</output>;
const renderPage = (url = '/admin/dashboard') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AdminDashboardPage />
      <Url />
    </MemoryRouter>
  );
const card = (name: string) => within(screen.getByRole('region', { name }));

describe('AdminDashboardPage', () => {
  const get = vi.spyOn(apiClient, 'get');

  beforeEach(() => {
    get.mockReset().mockResolvedValue(ok(makeDashboard()) as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('hiện các thẻ số, mặc định tháng này', async () => {
    renderPage('/admin/dashboard?period=SAI');
    expect(await screen.findByText('+26,9%')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(BASE_URL, expect.objectContaining({ params: { period: 'THIS_MONTH' } }));
    expect(screen.getByRole('button', { name: 'Tháng này' })).toHaveAttribute('aria-pressed', 'true');
    expect(card('Doanh thu').getByText(/152\.300\.000/)).toBeInTheDocument();
    expect(card('Doanh thu').getByText('so với cùng kỳ tháng trước')).toBeInTheDocument();
    expect(card('Đơn đã thanh toán').getByText('12')).toBeInTheDocument();
    expect(card('Đơn hàng mới').getByText('20')).toBeInTheDocument();
    expect(card('Tỷ lệ tương thích').getByText('92,5%')).toBeInTheDocument();
    expect(card('Tỷ lệ tương thích').getByText('370/400 lượt kiểm tra')).toBeInTheDocument();
    expect(card('Lỗi tương thích thường gặp').getByText('21 lượt')).toBeInTheDocument();
    expect(screen.getByText('01/12/2026 – 03/12/2026 · Cập nhật lúc 14:05')).toBeInTheDocument();
  });

  it('TC-UC8-14: kỳ trống hiện thông báo thay cho biểu đồ, không hiện NaN', async () => {
    get.mockResolvedValue(ok(makeEmptyDashboard()) as never);
    const { container } = renderPage();
    await screen.findByText('Kỳ trước chưa có doanh thu');
    for (const name of ['Doanh thu theo thời gian', 'Trạng thái đơn hàng', 'Linh kiện bán chạy']) {
      expect(card(name).getByText(EMPTY)).toBeInTheDocument();
    }
    expect(card('Tỷ lệ tương thích').getByText('—')).toBeInTheDocument();
    expect(card('Sắp hết hàng').getByText('Không có sản phẩm nào sắp hết hàng')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('TC-UC8-15: đổi kỳ nhanh thì hiện kỳ chọn sau, dù kết quả trước về muộn', async () => {
    renderPage();
    await screen.findByText('+26,9%');
    const resolvers: Record<string, () => void> = {};
    get.mockImplementation(((_url: string, config: { params: { period: DashboardData['period'] } }) =>
      new Promise((resolve) => {
        const { period } = config.params;
        const total = period === 'TODAY' ? 111 : 222;
        resolvers[period] = () =>
          resolve(ok(makeDashboard({ period, orders: { ...makeDashboard().orders, total } })));
      })) as never);

    fireEvent.click(screen.getByRole('button', { name: 'Hôm nay' }));
    fireEvent.click(screen.getByRole('button', { name: 'Năm nay' }));
    await act(async () => resolvers.THIS_YEAR());
    await act(async () => resolvers.TODAY());

    expect(card('Đơn hàng mới').getByText('222')).toBeInTheDocument();
    expect(screen.getByText('so với cùng kỳ năm trước')).toBeInTheDocument();
    expect(screen.getByTestId('url')).toHaveTextContent('?period=THIS_YEAR');
  });

  it('TC-UC8-17: trạng thái đơn và sản phẩm dẫn tới trang quản lý đã lọc sẵn', async () => {
    renderPage();
    await screen.findByText('+26,9%');
    expect(card('Trạng thái đơn hàng').getByRole('link', { name: /Đang giao hàng/ })).toHaveAttribute(
      'href',
      '/admin/orders?status=SHIPPING&from_date=2026-12-01&to_date=2026-12-03'
    );
    expect(card('Linh kiện bán chạy').getByRole('link', { name: /i5-14600K/ })).toHaveAttribute(
      'href',
      '/admin/products?product_id=p-1'
    );
    expect(card('Sắp hết hàng').getByRole('link', { name: /RM850e/ })).toHaveAttribute(
      'href',
      '/admin/products?product_id=p-9'
    );
  });

  it('TC-UC8-18: tải lỗi thì báo lý do và cho thử lại; đổi kỳ lỗi thì không giữ số của kỳ cũ', async () => {
    get.mockRejectedValueOnce(serverError(500, 'INTERNAL_SERVER_ERROR', 'Hệ thống đang bận'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Hệ thống đang bận');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText('+26,9%');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    get.mockRejectedValueOnce(serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi kỳ mới'));
    fireEvent.click(screen.getByRole('button', { name: 'Quý này' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Lỗi kỳ mới');
    expect(screen.queryByText('+26,9%')).not.toBeInTheDocument();
  });

  it('TC-UC8-18: tự tải lại mỗi 60 giây khi tab đang mở, lỗi thì giữ số cũ', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await screen.findByText('+26,9%');

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(get).toHaveBeenCalledTimes(1);

    visibility.mockReturnValue('visible');
    get.mockRejectedValueOnce(serverError(500, 'INTERNAL_SERVER_ERROR', 'Mất kết nối'));
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(get).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('alert')).toHaveTextContent('Mất kết nối');
    expect(screen.getByText('+26,9%')).toBeInTheDocument();
    visibility.mockRestore();
  });

  it('TC-UC8-18: xuất Excel tải file về; lỗi thì đọc được lý do trong Blob', async () => {
    renderPage();
    await screen.findByText('+26,9%');
    const createObjectURL = vi.fn(() => 'blob:report');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('Bao-cao-MTPC-2026-12-01_2026-12-03.xlsx');
    });
    const exportExcel = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Xuất báo cáo' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    };

    get.mockResolvedValueOnce({
      data: new Blob(['x']),
      headers: { 'content-disposition': 'attachment; filename="Bao-cao-MTPC-2026-12-01_2026-12-03.xlsx"' },
    } as never);
    exportExcel();
    expect(screen.getByRole('button', { name: 'Đang tạo file...' })).toBeDisabled();
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(get).toHaveBeenLastCalledWith(`${BASE_URL}/export`, {
      params: { period: 'THIS_MONTH' },
      responseType: 'blob',
    });

    const body = JSON.stringify({ message: 'Không tạo được báo cáo' });
    const blob = Object.assign(new Blob([body]), { text: () => Promise.resolve(body) });
    get.mockRejectedValueOnce(Object.assign(new Error('500'), { response: { status: 500, data: blob } }));
    await screen.findByRole('button', { name: 'Xuất báo cáo' });
    exportExcel();
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tạo được báo cáo');
    click.mockRestore();
  });

  it('TC-UC8-19: bản xem trước PDF giữ số liệu lúc mở khi trang tải lại', async () => {
    renderPage();
    await screen.findByText('+26,9%');
    fireEvent.click(screen.getByRole('button', { name: 'Xuất báo cáo' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'PDF' }));
    const modal = within(screen.getByTestId('dashboard-report-modal'));
    expect(modal.getByText('BÁO CÁO DOANH THU & ĐƠN HÀNG')).toBeInTheDocument();
    expect(modal.getByText('Tổng doanh thu: 152.300.000 ₫')).toBeInTheDocument();

    get.mockResolvedValue(ok(makeEmptyDashboard()) as never);
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
    await screen.findByText('Kỳ trước chưa có doanh thu');
    expect(modal.getByText('Tổng doanh thu: 152.300.000 ₫')).toBeInTheDocument();
  });
});
