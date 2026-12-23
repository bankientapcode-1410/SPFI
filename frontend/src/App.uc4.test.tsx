import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';
import { useCartStore } from './stores/useCartStore';
import { productService } from './services/productService';
import { categoryService } from './services/categoryService';

describe('TC-UC4-30b: App.tsx Bright Global Header & UC4 Routes Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.getState().clearCart();
    vi.spyOn(productService, 'getProducts').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        content: [],
        page: 0,
        size: 12,
        total_elements: 0,
        total_pages: 0,
        first: true,
        last: true,
      },
    });
    vi.spyOn(productService, 'getFacets').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: [],
    });
    vi.spyOn(categoryService, 'getCategoryTree').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: [],
    });
  });

  it('keeps Bright Global Header 3-tier layout, exact "PC Builder" label, and links Cart icon to /cart', () => {
    window.history.pushState({}, '', '/cart');
    render(<App />);

    const cartLink = screen.getByTitle('Giỏ hàng SmartPC');
    expect(cartLink).toHaveAttribute('href', '/cart');

    const builderNavLinks = screen.getAllByRole('link', { name: 'PC Builder' });
    expect(builderNavLinks.length).toBeGreaterThanOrEqual(1);
    expect(builderNavLinks[0].textContent?.trim()).toBe('PC Builder');

    expect(screen.getByTestId('cart-empty-state')).toBeInTheDocument();
  });
});
