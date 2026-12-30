import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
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
        printButtonLabel="Tải xuống PDF"
        closeAriaLabel="Đóng 1"
        modalTestId="modal-1"
        onDownloadPdf={vi.fn()}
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
        printButtonLabel="Tải xuống PDF"
        closeAriaLabel="Đóng 2"
        modalTestId="modal-2"
        onDownloadPdf={vi.fn()}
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
        printButtonLabel="Tải xuống PDF"
        closeAriaLabel="Đóng 1"
        modalTestId="modal-1"
        onDownloadPdf={vi.fn()}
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

  it('TC-PRINT-02: calls onDownloadPdf once without calling window.print, shows loading state, and preserves Ctrl+P title swap', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    let resolvePdf!: () => void;
    const onDownloadPdf = vi.fn(
      () =>
        new Promise<void>((resolvePromise) => {
          resolvePdf = resolvePromise;
        })
    );

    render(
      <PrintPreviewModal
        isOpen={true}
        title="Hóa đơn"
        printButtonLabel="Tải xuống PDF"
        closeAriaLabel="Đóng"
        documentTitle="Hoa-don-SmartPC-TEST"
        printButtonTestId="print-btn"
        onDownloadPdf={onDownloadPdf}
        onClose={vi.fn()}
      >
        <div>Sheet</div>
      </PrintPreviewModal>
    );

    const button = screen.getByTestId('print-btn');
    fireEvent.click(button);

    expect(onDownloadPdf).toHaveBeenCalledTimes(1);
    expect(printSpy).not.toHaveBeenCalled();
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Đang tạo PDF...');

    resolvePdf();
    await waitFor(() => {
      expect(button).not.toBeDisabled();
      expect(button).toHaveTextContent('Tải xuống PDF');
    });

    window.dispatchEvent(new Event('beforeprint'));
    expect(document.title).toBe('Hoa-don-SmartPC-TEST');
    window.dispatchEvent(new Event('afterprint'));
    expect(document.title).toBe('SmartPC Original');
  });

  it('TC-PRINT-03: closes on Escape/backdrop click, ignores sheet click, and shows inline error alert on PDF failure', async () => {
    const onClose = vi.fn();
    const onDownloadPdf = vi.fn().mockRejectedValue(new Error('PDF failed'));

    render(
      <PrintPreviewModal
        isOpen={true}
        title="Báo giá"
        printButtonLabel="Tải xuống PDF"
        closeAriaLabel="Đóng"
        modalTestId="modal-esc"
        printButtonTestId="download-fail-btn"
        onDownloadPdf={onDownloadPdf}
        onClose={onClose}
      >
        <div data-testid="sheet-content">Nội dung bên trong</div>
      </PrintPreviewModal>
    );

    fireEvent.click(screen.getByTestId('download-fail-btn'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không thể tạo file PDF. Vui lòng thử lại.');
    expect(onClose).not.toHaveBeenCalled();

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

    fireEvent.click(screen.getByTitle('Chat tư vấn cấu hình MTPC'));
    const popupBox = container.querySelector('.fixed.bottom-6.right-4');
    expect(popupBox).toHaveClass('print:hidden');
  });
});
