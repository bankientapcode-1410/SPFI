import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CartPage } from '../pages/CartPage';
import { useCartStore } from '@/stores/useCartStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { usePCBuilderStore } from '@/stores/usePCBuilderStore';
import { SAVED_BUILDS_STORAGE_KEY } from '@/stores/useSavedBuildsStore';
import { cartService } from '@/services/cartService';

describe('TC-UC4-12: CartPage Compatibility Banner & Highlight Items', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.getState().clearCart();
    useAuthStore.getState().clearSession();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders error compatibility banner, highlights violating items, and opens PC Builder without replacing the draft (TC-UC2-56)', async () => {
    useAuthStore.getState().setSession(
      {
        access_token: 'tok-test',
        refresh_token: 'ref-test',
        token_type: 'Bearer',
        expires_in: 3600,
        redirect_to: '/',
        user: {
          user_id: 'u-1',
          name: 'Test User',
          email: 'test@smartpc.vn',
          role: 'USER',
          auth_provider: 'LOCAL',
          is_active: true,
        },
      },
      true
    );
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

    usePCBuilderStore.getState().loadFromResolved([
      {
        slot_code: 'GPU',
        quantity: 1,
        product: {
          product_id: 'p-gpu-draft',
          name: 'RTX 4070',
          brand: 'ASUS',
          category_code: 'GPU',
          category_name: 'GPU',
          image_url: '',
          price: 18000000,
          in_stock: true,
          benchmark_score: 90,
          key_specs: {},
        },
      },
    ]);
    const draftBefore = usePCBuilderStore.getState().getSelectedItemsInput();
    const savedBefore = JSON.stringify({
      version: 1,
      builds: [
        {
          slot_no: 1,
          name: 'Bản lưu',
          items: [{ product_id: 'p-cpu-1', quantity: 1 }],
          items_count: 1,
          saved_total_price: 1000,
          updated_at: '2026-12-24T03:15:00Z',
        },
      ],
    });
    localStorage.setItem(SAVED_BUILDS_STORAGE_KEY, savedBefore);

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
    expect(fixLink).toHaveAttribute('href', '/builder');

    await waitFor(() => {
      expect(screen.getByTestId('cart-item-row-p-cpu-1').className).toContain('border-red-300');
      expect(screen.getByTestId('cart-item-row-p-mb-1').className).toContain('border-red-300');
    });

    useCartStore.getState().updateItemQuantity('p-cpu-1', 3);
    useCartStore.getState().removeItem('p-mb-1');
    expect(usePCBuilderStore.getState().getSelectedItemsInput()).toEqual(draftBefore);
    expect(localStorage.getItem(SAVED_BUILDS_STORAGE_KEY)).toBe(savedBefore);
    localStorage.removeItem(SAVED_BUILDS_STORAGE_KEY);
    usePCBuilderStore.getState().clearBuild();
  });

  it('TC-UC9-08: hides voucher input for Guest and shows login prompt + stateless evaluate', async () => {
    useCartStore.getState().addBuildBundle([
      {
        product_id: 'p-cpu-guest',
        slot_code: 'CPU',
        name: 'Intel Core i5-13400F',
        category_code: 'CPU',
        image_url: '/cpu.png',
        unit_price: 5250000,
        quantity: 1,
        line_total: 5250000,
        available_stock: 5,
      },
    ]);

    const getCartSpy = vi.spyOn(cartService, 'getCart');
    const evalSpy = vi.spyOn(cartService, 'evaluateCart').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        compatibility: { is_compatible: true, errors: [], warnings: [], info: [] },
        violating_product_ids: [],
        requires_bypass_on_checkout: false,
        has_hardware_items: true,
        power_telemetry: {
          estimated_tdp_w: 115,
          recommended_psu_w: 450,
          selected_psu_wattage_w: null,
          psu_load_percent: null,
          power_status: 'NO_PSU',
        },
        builder_fix_url: '/builder?items=p-cpu-guest:1',
      },
    });

    render(
      <MemoryRouter>
        <CartPage />
      </MemoryRouter>
    );

    const prompt = await screen.findByTestId('cart-voucher-login-prompt');
    expect(prompt).toHaveTextContent(/Đăng nhập để áp dụng mã giảm giá/i);
    expect(screen.getByRole('link', { name: /Đăng nhập ngay/i })).toHaveAttribute(
      'href',
      '/login?redirect=/cart'
    );
    expect(getCartSpy).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(evalSpy).toHaveBeenCalledWith({
        items: [{ product_id: 'p-cpu-guest', quantity: 1 }],
      });
    });
  });
});
