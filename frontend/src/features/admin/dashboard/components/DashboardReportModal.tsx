import React, { useMemo } from 'react';
import { PrintPreviewModal } from '@/components/PrintPreviewModal';
import type { PdfTableSection } from '@/utils/pdf/smartPcPdf';
import type { DashboardData } from '../types/dashboard.types';
import { buildDashboardPdfConfig, downloadDashboardPdf } from '../utils/dashboardReportPdf';

const ALIGN_CLASS = { left: 'text-left', center: 'text-center', right: 'text-right' };

const ReportTable: React.FC<{ section: PdfTableSection }> = ({ section }) => (
  <div className="space-y-2">
    <h3 className="font-bold text-smart-navy">{section.title}</h3>
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr className="bg-slate-100 text-slate-700">
          {section.columns.map((column) => (
            <th
              key={column.header}
              className={`border border-slate-200 p-2 ${ALIGN_CLASS[column.align ?? 'left']}`}
            >
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {section.rows.map((row, rowIndex) => (
          <tr key={rowIndex}>
            {row.map((value, index) => (
              <td
                key={index}
                className={`border border-slate-200 p-2 tabular-nums ${ALIGN_CLASS[section.columns[index].align ?? 'left']}`}
              >
                {value}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

interface DashboardReportModalProps {
  /** Số liệu chụp lại lúc mở, không đổi khi trang tự tải lại. */
  data: DashboardData;
  onClose: () => void;
}

export const DashboardReportModal: React.FC<DashboardReportModalProps> = ({ data, onClose }) => {
  const config = useMemo(() => buildDashboardPdfConfig(data), [data]);
  const revenueTable: PdfTableSection = {
    title: config.tableTitle ?? '',
    columns: config.columns,
    rows: config.rows,
  };

  return (
    <PrintPreviewModal
      isOpen
      title="Xem trước báo cáo"
      closeAriaLabel="Đóng bản xem trước"
      documentTitle={config.filename.replace(/\.pdf$/, '')}
      titleId="dashboard-report-title"
      maxWidthClassName="max-w-3xl"
      modalTestId="dashboard-report-modal"
      onDownloadPdf={() => downloadDashboardPdf(config)}
      onClose={onClose}
    >
      <div className="space-y-5 text-xs text-slate-700 sm:text-sm">
        <div className="flex flex-col justify-between gap-2 border-b-2 border-slate-200 pb-4 sm:flex-row sm:items-center">
          <div>
            <div className="text-xl font-black text-smart-navy">
              MT<span className="text-smart-blue">PC</span> Vietnam
            </div>
            <div className="text-xs text-slate-500">Hotline: 1900 8899</div>
          </div>
          <div className="sm:text-right">
            <h2 id="dashboard-report-title" className="font-black text-smart-navy">
              {config.documentTitle}
            </h2>
            {config.subtitleLines.map((line) => (
              <div key={line} className="text-xs text-slate-500">
                {line}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
          {config.infoItems.map((item) => (
            <div key={item.label}>
              <strong>{item.label}:</strong> {item.value}
            </div>
          ))}
        </div>

        {[revenueTable, ...(config.sections ?? [])].map((section) => (
          <ReportTable key={section.title} section={section} />
        ))}

        {config.summaryLines.map((line) => (
          <p key={line.label} className="text-right text-base font-bold text-smart-red">
            {line.label} {line.value}
          </p>
        ))}
      </div>
    </PrintPreviewModal>
  );
};
