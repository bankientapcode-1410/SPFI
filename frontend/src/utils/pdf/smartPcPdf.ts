import type { jsPDF } from 'jspdf';
import { PDF_FONT_FAMILY, registerVietnameseFonts } from './vietnameseFont';

export interface PdfKeyValueItem {
  label: string;
  value: string;
  fullWidth?: boolean;
}

export interface PdfTableColumn {
  header: string;
  width?: number; // mm
  align?: 'left' | 'center' | 'right';
}

export interface PdfTableSection {
  title: string;
  columns: PdfTableColumn[];
  rows: Array<Array<string | number>>;
}

export interface PdfSummaryLine {
  label: string;
  value: string;
  emphasis?: 'normal' | 'success' | 'total';
}

export interface PdfBannerNote {
  text: string;
  tone: 'info' | 'warning' | 'danger' | 'success';
}

export interface SmartPcPdfDocumentConfig {
  filename: string;
  documentTitle: string;
  subtitleLines: string[];
  infoItems: PdfKeyValueItem[];
  banners?: PdfBannerNote[];
  columns: PdfTableColumn[];
  rows: Array<Array<string | number>>;
  /** Tiêu đề của bảng đầu. */
  tableTitle?: string;
  /** Các bảng tiếp theo, vẽ sau bảng đầu và trước phần tổng. */
  sections?: PdfTableSection[];
  summaryLines: PdfSummaryLine[];
  footerNote?: string;
}

const PAGE_WIDTH = 210; // A4 portrait mm
const PAGE_HEIGHT = 297;
const MARGIN_X = 14;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 182mm
const FOOTER_RESERVE = 20;

const TONE_COLORS: Record<
  PdfBannerNote['tone'],
  { fill: [number, number, number]; stroke: [number, number, number]; text: [number, number, number] }
> = {
  info: { fill: [239, 246, 255], stroke: [191, 219, 254], text: [30, 58, 138] },
  warning: { fill: [255, 251, 235], stroke: [253, 230, 138], text: [146, 64, 14] },
  danger: { fill: [254, 242, 242], stroke: [254, 202, 202], text: [153, 27, 27] },
  success: { fill: [236, 253, 245], stroke: [167, 243, 208], text: [6, 95, 70] },
};

export function sanitizePdfFilename(rawName: string): string {
  const trimmed = (rawName ?? '').trim();
  const withoutExt = trimmed.replace(/\.pdf$/i, '');
  const cleaned = withoutExt
    .replace(/\.\.+/g, '')
    .replace(/[/\\:*?"<>|]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 96);

  return `${cleaned || 'MTPC-document'}.pdf`;
}

export function formatPdfVnd(amount: number | null | undefined): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  })
    .format(Number(amount ?? 0))
    .replace(/\u00A0|\u202F/g, ' ');
}

interface LayoutRow {
  items: Array<{
    item: PdfKeyValueItem;
    x: number;
    width: number;
    lines: string[];
  }>;
  height: number;
}

function layoutInfoRows(
  doc: jsPDF,
  infoItems: PdfKeyValueItem[],
  startX: number,
  innerWidth: number
): LayoutRow[] {
  const colGap = 4;
  const halfWidth = (innerWidth - colGap) / 2;
  const lineHeight = 4.2;
  const rows: LayoutRow[] = [];

  doc.setFont(PDF_FONT_FAMILY, 'normal');
  doc.setFontSize(8.5);

  let idx = 0;
  while (idx < infoItems.length) {
    const current = infoItems[idx];
    if (current.fullWidth) {
      const text = `${current.label}: ${current.value}`;
      const lines = doc.splitTextToSize(text, innerWidth) as string[];
      rows.push({
        items: [{ item: current, x: startX, width: innerWidth, lines }],
        height: Math.max(lines.length, 1) * lineHeight,
      });
      idx += 1;
      continue;
    }

    const next = infoItems[idx + 1];
    if (next && !next.fullWidth) {
      const leftLines = doc.splitTextToSize(
        `${current.label}: ${current.value}`,
        halfWidth
      ) as string[];
      const rightLines = doc.splitTextToSize(
        `${next.label}: ${next.value}`,
        halfWidth
      ) as string[];
      const maxLines = Math.max(leftLines.length, rightLines.length, 1);
      rows.push({
        items: [
          { item: current, x: startX, width: halfWidth, lines: leftLines },
          {
            item: next,
            x: startX + halfWidth + colGap,
            width: halfWidth,
            lines: rightLines,
          },
        ],
        height: maxLines * lineHeight,
      });
      idx += 2;
    } else {
      const leftLines = doc.splitTextToSize(
        `${current.label}: ${current.value}`,
        halfWidth
      ) as string[];
      rows.push({
        items: [{ item: current, x: startX, width: halfWidth, lines: leftLines }],
        height: Math.max(leftLines.length, 1) * lineHeight,
      });
      idx += 1;
    }
  }

  return rows;
}

export async function buildSmartPcPdf(
  config: SmartPcPdfDocumentConfig
): Promise<jsPDF> {
  const [{ jsPDF: JsPdfCtor }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new JsPdfCtor({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  await registerVietnameseFonts(doc);

  doc.setProperties({
    title: config.documentTitle,
    creator: 'MTPC Vietnam',
  });

  let y = 16;

  // 1. Brand Header
  doc.setFont(PDF_FONT_FAMILY, 'bold');
  doc.setFontSize(18);
  doc.setTextColor(26, 35, 50); // #1a2332
  doc.text('MT', MARGIN_X, y);
  const mtWidth = doc.getTextWidth('MT');

  doc.setTextColor(26, 68, 216); // #1a44d8
  doc.text('PC', MARGIN_X + mtWidth, y);
  const pcWidth = doc.getTextWidth('PC');

  doc.setFontSize(14);
  doc.setTextColor(26, 35, 50);
  doc.text(' Vietnam', MARGIN_X + mtWidth + pcWidth, y);

  doc.setFont(PDF_FONT_FAMILY, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139); // #64748b
  doc.text('Hotline: 1900 8899 • Bảo hành 36T 1 đổi 1 tận nơi', MARGIN_X, y + 5.5);

  const rightX = PAGE_WIDTH - MARGIN_X;
  doc.setFont(PDF_FONT_FAMILY, 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(26, 35, 50);
  doc.text(config.documentTitle, rightX, y, { align: 'right' });

  doc.setFont(PDF_FONT_FAMILY, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105); // #475569
  let subtitleY = y + 5;
  for (const line of config.subtitleLines) {
    doc.text(line, rightX, subtitleY, { align: 'right' });
    subtitleY += 4.2;
  }

  y = Math.max(y + 10, subtitleY + 1.5);
  doc.setDrawColor(226, 232, 240); // #e2e8f0
  doc.setLineWidth(0.5);
  doc.line(MARGIN_X, y, rightX, y);
  y += 5;

  // 2. 2-Column Info Box
  if (config.infoItems.length > 0) {
    const padX = 4;
    const padY = 3.5;
    const rowGap = 2;
    const rows = layoutInfoRows(doc, config.infoItems, MARGIN_X + padX, CONTENT_WIDTH - padX * 2);
    const totalRowsHeight =
      rows.reduce((sum, r) => sum + r.height, 0) + Math.max(0, rows.length - 1) * rowGap;
    const boxHeight = totalRowsHeight + padY * 2;

    doc.setFillColor(248, 250, 252); // #f8fafc
    doc.setDrawColor(226, 232, 240); // #e2e8f0
    doc.setLineWidth(0.3);
    doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, boxHeight, 2, 2, 'FD');

    let rowY = y + padY + 3.2;
    for (const row of rows) {
      for (const cell of row.items) {
        const prefix = `${cell.item.label}: `;
        const firstLine = cell.lines[0] ?? '';

        doc.setFont(PDF_FONT_FAMILY, 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        doc.text(prefix, cell.x, rowY);

        const prefixWidth = doc.getTextWidth(prefix);
        doc.setFont(PDF_FONT_FAMILY, 'normal');
        doc.setTextColor(51, 65, 85);

        const firstRemainder = firstLine.startsWith(prefix)
          ? firstLine.slice(prefix.length)
          : firstLine;
        if (firstRemainder) {
          doc.text(firstRemainder, cell.x + prefixWidth, rowY);
        }

        for (let lineIdx = 1; lineIdx < cell.lines.length; lineIdx += 1) {
          doc.text(cell.lines[lineIdx], cell.x, rowY + lineIdx * 4.2);
        }
      }
      rowY += row.height + rowGap;
    }

    y += boxHeight + 4.5;
  }

  // 3. Optional Banners
  if (config.banners?.length) {
    for (const banner of config.banners) {
      const palette = TONE_COLORS[banner.tone];
      doc.setFont(PDF_FONT_FAMILY, 'bold');
      doc.setFontSize(8.5);
      const wrapped = doc.splitTextToSize(banner.text, CONTENT_WIDTH - 8) as string[];
      const bannerHeight = Math.max(wrapped.length, 1) * 4.2 + 5;

      doc.setFillColor(...palette.fill);
      doc.setDrawColor(...palette.stroke);
      doc.setLineWidth(0.3);
      doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, bannerHeight, 1.8, 1.8, 'FD');

      doc.setTextColor(...palette.text);
      doc.text(wrapped, MARGIN_X + 4, y + 5.3);
      y += bannerHeight + 4;
    }
  }

  // 4. Multi-page AutoTable
  const drawTable = (
    columns: PdfTableColumn[],
    rows: Array<Array<string | number>>,
    title?: string
  ) => {
    if (title) {
      // Giữ tiêu đề cùng trang với đầu bảng.
      if (y + 24 > PAGE_HEIGHT - FOOTER_RESERVE) {
        doc.addPage();
        y = 18;
      }
      doc.setFont(PDF_FONT_FAMILY, 'bold');
      doc.setFontSize(10);
      doc.setTextColor(26, 35, 50);
      doc.text(title, MARGIN_X, y + 2);
      y += 5;
    }

    const columnStyles: Record<
      number,
      { halign?: 'left' | 'center' | 'right'; cellWidth?: number }
    > = {};
    columns.forEach((col, index) => {
      columnStyles[index] = {
        ...(col.align ? { halign: col.align } : {}),
        ...(col.width ? { cellWidth: col.width } : {}),
      };
    });

    autoTable(doc, {
      startY: y,
      head: [columns.map((c) => c.header)],
      body: rows.map((r) => r.map((v) => String(v))),
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: FOOTER_RESERVE },
      styles: {
        font: PDF_FONT_FAMILY,
        fontSize: 8.5,
        cellPadding: 2.5,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        font: PDF_FONT_FAMILY,
        fontStyle: 'bold',
        fillColor: [241, 245, 249],
        textColor: [51, 65, 85],
      },
      columnStyles,
    });

    const lastY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y;
    y = lastY + 6;
  };

  drawTable(config.columns, config.rows, config.tableTitle);
  for (const section of config.sections ?? []) {
    drawTable(section.columns, section.rows, section.title);
  }

  // 5. Summary Block (protected from footer collision)
  if (config.summaryLines.length > 0) {
    const summaryHeight = config.summaryLines.length * 6.5 + 4;
    if (y + summaryHeight > PAGE_HEIGHT - FOOTER_RESERVE) {
      doc.addPage();
      y = 18;
    }

    for (const line of config.summaryLines) {
      if (line.emphasis === 'total') {
        doc.setFont(PDF_FONT_FAMILY, 'bold');
        doc.setFontSize(11.5);
        doc.setTextColor(220, 38, 38); // #dc2626
        y += 1.5;
      } else if (line.emphasis === 'success') {
        doc.setFont(PDF_FONT_FAMILY, 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(4, 120, 87); // #047857
      } else {
        doc.setFont(PDF_FONT_FAMILY, 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(51, 65, 85); // #334155
      }

      doc.text(`${line.label} ${line.value}`, rightX, y, { align: 'right' });
      y += line.emphasis === 'total' ? 7 : 5.8;
    }
  }

  // 6. Per-Page Footer
  const totalPages = doc.getNumberOfPages();
  const footerText = config.footerNote || 'MTPC Vietnam';
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    const lineY = PAGE_HEIGHT - 13;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, lineY, rightX, lineY);

    doc.setFont(PDF_FONT_FAMILY, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);

    const pageLabel = `Trang ${i} / ${totalPages}`;
    const pageLabelWidth = doc.getTextWidth(pageLabel);
    const maxFooterWidth = CONTENT_WIDTH - pageLabelWidth - 8;
    const footerLines = doc.splitTextToSize(footerText, maxFooterWidth) as string[];
    doc.text(footerLines[0] ?? footerText, MARGIN_X, PAGE_HEIGHT - 8.5);
    doc.text(pageLabel, rightX, PAGE_HEIGHT - 8.5, { align: 'right' });
  }

  return doc;
}

export async function generateAndDownloadSmartPcPdf(
  config: SmartPcPdfDocumentConfig
): Promise<void> {
  const doc = await buildSmartPcPdf(config);
  doc.save(sanitizePdfFilename(config.filename));
}
