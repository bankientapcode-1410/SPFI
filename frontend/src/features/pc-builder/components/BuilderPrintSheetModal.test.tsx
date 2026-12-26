import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  createEmptyCoreSlots,
  createEmptyPeripherals,
} from '@/features/pc-builder/constants/slotConfig';
import { BuilderPrintSheetModal } from './BuilderPrintSheetModal';

describe('BuilderPrintSheetModal', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.body.classList.remove('smartpc-print-active');
  });

  it('TC-UC2-67: khi evaluation=null hiện Chưa đánh giá tương thích và công suất — (không hiện 0W)', () => {
    const coreSlots = createEmptyCoreSlots();
    coreSlots.CPU = [
      {
        product: {
          product_id: 'cpu-1',
          name: 'Intel Core i5-14400F',
          brand: 'INTEL',
          category_code: 'CPU',
          category_name: 'CPU',
          image_url: '',
          price: 5_000_000,
          in_stock: true,
          benchmark_score: 80,
          key_specs: {},
        },
        quantity: 1,
      },
    ];

    render(
      <BuilderPrintSheetModal
        isOpen={true}
        coreSlots={coreSlots}
        peripherals={createEmptyPeripherals()}
        evaluation={null}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText('Chưa đánh giá tương thích')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('0W')).not.toBeInTheDocument();
  });

  it('TC-PRINT-05: renders via portal with #smartpc-print-sheet, removes legacy inline style, prints and cleans up body class', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const onClose = vi.fn();
    const coreSlots = createEmptyCoreSlots();
    coreSlots.CPU = [
      {
        product: {
          product_id: 'cpu-1',
          name: 'Intel Core i5-14400F',
          brand: 'INTEL',
          category_code: 'CPU',
          category_name: 'CPU',
          image_url: '',
          price: 5_000_000,
          in_stock: true,
          benchmark_score: 80,
          key_specs: {},
        },
        quantity: 1,
      },
    ];

    const { container, unmount } = render(
      <BuilderPrintSheetModal
        isOpen={true}
        coreSlots={coreSlots}
        peripherals={createEmptyPeripherals()}
        evaluation={null}
        onClose={onClose}
      />
    );

    const modal = screen.getByTestId('builder-print-sheet-modal');
    expect(container.contains(modal)).toBe(false);
    expect(modal.parentElement).toBe(document.body);
    expect(modal).toHaveClass('smartpc-print-portal');
    expect(document.body).toHaveClass('smartpc-print-active');

    const sheet = document.getElementById('smartpc-print-sheet');
    expect(sheet).not.toBeNull();
    expect(sheet).toHaveClass('smartpc-print-dialog');
    expect(modal.querySelector('style')).toBeNull();
    expect(screen.getByText('SmartPC Vietnam', { selector: 'span.font-semibold' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('print-sheet-trigger-btn'));
    expect(printSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('print-sheet-close-btn'));
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.body).not.toHaveClass('smartpc-print-active');
  });
});
