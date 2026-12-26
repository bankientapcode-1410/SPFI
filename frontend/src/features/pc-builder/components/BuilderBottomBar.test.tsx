import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BuilderBottomBar } from './BuilderBottomBar';

describe('BuilderBottomBar CHECK_PENDING & CHECK_FAILED (TC-UC2-67)', () => {
  afterEach(() => {
    cleanup();
  });

  it('CHECK_PENDING khóa nút và hiện huy hiệu đang đánh giá ngay cả khi isEvaluating=false', () => {
    const onAddToCart = vi.fn();
    render(
      <BuilderBottomBar
        gateStatus="CHECK_PENDING"
        totalPrice={5_000_000}
        selectedCoreSlots={1}
        totalItemsCount={1}
        isEvaluating={false}
        onAddToCart={onAddToCart}
      />
    );

    const cta = screen.getByTestId('builder-gate-cta-btn');
    expect(cta).toBeDisabled();
    expect(cta).toHaveTextContent('Đang kiểm tra tương thích...');
    expect(cta).toHaveAttribute('title', 'Vui lòng chờ kiểm tra xong');
    expect(screen.getByTestId('builder-gate-status-badge')).toHaveTextContent(
      'Đang đánh giá...'
    );
  });

  it('CHECK_FAILED hiện cảnh báo hổ phách, vẫn cho bấm thêm vào giỏ', () => {
    const onAddToCart = vi.fn();
    render(
      <BuilderBottomBar
        gateStatus="CHECK_FAILED"
        totalPrice={5_000_000}
        selectedCoreSlots={1}
        totalItemsCount={1}
        isEvaluating={false}
        onAddToCart={onAddToCart}
      />
    );

    const cta = screen.getByTestId('builder-gate-cta-btn');
    expect(cta).toBeEnabled();
    expect(cta).toHaveTextContent('Thêm vào giỏ (chưa kiểm tra)');
    expect(cta.className).toContain('bg-amber-500');
    expect(screen.getByTestId('builder-gate-status-badge')).toHaveTextContent(
      'Chưa kiểm tra được tương thích'
    );

    fireEvent.click(cta);
    expect(onAddToCart).toHaveBeenCalledTimes(1);
  });
});
