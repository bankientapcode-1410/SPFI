import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PrintPreviewModal } from './PrintPreviewModal';
import { AIChatWidget } from '@/features/ai-chat/components/AIChatWidget';

const indexCss = readFileSync(resolve(__dirname, '../index.css'), 'utf8');

describe('PrintPreviewModal & print isolation rules', () => {
  beforeEach(() => {
    document.title = 'SmartPC Original';
    document.body.classList.remove('smartpc-print-active');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.body.classList.remove('smartpc-print-active');
  });

  it('TC-PRINT-01: renders in a portal directly under document.body and ref-counts body.smartpc-print-active', () => {
    const { container, rerender, unmount } = render(
      <PrintPreviewModal
        isOpen={true}
        title="Preview 1"
        printButtonLabel="In 1"
        closeAriaLabel="Đóng 1"
        modalTestId="modal-1"
        onClose={vi.fn()}
      >
        <div>Nội dung 1</div>
      </PrintPreviewModal>
    );

    const modal1 = screen.getByTestId('modal-1');
    expect(container.contains(modal1)).toBe(false);
    expect(modal1.parentElement).toBe(document.body);
    expect(modal1).toHaveClass('smartpc-print-portal');
    expect(document.body).toHaveClass('smartpc-print-active');

    const second = render(
      <PrintPreviewModal
        isOpen={true}
        title="Preview 2"
        printButtonLabel="In 2"
        closeAriaLabel="Đóng 2"
        modalTestId="modal-2"
        onClose={vi.fn()}
      >
        <div>Nội dung 2</div>
      </PrintPreviewModal>
    );

    expect(document.body).toHaveClass('smartpc-print-active');

    second.unmount();
    expect(document.body).toHaveClass('smartpc-print-active');

    rerender(
      <PrintPreviewModal
        isOpen={false}
        title="Preview 1"
        printButtonLabel="In 1"
        closeAriaLabel="Đóng 1"
        modalTestId="modal-1"
        onClose={vi.fn()}
      >
        <div>Nội dung 1</div>
      </PrintPreviewModal>
    );
    expect(document.body).not.toHaveClass('smartpc-print-active');
    expect(screen.queryByTestId('modal-1')).not.toBeInTheDocument();

    unmount();
    expect(document.body).not.toHaveClass('smartpc-print-active');
  });

  it('TC-PRINT-02: calls window.print once and swaps/restores document.title for button click and Ctrl+P events', () => {
    let titleDuringPrint = '';
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
      titleDuringPrint = document.title;
    });

    render(
      <PrintPreviewModal
        isOpen={true}
        title="Hóa đơn"
        printButtonLabel="In ngay"
        closeAriaLabel="Đóng"
        documentTitle="Hoa-don-SmartPC-TEST"
        printButtonTestId="print-btn"
        onClose={vi.fn()}
      >
        <div>Sheet</div>
      </PrintPreviewModal>
    );

    fireEvent.click(screen.getByTestId('print-btn'));
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(titleDuringPrint).toBe('Hoa-don-SmartPC-TEST');
    expect(document.title).toBe('SmartPC Original');

    window.dispatchEvent(new Event('beforeprint'));
    expect(document.title).toBe('Hoa-don-SmartPC-TEST');
    window.dispatchEvent(new Event('afterprint'));
    expect(document.title).toBe('SmartPC Original');
  });

  it('TC-PRINT-03: closes on Escape and backdrop click, not on sheet content click', () => {
    const onClose = vi.fn();
    render(
      <PrintPreviewModal
        isOpen={true}
        title="Báo giá"
        printButtonLabel="In"
        closeAriaLabel="Đóng"
        modalTestId="modal-esc"
        onClose={onClose}
      >
        <div data-testid="sheet-content">Nội dung bên trong</div>
      </PrintPreviewModal>
    );

    fireEvent.click(screen.getByTestId('sheet-content'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('modal-esc'));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('TC-PRINT-06: defines A4 @page / portal print isolation CSS and marks AIChatWidget print:hidden', () => {
    expect(indexCss).toContain('@page');
    expect(indexCss).toContain('size: A4 portrait;');
    expect(indexCss).toContain(
      'body.smartpc-print-active > :not(.smartpc-print-portal)'
    );
    expect(indexCss).toContain('display: none !important;');
    expect(indexCss).toContain('print-color-adjust: exact !important;');
    expect(indexCss).toContain('break-inside: avoid;');

    const { container } = render(<AIChatWidget />);
    const launcherWrapper = container.querySelector('.fixed.bottom-6.right-6');
    expect(launcherWrapper).toHaveClass('print:hidden');

    fireEvent.click(screen.getByTitle('Chat tư vấn cấu hình SmartPC'));
    const popupBox = container.querySelector('.fixed.bottom-6.right-4');
    expect(popupBox).toHaveClass('print:hidden');
  });
});
