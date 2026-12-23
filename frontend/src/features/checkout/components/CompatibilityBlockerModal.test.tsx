import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompatibilityBlockerModal } from './CompatibilityBlockerModal';

describe('TC-UC4-16: CompatibilityBlockerModal', () => {
  it('requires risk acknowledgment checkbox before enabling buy-separately CTA', () => {
    const onBack = vi.fn();
    const onConfirm = vi.fn();

    render(
      <CompatibilityBlockerModal
        isOpen={true}
        errors={[
          {
            field: 'r-socket-01',
            message: 'CPU socket LGA1700 không tương thích với Mainboard (AM5)',
          },
        ]}
        isSubmitting={false}
        onBackToCart={onBack}
        onConfirmBuySeparately={onConfirm}
      />
    );

    expect(
      screen.getByText(/CPU socket LGA1700 không tương thích/i)
    ).toBeInTheDocument();

    const confirmBtn = screen.getByTestId('confirm-buy-separately-btn');
    expect(confirmBtn).toBeDisabled();

    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    expect(confirmBtn).toBeEnabled();

    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Quay lại Giỏ hàng/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
