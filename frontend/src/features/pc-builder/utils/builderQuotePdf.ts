import type {
  BuilderGateStatus,
  BuilderSlotCode,
  PCBuilderEvaluateResponse,
  PeripheralSlotCode,
  SelectedSlotItem,
} from '@/features/pc-builder/types/builder.types';
import {
  CORE_SLOT_CONFIGS,
  PERIPHERAL_SLOT_CONFIGS,
} from '@/features/pc-builder/constants/slotConfig';
import {
  formatPdfVnd,
  generateAndDownloadSmartPcPdf,
  type PdfBannerNote,
  type SmartPcPdfDocumentConfig,
} from '@/utils/pdf/smartPcPdf';

export interface BuilderQuotePdfInput {
  coreSlots: Record<BuilderSlotCode, SelectedSlotItem[]>;
  peripherals: Record<PeripheralSlotCode, SelectedSlotItem[]>;
  evaluation: PCBuilderEvaluateResponse | null;
  printedAt?: string;
}

interface QuoteCompatMeta {
  label: string;
  tone: PdfBannerNote['tone'];
}

function resolveCompatMeta(
  gateStatus: BuilderGateStatus | undefined,
  errorCount: number,
  warningCount: number
): QuoteCompatMeta {
  if (gateStatus === 'READY_SAFE') {
    return { label: 'Tương thích 100%', tone: 'success' };
  }
  if (gateStatus === 'WARNING_CONFIRM_REQUIRED') {
    return {
      label: `Tương thích kèm ${Math.max(1, warningCount)} cảnh báo kỹ thuật`,
      tone: 'warning',
    };
  }
  if (gateStatus === 'BLOCKED_COMPATIBILITY_ERROR') {
    return {
      label: `Cần xử lý ${Math.max(1, errorCount)} xung đột phần cứng`,
      tone: 'danger',
    };
  }
  if (gateStatus === 'BLOCKED_OUT_OF_STOCK') {
    return { label: 'Có linh kiện hết hàng / ngừng bán', tone: 'danger' };
  }
  return { label: 'Chưa đánh giá tương thích', tone: 'info' };
}

export function buildBuilderQuotePdfConfig({
  coreSlots,
  peripherals,
  evaluation,
  printedAt,
}: BuilderQuotePdfInput): SmartPcPdfDocumentConfig {
  const rows: Array<{
    slotLabel: string;
    productName: string;
    brand: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }> = [];

  for (const slot of CORE_SLOT_CONFIGS) {
    const items = coreSlots[slot.slot_code as BuilderSlotCode] || [];
    for (const item of items) {
      rows.push({
        slotLabel: slot.short_name,
        productName: item.product.name,
        brand: item.product.brand,
        quantity: item.quantity,
        unitPrice: item.product.price,
        lineTotal: item.product.price * item.quantity,
      });
    }
  }

  for (const slot of PERIPHERAL_SLOT_CONFIGS) {
    const items = peripherals[slot.slot_code as PeripheralSlotCode] || [];
    for (const item of items) {
      rows.push({
        slotLabel: slot.short_name,
        productName: item.product.name,
        brand: item.product.brand,
        quantity: item.quantity,
        unitPrice: item.product.price,
        lineTotal: item.product.price * item.quantity,
      });
    }
  }

  const localTotal = rows.reduce((sum, r) => sum + r.lineTotal, 0);
  const displayTotal = evaluation?.telemetry?.total_price ?? localTotal;
  const totalQty = rows.reduce((sum, r) => sum + r.quantity, 0);
  const estimatedTdpW = evaluation?.telemetry?.estimated_tdp_w ?? 0;
  const recommendedPsuW = evaluation?.telemetry?.recommended_psu_w ?? 0;
  const errorCount = evaluation?.compatibility?.errors?.length ?? 0;
  const warningCount = evaluation?.compatibility?.warnings?.length ?? 0;
  const compatMeta = resolveCompatMeta(
    evaluation?.gate_status,
    errorCount,
    warningCount
  );

  const powerSummary = evaluation
    ? `${estimatedTdpW}W${recommendedPsuW > 0 ? ` (PSU khuyến nghị: ≥ ${recommendedPsuW}W)` : ''}`
    : '—';

  const timestamp = printedAt ?? new Date().toLocaleString('vi-VN');

  return {
    filename: 'Bao-gia-cau-hinh-PC-MTPC.pdf',
    documentTitle: 'BẢNG BÁO GIÁ CẤU HÌNH PC',
    subtitleLines: [
      `Ngày lập: ${timestamp}`,
      `Số lượng linh kiện: ${totalQty} món`,
    ],
    infoItems: [
      { label: 'Trạng thái tương thích', value: compatMeta.label },
      { label: 'Công suất TDP ước tính', value: powerSummary },
    ],
    banners: [{ tone: compatMeta.tone, text: compatMeta.label }],
    columns: [
      { header: 'STT', width: 12, align: 'center' },
      { header: 'Khe linh kiện', width: 28, align: 'left' },
      { header: 'Tên linh kiện', align: 'left' },
      { header: 'SL', width: 14, align: 'center' },
      { header: 'Đơn giá', width: 30, align: 'right' },
      { header: 'Thành tiền', width: 32, align: 'right' },
    ],
    rows: rows.map((row, idx) => [
      idx + 1,
      row.slotLabel,
      row.brand ? `${row.productName} (${row.brand})` : row.productName,
      row.quantity,
      formatPdfVnd(row.unitPrice),
      formatPdfVnd(row.lineTotal),
    ]),
    summaryLines: [
      {
        label: 'Tổng chi phí dự kiến (Đã gồm VAT):',
        value: formatPdfVnd(displayTotal),
        emphasis: 'total',
      },
    ],
    footerNote:
      '* Báo giá có hiệu lực tại thời điểm xuất và được đối soát tồn kho tự động khi đặt hàng. • MTPC Vietnam',
  };
}

export async function downloadBuilderQuotePdf(
  input: BuilderQuotePdfInput
): Promise<void> {
  await generateAndDownloadSmartPcPdf(buildBuilderQuotePdfConfig(input));
}
