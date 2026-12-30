import { describe, expect, it } from 'vitest';
import { buildSmartPcPdf } from '@/utils/pdf/smartPcPdf';
import { makeDashboard, makeEmptyDashboard } from '@/test/dashboardFixture';
import { buildDashboardPdfConfig } from './dashboardReportPdf';

describe('TC-UC8-19: báo cáo PDF', () => {
  it('đủ các bảng, tổng doanh thu và tên file', async () => {
    const config = buildDashboardPdfConfig(makeDashboard());
    expect(config.filename).toBe('Bao-cao-MTPC-2026-12-01_2026-12-03.pdf');
    expect(config.rows).toHaveLength(3);
    expect(config.sections?.map((section) => section.title)).toEqual([
      'Trạng thái đơn hàng mới',
      'Linh kiện bán chạy',
      'Sắp hết hàng (1 trong 14 sản phẩm)',
      'Lỗi tương thích thường gặp',
    ]);
    expect(config.summaryLines).toEqual([
      { label: 'Tổng doanh thu:', value: '152.300.000 ₫', emphasis: 'total' },
    ]);

    const doc = await buildSmartPcPdf(config);
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
  });

  it('bỏ các bảng rỗng', () => {
    expect(buildDashboardPdfConfig(makeEmptyDashboard()).sections).toEqual([]);
  });

  it('nhiều bảng dài thì sang trang', async () => {
    const config = buildDashboardPdfConfig(makeDashboard());
    const long = Array.from({ length: 60 }, (_, i) => [`Dòng ${i}`, i]);
    const doc = await buildSmartPcPdf({
      ...config,
      sections: [1, 2].map((n) => ({
        title: `Bảng ${n}`,
        columns: [{ header: 'A' }, { header: 'B' }],
        rows: long,
      })),
    });
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(4);
  });
});
