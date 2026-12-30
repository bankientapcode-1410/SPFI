import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { makeDashboard } from '@/test/dashboardFixture';
import { formatCompactVnd, niceAxisTicks } from '../utils/dashboardFormat';
import { OrderStatusDonut } from './OrderStatusDonut';
import { RevenueLineChart } from './RevenueLineChart';

const { revenue_series: series, orders } = makeDashboard();
const renderDonut = (byStatus = orders.by_status) =>
  render(
    <MemoryRouter>
      <OrderStatusDonut
        total={byStatus.reduce((sum, item) => sum + item.count, 0)}
        byStatus={byStatus}
        fromDate="2026-12-01"
        toDate="2026-12-03"
      />
    </MemoryRouter>
  );

describe('TC-UC8-16: biểu đồ Dashboard', () => {
  it('đường doanh thu: phím mũi tên hiện đúng mốc, có bảng số liệu', () => {
    render(<RevenueLineChart points={series.points} granularity="DAY" />);
    expect(screen.getByTestId('revenue-line').getAttribute('d')).not.toMatch(/NaN/);
    expect(screen.queryByTestId('revenue-tooltip')).not.toBeInTheDocument();

    const chart = screen.getByRole('group', { name: /Biểu đồ doanh thu/ });
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(screen.getByTestId('revenue-tooltip')).toHaveTextContent('03/12/2026');
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(screen.getByTestId('revenue-tooltip')).toHaveTextContent(/01\/12\/2026.*100\.000\.000.*8 đơn/);

    fireEvent.click(screen.getByRole('button', { name: 'Xem bảng số liệu' }));
    expect(screen.getAllByRole('row')).toHaveLength(4);
  });

  it('một mốc duy nhất thì vẽ chấm', () => {
    render(<RevenueLineChart points={series.points.slice(0, 1)} granularity="DAY" />);
    expect(screen.getByTestId('revenue-single-point').getAttribute('cy')).not.toBe('NaN');
    expect(screen.queryByTestId('revenue-line')).not.toBeInTheDocument();
  });

  it('vòng tròn: đủ 5 phần, chú giải có tên và số', () => {
    renderDonut();
    expect(screen.getByTestId('order-status-donut').querySelectorAll('circle')).toHaveLength(5);
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Chờ xác nhận315%',
      'Đã xác nhận210%',
      'Đang giao hàng315%',
      'Giao thành công1050%',
      'Đã hủy210%',
    ]);
  });

  it('vòng tròn: một trạng thái thì khép kín, không có khe', () => {
    renderDonut(orders.by_status.map((s) => ({ ...s, count: s.status === 'PENDING' ? 4 : 0 })));
    const [length, rest] = screen.getByTestId('donut-PENDING').getAttribute('stroke-dasharray')!.split(' ').map(Number);
    expect(length).toBeCloseTo(2 * Math.PI * 76);
    expect(rest).toBeCloseTo(0);
    expect(screen.getAllByRole('link')).toHaveLength(5);
  });

  it('trục dọc chia mức tròn, nhãn gọn', () => {
    expect(niceAxisTicks(0)).toEqual([0, 1]);
    expect(niceAxisTicks(100_000_000).at(-1)).toBe(100_000_000);
    expect(niceAxisTicks(418_000_000)).toEqual([0, 1e8, 2e8, 3e8, 4e8, 5e8]);
    expect([850_000, 20_000_000, 1_200_000_000].map(formatCompactVnd)).toEqual(['850 N', '20 Tr', '1,2 Tỷ']);
  });
});
