import { describe, expect, it } from 'vitest';
import {
  buildSmartPcPdf,
  formatPdfVnd,
  sanitizePdfFilename,
} from './smartPcPdf';
import { buildOrderInvoicePdfConfig } from '@/features/checkout/utils/orderInvoicePdf';
import { buildBuilderQuotePdfConfig } from '@/features/pc-builder/utils/builderQuotePdf';
import {
  createEmptyCoreSlots,
  createEmptyPeripherals,
} from '@/features/pc-builder/constants/slotConfig';
import type { OrderResponseDTO } from '@/features/checkout/types/checkout.types';

describe('smartPcPdf toolkit & document mappers', () => {
  it('TC-PRINT-07: sanitizes filenames, normalizes VND spaces, registers Roboto fonts, and renders multi-page Vietnamese PDF', async () => {
    expect(sanitizePdfFilename('../Hoa-don/SmartPC:2026*01?.pdf')).toBe(
      'Hoa-donSmartPC202601.pdf'
    );
    expect(sanitizePdfFilename('   ')).toBe('MTPC-document.pdf');
    expect(sanitizePdfFilename('Bao gia cau hinh PC')).toBe(
      'Bao-gia-cau-hinh-PC.pdf'
    );

    const formatted = formatPdfVnd(5250000);
    expect(formatted).not.toMatch(/\u00A0|\u202F/);
    expect(formatted).toContain('5.250.000');

    const rows = Array.from({ length: 42 }, (_, idx) => [
      idx + 1,
      `Bộ vi xử lý Intel Core i5 thế hệ ${idx + 1} (Chính hãng)`,
      1,
      formatPdfVnd(5250000),
      formatPdfVnd(5250000),
    ]);

    const doc = await buildSmartPcPdf({
      filename: 'Test-tieng-viet.pdf',
      documentTitle: 'PHIẾU XÁC NHẬN & HÓA ĐƠN',
      subtitleLines: ['Mã đơn: #SPC-2026-001', 'Ngày đặt: 2026-12-27 10:00:00'],
      infoItems: [
        { label: 'Khách hàng', value: 'Nguyễn Thành Long' },
        { label: 'Điện thoại', value: '0988123456' },
        {
          label: 'Địa chỉ',
          value: 'Số 123 đường Xuân Thủy, phường Dịch Vọng Hậu, quận Cầu Giấy, Hà Nội',
          fullWidth: true,
        },
        { label: 'Thanh toán', value: 'Thẻ ngân hàng (Đã thanh toán)' },
      ],
      banners: [
        {
          tone: 'success',
          text: 'Đã xác nhận thanh toán thành công và kiểm tra tương thích 100%.',
        },
      ],
      columns: [
        { header: 'STT', width: 12, align: 'center' },
        { header: 'Linh kiện', align: 'left' },
        { header: 'SL', width: 14, align: 'center' },
        { header: 'Đơn giá', width: 32, align: 'right' },
        { header: 'Thành tiền', width: 34, align: 'right' },
      ],
      rows,
      summaryLines: [
        { label: 'Tạm tính:', value: formatPdfVnd(220500000) },
        { label: 'Tổng cộng:', value: formatPdfVnd(220500000), emphasis: 'total' },
      ],
      footerNote: 'MTPC Vietnam • Cảm ơn quý khách đã mua hàng!',
    });

    const fontList = doc.getFontList();
    expect(fontList).toHaveProperty('Roboto');
    expect(fontList.Roboto).toContain('normal');
    expect(fontList.Roboto).toContain('bold');
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);

    const bytes = new Uint8Array(doc.output('arraybuffer'));
    const header = new TextDecoder('ascii').decode(bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
  });

  it('TC-PRINT-08: enforces null-safety for orderInvoicePdf and builderQuotePdf configs', () => {
    const order: OrderResponseDTO = {
      order_id: 'o-null-1',
      order_code: 'SPC-NULL-01',
      status: 'PENDING',
      payment_method: 'CARD',
      payment_status: 'PAID',
      vnp_transaction_no: null,
      shipping_carrier: null,
      tracking_code: null,
      shipping_method: 'SMARTSPEED_2H',
      recipient_name: 'Trần Minh',
      phone: '0901234567',
      recipient_email: 'minh@example.com',
      shipping_address: 'Quận 1, TP.HCM',
      subtotal_amount: 10000000,
      discount_amount: 500000,
      shipping_fee: 0,
      total_amount: 9500000,
      voucher_code: null,
      compatibility_bypassed: true,
      email_status: 'SENT',
      created_at: '2026-12-27T08:00:00',
      items: [
        {
          order_detail_id: 'od-1',
          product_id: 'p-1',
          product_name: 'CPU Test',
          category_code: 'CPU',
          image_url: '',
          quantity: 1,
          unit_price: 10000000,
          line_total: 10000000,
        },
      ],
    };

    const orderConfig = buildOrderInvoicePdfConfig(order);
    expect(orderConfig.filename).toBe('Hoa-don-MTPC-SPC-NULL-01.pdf');
    expect(
      orderConfig.infoItems.some((item) => item.label === 'Mã GD VNPAY')
    ).toBe(false);
    expect(
      orderConfig.infoItems.some((item) => item.label === 'Vận chuyển')
    ).toBe(false);
    expect(
      orderConfig.summaryLines.some((line) => line.label.includes('Phí vận chuyển'))
    ).toBe(false);
    const discountLine = orderConfig.summaryLines.find((line) =>
      line.label.includes('Giảm giá')
    );
    expect(discountLine?.label).toBe('Giảm giá:');
    expect(discountLine?.label).not.toContain('()');
    expect(orderConfig.banners).toHaveLength(1);
    expect(orderConfig.banners?.[0].tone).toBe('danger');
    expect(
      orderConfig.infoItems.find((item) => item.label === 'Thanh toán')?.value
    ).toBe('Thẻ ngân hàng (Đã thanh toán)');

    const coreSlots = createEmptyCoreSlots();
    coreSlots.CPU = [
      {
        product: {
          product_id: 'cpu-1',
          name: 'Intel Core i5-14400F',
          brand: '',
          category_code: 'CPU',
          category_name: 'CPU',
          image_url: '',
          price: 5000000,
          in_stock: true,
          benchmark_score: 80,
          key_specs: {},
        },
        quantity: 1,
      },
    ];

    const quoteConfig = buildBuilderQuotePdfConfig({
      coreSlots,
      peripherals: createEmptyPeripherals(),
      evaluation: null,
      printedAt: '27/12/2026 10:00:00',
    });

    expect(quoteConfig.filename).toBe('Bao-gia-cau-hinh-PC-MTPC.pdf');
    expect(
      quoteConfig.infoItems.find((item) => item.label === 'Trạng thái tương thích')
        ?.value
    ).toBe('Chưa đánh giá tương thích');
    expect(
      quoteConfig.infoItems.find((item) => item.label === 'Công suất TDP ước tính')
        ?.value
    ).toBe('—');
    expect(quoteConfig.rows[0][2]).toBe('Intel Core i5-14400F');
    expect(quoteConfig.rows[0][2]).not.toContain('()');
    expect(JSON.stringify(quoteConfig)).not.toContain('0W');
  });
});
