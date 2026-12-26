import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ProductSummaryDTO } from '@/features/product-catalog/types/product.types';
import { ProductCard } from '@/features/product-catalog/components/ProductCard';
import { cartService } from '@/services/cartService';
import { productService } from '@/services/productService';
import apiClient from '@/services/apiClient';
import { serverError } from '@/test/apiErrors';
import { useCartStore } from '@/stores/useCartStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { AddToCartSuccessModal } from './AddToCartSuccessModal';
import { selectRecommendedProducts } from '../utils/cartRecommendations';

const makeProduct = (
  overrides: Partial<ProductSummaryDTO> & {
    product_id: string;
    category_code: string;
  }
): ProductSummaryDTO => ({
  name: `Sản phẩm ${overrides.product_id}`,
  brand: 'ASUS',
  category_name: overrides.category_code,
  image_url: '',
  price: 4_500_000,
  in_stock: true,
  benchmark_score: 90,
  key_specs: {},
  ...overrides,
});

describe('TC-UC4-06b: AddToCartSuccessModal & Đề xuất Sản phẩm khác', () => {
  const cpuProduct = makeProduct({
    product_id: 'prod-cpu-1',
    name: 'CPU Intel Core i5-14600K',
    brand: 'Intel',
    category_code: 'CPU',
    category_name: 'Vi xử lý (CPU)',
    price: 7_990_000,
    benchmark_score: 180,
  });

  const moboProduct = makeProduct({
    product_id: 'prod-mobo-1',
    name: 'Mainboard ASUS ROG STRIX B760-A',
    category_code: 'MOTHERBOARD',
    category_name: 'Bo mạch chủ',
    price: 5_490_000,
    benchmark_score: 120,
  });

  const coolerProduct = makeProduct({
    product_id: 'prod-cooler-1',
    name: 'Tản nhiệt DeepCool AK620',
    category_code: 'CPU_COOLER',
    category_name: 'Tản nhiệt CPU',
    price: 1_490_000,
    benchmark_score: 110,
  });

  const ramProduct = makeProduct({
    product_id: 'prod-ram-1',
    name: 'RAM Corsair Vengeance 32GB DDR5',
    category_code: 'RAM',
    category_name: 'Bộ nhớ trong (RAM)',
    price: 3_190_000,
    benchmark_score: 115,
  });

  const ssdProduct = makeProduct({
    product_id: 'prod-ssd-1',
    name: 'SSD Samsung 990 PRO 1TB NVMe',
    category_code: 'SSD_M2',
    category_name: 'Ổ cứng SSD M.2',
    price: 2_890_000,
    benchmark_score: 130,
  });

  const outOfStockGpu = makeProduct({
    product_id: 'prod-gpu-oos',
    name: 'VGA RTX 4090 Hết Hàng',
    category_code: 'GPU',
    category_name: 'Card đồ họa',
    price: 49_000_000,
    in_stock: false,
    benchmark_score: 300,
  });

  const catalog = [
    cpuProduct,
    moboProduct,
    coolerProduct,
    ramProduct,
    ssdProduct,
    outOfStockGpu,
  ];

  beforeEach(() => {
    localStorage.clear();
    useCartStore.getState().clearCart();
    useAuthStore.getState().clearSession();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    useCartStore.getState().clearCart();
    useAuthStore.getState().clearSession();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('selectRecommendedProducts ưu tiên danh mục bổ trợ, loại trừ SP vừa thêm, SP đã trong giỏ và SP hết hàng', () => {
    const recs = selectRecommendedProducts(
      catalog,
      [{ product_id: cpuProduct.product_id, category_code: 'CPU' }],
      [cpuProduct.product_id],
      'PRODUCT',
      4
    );

    expect(recs).toHaveLength(4);
    expect(recs.map((p) => p.category_code)).toEqual([
      'MOTHERBOARD',
      'CPU_COOLER',
      'RAM',
      'SSD_M2',
    ]);
    expect(recs.some((p) => p.product_id === cpuProduct.product_id)).toBe(false);
    expect(recs.some((p) => p.product_id === outOfStockGpu.product_id)).toBe(false);
  });

  it('mở popup thành công khi bấm Thêm giỏ trên ProductCard, hiển thị đề xuất và cho phép thêm nhanh SP đề xuất ngay trong popup', async () => {
    useAuthStore.getState().setSession(
      {
        access_token: 'tok-1',
        refresh_token: 'ref-1',
        token_type: 'Bearer',
        expires_in: 3600,
        redirect_to: '/',
        user: {
          user_id: 'u-1',
          name: 'Member',
          email: 'member@smartpc.vn',
          role: 'USER',
          auth_provider: 'LOCAL',
          is_active: true,
        },
      },
      true
    );
    vi.spyOn(productService, 'getProducts').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        content: catalog,
        page: 0,
        size: 48,
        total_elements: catalog.length,
        total_pages: 1,
        first: true,
        last: true,
      },
    });

    const addItemSpy = vi
      .spyOn(cartService, 'addItem')
      .mockImplementation(async (productId, quantity = 1) => {
        const found = catalog.find((p) => p.product_id === productId)!;
        const existingItems = useCartStore.getState().items;
        const merged = [
          ...existingItems.map((it) => ({
            cart_item_id: `ci-${it.product_id}`,
            product_id: it.product_id,
            name: it.name,
            brand: it.brand,
            category_code: it.category_code,
            category_name: it.category_name,
            image_url: it.image_url,
            unit_price: it.unit_price,
            quantity: it.quantity,
            line_total: it.line_total,
            available_stock: it.available_stock,
            is_selected: true,
            is_available: true,
            stock_insufficient: false,
          })),
          {
            cart_item_id: `ci-${found.product_id}`,
            product_id: found.product_id,
            name: found.name,
            brand: found.brand,
            category_code: found.category_code,
            category_name: found.category_name,
            image_url: found.image_url,
            unit_price: found.price,
            quantity,
            line_total: found.price * quantity,
            available_stock: 10,
            is_selected: true,
            is_available: true,
            stock_insufficient: false,
          },
        ];

        const totalQty = merged.reduce((s, i) => s + i.quantity, 0);
        const subtotal = merged.reduce((s, i) => s + i.line_total, 0);

        return {
          success: true,
          status_code: 200,
          message: 'OK',
          data: {
            cart_id: 'cart-demo-1',
            total_items_count: totalQty,
            selected_items_count: totalQty,
            selected_subtotal: subtotal,
            has_stock_issues: false,
            items: merged,
          },
        };
      });

    render(
      <MemoryRouter>
        <ProductCard product={cpuProduct} />
        <AddToCartSuccessModal />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('add-to-cart-success-modal')).not.toBeInTheDocument();

    // 1. Click "Thêm giỏ" trên ProductCard
    fireEvent.click(screen.getByRole('button', { name: /Thêm giỏ/i }));

    // 2. Popup xuất hiện với thông báo thành công & thông tin CPU vừa thêm
    const modal = await screen.findByTestId('add-to-cart-success-modal');
    expect(modal).toBeInTheDocument();
    expect(modal).toHaveTextContent('Đã thêm vào giỏ hàng thành công!');
    expect(screen.getByTestId('add-to-cart-popup-added-section')).toHaveTextContent(
      cpuProduct.name
    );
    expect(screen.getByTestId('add-to-cart-popup-view-cart-btn')).toHaveAttribute(
      'href',
      '/cart'
    );

    // 3. Hiển thị đúng 4 sản phẩm đề xuất bổ trợ
    const recCards = await screen.findAllByTestId('recommended-product-card');
    expect(recCards).toHaveLength(4);
    expect(screen.getByTestId('add-to-cart-popup-recommendations')).toHaveTextContent(
      moboProduct.name
    );

    // 4. Bấm "+ Thêm" ngay trên sản phẩm đề xuất (Mainboard) -> tăng giỏ hàng & đổi trạng thái nút thành "Đã thêm"
    const recAddBtn = screen.getByTestId(`recommended-add-btn-${moboProduct.product_id}`);
    fireEvent.click(recAddBtn);

    await waitFor(() => {
      expect(addItemSpy).toHaveBeenCalledWith(moboProduct.product_id, 1);
      expect(recAddBtn).toHaveTextContent('Đã thêm');
      expect(recAddBtn).toBeDisabled();
    });
    expect(screen.getByTestId('add-to-cart-popup-total-count')).toHaveTextContent('2');

    // 5. Bấm "Tiếp tục mua sắm" -> đóng popup
    fireEvent.click(screen.getByTestId('add-to-cart-popup-continue-btn'));
    expect(screen.queryByTestId('add-to-cart-success-modal')).not.toBeInTheDocument();
  });
});

describe('AddToCartSuccessModal API errors (TC-PROD-45)', () => {
  beforeEach(() => {
    useCartStore.getState().clearCart();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    useCartStore.getState().clearCart();
    vi.restoreAllMocks();
  });

  it('gợi ý mua kèm trả 500 báo không tải được gợi ý, không báo chưa có sản phẩm đề xuất', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(
      serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi tải sản phẩm gợi ý')
    );

    useCartStore.getState().openAddToCartPopup({
      source: 'PRODUCT',
      addedTotalQuantity: 1,
      addedItems: [
        {
          product_id: 'cpu-1',
          name: 'Intel Core i5-14400F',
          category_code: 'CPU',
          image_url: '',
          price: 5_000_000,
          quantity: 1,
        },
      ],
    });

    render(
      <MemoryRouter>
        <AddToCartSuccessModal />
      </MemoryRouter>
    );

    expect(screen.getByText('Đã thêm vào giỏ hàng thành công!')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tải được sản phẩm gợi ý.'
    );
    expect(
      screen.queryByText('Hiện chưa có sản phẩm đề xuất bổ sung nào khác.')
    ).not.toBeInTheDocument();
  });
});
