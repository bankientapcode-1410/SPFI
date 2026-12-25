import React from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Gauge,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { BottleneckAnalysisDTO } from '@/features/pc-builder/types/builder.types';

export interface BottleneckSummaryPanelProps {
  analysis: BottleneckAnalysisDTO;
  aiSummary: string;
  aiGuidance: string | null;
  aiFallback: boolean;
}

const SLOT_LABELS: Record<string, string> = {
  CPU: 'CPU',
  GPU: 'Card đồ họa (GPU)',
  RAM: 'RAM',
  MOTHERBOARD: 'Mainboard',
  SSD_M2: 'SSD NVMe',
  SSD_SATA: 'SSD SATA 2.5"',
  PSU: 'Nguồn (PSU)',
  CASE: 'Vỏ Case',
  CPU_COOLER: 'Tản nhiệt CPU',
};

export const BottleneckSummaryPanel: React.FC<BottleneckSummaryPanelProps> = ({
  analysis,
  aiSummary,
  aiGuidance,
  aiFallback,
}) => {
  const isHigh = analysis.bottleneck_severity === 'HIGH';
  const isMedium = analysis.bottleneck_severity === 'MEDIUM';
  const isBalanced = analysis.bottleneck_type === 'BALANCED';

  const bottleneckCardStyle = isHigh
    ? 'border-red-200 bg-red-50/70'
    : isMedium
      ? 'border-amber-200 bg-amber-50/70'
      : 'border-emerald-200 bg-emerald-50/70';

  const bottleneckValueStyle = isHigh
    ? 'text-smart-red'
    : isMedium
      ? 'text-amber-700'
      : 'text-emerald-700';

  const psuGood =
    analysis.psu_load_percent !== null && analysis.psu_load_percent <= 75;
  const psuWarn =
    analysis.psu_load_percent !== null && analysis.psu_load_percent > 85;

  return (
    <div className="space-y-4" data-testid="bottleneck-summary-panel">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* KPI 1: Balance Index */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Chỉ số cân bằng
            </span>
            <Activity className="w-4 h-4 text-smart-blue" />
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-black text-smart-navy tabular-nums">
              {analysis.balance_index ?? '—'}
            </span>
            <span className="text-xs font-semibold text-slate-400">/100</span>
          </div>
          <span className="inline-flex px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-smart-blue text-[10px] font-extrabold">
            {analysis.balance_label}
          </span>
        </div>

        {/* KPI 2: Bottleneck % */}
        <div className={`rounded-xl border p-3.5 space-y-1.5 ${bottleneckCardStyle}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Điểm nghẽn hiện tại
            </span>
            {isBalanced ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle className={`w-4 h-4 ${bottleneckValueStyle}`} />
            )}
          </div>
          <div className="flex items-baseline gap-1">
            <span className={`text-2xl font-black tabular-nums ${bottleneckValueStyle}`}>
              {analysis.bottleneck_percent}%
            </span>
          </div>
          <p className={`text-[11px] font-bold ${bottleneckValueStyle}`}>
            {isBalanced
              ? 'Cấu hình cân đối'
              : analysis.bottleneck_slot
                ? `Nghẽn tại ${SLOT_LABELS[analysis.bottleneck_slot] || analysis.bottleneck_slot}`
                : analysis.bottleneck_type}
          </p>
        </div>

        {/* KPI 3: PSU Load */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tải nguồn ước tính
            </span>
            <Zap
              className={`w-4 h-4 ${
                psuWarn
                  ? 'text-smart-red'
                  : psuGood
                    ? 'text-emerald-600'
                    : 'text-amber-500'
              }`}
            />
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-black text-smart-navy tabular-nums">
              {Math.round(analysis.estimated_tdp_w)}W
            </span>
            <span className="text-xs font-semibold text-slate-400">
              / {analysis.selected_psu_wattage_w ? `${analysis.selected_psu_wattage_w}W` : `gợi ý ${analysis.recommended_psu_w}W`}
            </span>
          </div>
          <span
            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
              psuWarn
                ? 'bg-red-50 text-smart-red border-red-200'
                : psuGood
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {analysis.psu_load_percent !== null
              ? `Tải ~${Math.round(analysis.psu_load_percent)}%`
              : `Khuyên dùng ≥ ${analysis.recommended_psu_w}W`}
          </span>
        </div>

        {/* KPI 4: Upgrade Potential */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tiềm năng nâng cấp
            </span>
            <TrendingUp className="w-4 h-4 text-smart-blue" />
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-black text-smart-blue tabular-nums">
              {analysis.upgrade_potential_score}
            </span>
            <span className="text-xs font-semibold text-slate-400">/100</span>
          </div>
          <span className="inline-flex px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-extrabold">
            {analysis.platform_aging
              ? 'Nền tảng sắp hết vòng đời'
              : analysis.upgrade_potential_score >= 75
                ? 'Dư địa mở rộng cao'
                : 'Dư địa nâng cấp vừa'}
          </span>
        </div>
      </div>

      {/* Diagnostic Grid: Component Bars + AI Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Component Tier Bars */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-smart-blue" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-smart-navy">
              Phân khúc sức mạnh linh kiện hiện tại
            </h3>
          </div>
          <div className="space-y-2.5">
            {analysis.component_assessments.map((comp) => {
              const widthPct = Math.max(8, Math.min(100, Math.round(comp.benchmark_score || 0)));
              return (
                <div
                  key={`${comp.slot_code}-${comp.product_id}`}
                  data-testid={`assessment-row-${comp.slot_code}`}
                  className={`rounded-lg border p-2.5 space-y-1.5 ${
                    comp.is_bottleneck
                      ? 'border-red-300 bg-red-50/70'
                      : 'border-slate-100 bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Cpu
                        className={`w-3.5 h-3.5 flex-shrink-0 ${
                          comp.is_bottleneck ? 'text-smart-red' : 'text-slate-400'
                        }`}
                      />
                      <span className="font-extrabold text-smart-navy flex-shrink-0">
                        {SLOT_LABELS[comp.slot_code] || comp.slot_code}:
                      </span>
                      <span className="text-slate-700 truncate">{comp.product_name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {comp.is_bottleneck && (
                        <span className="px-1.5 py-0.5 rounded bg-smart-red text-white text-[10px] font-black">
                          Điểm nghẽn
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 text-[10px] font-bold">
                        {comp.tier_label}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        comp.is_bottleneck ? 'bg-smart-red' : 'bg-smart-blue'
                      }`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-600">{comp.note}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* AI & Rule Engine Diagnosis Box */}
        <div className="lg:col-span-5 rounded-xl border border-blue-200 bg-blue-50/40 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-smart-blue text-white flex items-center justify-center flex-shrink-0">
                  <Bot className="w-4 h-4" />
                </span>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-smart-navy">
                  Chẩn đoán &amp; Khuyến nghị
                </h3>
              </div>
              {aiFallback && (
                <span
                  data-testid="upgrade-ai-fallback-badge"
                  className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-[10px] font-bold"
                >
                  Phân tích kỹ thuật nội bộ
                </span>
              )}
            </div>

            <p className="text-sm font-extrabold text-smart-navy leading-snug">
              {analysis.headline}
            </p>
            <p className="text-xs text-slate-700 leading-relaxed">{aiSummary}</p>
            {aiGuidance && (
              <div className="rounded-lg bg-white border border-blue-100 p-2.5 text-xs text-slate-700 leading-relaxed">
                <strong className="text-smart-blue">Gợi ý:</strong> {aiGuidance}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-blue-100 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
            <span>Mọi đề xuất đều kiểm chứng tương thích qua Rule Engine</span>
          </div>
        </div>
      </div>
    </div>
  );
};
