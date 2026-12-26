import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UserDetailModal } from './UserDetailModal';
import type { AdminUser } from '@/features/auth/types/auth.types';

describe('TC-UC7-27: UserDetailModal high cancel risk & order cross-link', () => {
  it('shows high cancel risk badge, member tier, points, and link to /admin/orders?user_id=...', () => {
    const user: AdminUser = {
      user_id: 'u-risk-1',
      name: 'Trần Văn Boom',
      email: 'boom@example.com',
      phone: '0911222333',
      address: 'Hà Nội',
      role: 'USER',
      auth_provider: 'LOCAL',
      is_active: true,
      failed_login_attempts: 0,
      is_temp_locked: false,
      order_count: 5,
      cancelled_order_count: 3,
      delivered_order_count: 2,
      failed_delivery_count: 3,
      high_cancel_risk: true,
      loyalty_points: 1200,
      member_tier: 'GOLD',
      created_at: '2026-10-01T10:00:00',
    };

    render(
      <MemoryRouter>
        <UserDetailModal user={user} onClose={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText('Hay không nhận hàng')).toBeInTheDocument();
    expect(screen.getByText(/GOLD • 1\.200 điểm/)).toBeInTheDocument();
    expect(screen.getByText(/Giao: 2 • Hủy: 3 • Không nhận: 3/)).toBeInTheDocument();

    const ordersLink = screen.getByRole('link', { name: 'Xem đơn hàng' });
    expect(ordersLink).toHaveAttribute('href', '/admin/orders?user_id=u-risk-1');
  });

  it('hides high cancel risk badge when high_cancel_risk is false', () => {
    const user: AdminUser = {
      user_id: 'u-ok-1',
      name: 'Nguyễn An',
      email: 'an@example.com',
      role: 'USER',
      auth_provider: 'LOCAL',
      is_active: true,
      failed_login_attempts: 0,
      is_temp_locked: false,
      order_count: 2,
      cancelled_order_count: 1,
      delivered_order_count: 1,
      failed_delivery_count: 0,
      high_cancel_risk: false,
      created_at: '2026-10-01T10:00:00',
    };

    render(
      <MemoryRouter>
        <UserDetailModal user={user} onClose={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.queryByText('Hay không nhận hàng')).not.toBeInTheDocument();
  });
});
