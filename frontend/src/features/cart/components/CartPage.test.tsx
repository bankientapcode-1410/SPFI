import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CartPage } from '../pages/CartPage';
import { useCartStore } from '@/stores/useCartStore';
import { cartService } from '@/services/cartService';

describe('TC-UC4-12: CartPage Compatibility Banner & Highlight Items', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.getState().clearCart();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders error compatibility banner, highlights violating items, and links to PC Builder fix URL', async () => {
    const serverItems = [
      {
        cart_item_id: 'ci-1',
        product_id: 'p-cpu-1',
        name: 'Intel Core i5-13400F',
        brand: 'INTEL',
        category_code: 'CPU',
        category_name: 'CPU',
        image_url: '/cpu.png',
        unit_price: 5250000,
        quantity: 1,
        line_total: 5250000,
        available_stock: 10,
        is_selected: true,
        is_available: true,
        stock_insufficient: false,
      },
      {
        cart_item_id: 'ci-2',
        product_id: 'p-mb-1',
        name: 'ASUS ROG X670E',
        brand: 'ASUS',
        category_code: 'MOTHERBOARD',
        category_name: 'Mainboard',
        image_url: '/mb.png',
        unit_price: 8900000,
        quantity: 1,
        line_total: 8900000,
        available_stock: 5,
        is_selected: true,
        is_available: true,
        stock_insufficient: false,
      },
    ];

    vi.spyOn(cartService, 'getCart').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        cart_id: 'cart-1',
        total_items_count: 2,
        selected_items_count: 2,
        selected_subtotal: 14150000,
        has_stock_issues: false,
        items: serverItems,
      },
    });

    vi.spyOn(cartService, 'evaluateCart').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        compatibility: {
          is_compatible: false,
          errors: [
            {
              rule_id: 'r-socket-01',
              rule_name: 'CPU-Motherboard Socket Match',
              severity: 'ERROR',
              message: 'CPU socket LGA1700 không tương thích với Mainboard (hỗ trợ: AM5)',
              source_product: { id: 'p-cpu-1', name: 'Intel Core i5-13400F' },
              target_product: { id: 'p-mb-1', name: 'ASUS ROG X670E' },
            },
          ],
          warnings: [],
          info: [],
        },
        violating_product_ids: ['p-cpu-1', 'p-mb-1'],
        requires_bypass_on_checkout: true,
        has_hardware_items: true,
        power_telemetry: {
          estimated_tdp_w: 180,
          recommended_psu_w: 450,
          selected_psu_wattage_w: 650,
          psu_load_percent: 27.7,
          power_status: 'SAFE',
        },
        builder_fix_url: '/builder?items=p-cpu-1:1,p-mb-1:1',
      },
    });

    render(
      <MemoryRouter>
        <CartPage />
      </MemoryRouter>
    );

    const banner = await screen.findByTestId('cart-compat-banner-error');
    expect(banner).toHaveTextContent(/CPU socket LGA1700/i);

    const fixLink = screen.getByRole('link', { name: /Chỉnh sửa trong PC Builder/i });
    expect(fixLink).toHaveAttribute('href', '/builder?items=p-cpu-1:1,p-mb-1:1');

    await waitFor(() => {
      expect(screen.getByTestId('cart-item-row-p-cpu-1').className).toContain('border-red-300');
      expect(screen.getByTestId('cart-item-row-p-mb-1').className).toContain('border-red-300');
    });
  });
});
