import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Layers,
  ShieldCheck,
  ShoppingCart,
  Wrench,
} from 'lucide-react';
import type { UpgradeOptionDTO } from '@/features/pc-builder/types/builder.types';
import { getProductImageFallback } from '@/utils/productImageFallback';

export interface UpgradeOptionCardProps {
  option: UpgradeOptionDTO;
  onApplyToBuilder: (option: UpgradeOptionDTO) => void;
  onAddUpgradeToCart: (option: UpgradeOptionDTO) => void;
}

const formatVnd = (amount: number): string =>
  `${new Intl.NumberFormat('vi-VN').format(amount)}đ`;

const SLOT_LABELS: Record<string, string> = {
  CPU: 'CPU',
  GPU: 'Card đồ họa',
  MOTHERBOARD: 'Mainboard',
  RAM: 'RAM',
  SSD_M2: 'SSD NVMe',
  PSU: 'Nguồn (PSU)',
};

export const UpgradeOptionCard: React.FC<UpgradeOptionCardProps> = ({
  option,
  onApplyToBuilder,
  onAddUpgradeToCart,
}) => {
  const isTopRank = option.priority_rank === 1;

  return (
    <div
      data-testid={`upgrade-option-card-${option.option_id}`}
      className={`rounded-2xl border bg-white p-4 shadow-sm flex flex-col justify-between gap-4 transition ${
        isTopRank
          ? 'border-smart-blue ring-1 ring-smart-blue/15'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      <div className="space-y-3">
        {/* Badges Header */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
              isTopRank
                ? 'bg-smart-blue text-white'
                : 'bg-slate-100 text-slate-700 border border-slate-200'
            }`}
          >
            {option.badge}
          </span>
          {option.rule_engine_verified && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold">
              <ShieldCheck className="w-3 h-3" />
              Đã kiểm tra tương thích
            </span>
          )}
          {option.is_combo && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-extrabold">
              <Layers className="w-3 h-3" />
              Combo đồng bộ
            </span>
          )}
        </div>

        {/* Title & Price */}
        <div>
          <h4 className="text-sm font-black text-smart-navy leading-snug">
            {option.title}
          </h4>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <span className="text-lg font-black text-smart-blue tabular-nums">
              {formatVnd(option.total_upgrade_cost_vnd)}
            </span>
            <span className="text-[11px] font-semibold text-emerald-700 tabular-nums">
              Còn dư {formatVnd(option.remaining_budget_vnd)}
            </span>
          </div>
        </div>

        {/* Actions / Parts List */}
        <div className="space-y-2">
          {option.actions.map((action, idx) => {
            const product = action.recommended_product;
            const fallbackImg = getProductImageFallback(product.category_code || action.slot_code);
            return (
              <div
                key={`${option.option_id}-${action.slot_code}-${product.product_id}-${idx}`}
                className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5"
              >
                <img
                  src={product.image_url || fallbackImg}
                  alt={product.name}
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src !== fallbackImg) {
                      target.src = fallbackImg;
                    }
                  }}
                  className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-200 p-1 flex-shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                        action.action_type === 'REPLACE'
                          ? 'bg-blue-100 text-smart-blue'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {action.action_type === 'REPLACE' ? 'THAY THẾ' : 'BỔ SUNG'} ·{' '}
                      {SLOT_LABELS[action.slot_code] || action.slot_code}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-smart-navy line-clamp-2 leading-snug">
                    {product.name}
                  </p>
                  {action.current_product_name && (
                    <p className="text-[10px] text-slate-500 truncate">
                      Từ: {action.current_product_name}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5">
                    <span className="font-extrabold text-smart-navy tabular-nums">
                      {formatVnd(product.price * action.quantity)}
                    </span>
                    <span className="text-slate-500 truncate">{action.reason_tag}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Before -> After Metrics */}
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-600">Chỉ số cân bằng</span>
            <span className="inline-flex items-center gap-1 font-extrabold text-smart-navy tabular-nums">
              {option.before_metrics.balance_index ?? '—'}
              <ArrowRight className="w-3 h-3 text-slate-400" />
              <span className="text-emerald-700">
                {option.after_metrics.balance_index ?? '—'}/100
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-600">Công suất ước tính</span>
            <span className="inline-flex items-center gap-1 font-extrabold text-smart-navy tabular-nums">
              {Math.round(option.before_metrics.estimated_tdp_w)}W
              <ArrowRight className="w-3 h-3 text-slate-400" />
              <span>{Math.round(option.after_metrics.estimated_tdp_w)}W</span>
            </span>
          </div>
        </div>

        {/* Compatibility notes */}
        {option.compatibility_notes.length > 0 && (
          <ul className="space-y-1">
            {option.compatibility_notes.map((note, idx) => (
              <li
                key={idx}
                className="flex items-start gap-1.5 text-[11px] text-emerald-800"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 flex-shrink-0" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        )}

        {/* AI explanation */}
        {option.ai_explanation && (
          <p className="text-xs text-slate-600 leading-relaxed bg-blue-50/50 border border-blue-100 rounded-lg p-2.5">
            {option.ai_explanation}
          </p>
        )}
      </div>

      {/* Action Buttons */}
      <div className="space-y-2 pt-2 border-t border-slate-100">
        <button
          type="button"
          data-testid={`upgrade-apply-builder-${option.option_id}`}
          onClick={() => onApplyToBuilder(option)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-smart-blue hover:bg-blue-700 text-white text-xs font-extrabold transition shadow-sm"
        >
          <Wrench className="w-3.5 h-3.5" />
          <span>Áp dụng vào PC Builder</span>
        </button>
        <button
          type="button"
          data-testid={`upgrade-add-cart-${option.option_id}`}
          onClick={() => onAddUpgradeToCart(option)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-blue-50 text-smart-blue border border-blue-200 text-xs font-bold transition"
        >
          <ShoppingCart className="w-3.5 h-3.5" />
          <span>Thêm món nâng cấp vào Giỏ hàng</span>
        </button>
      </div>
    </div>
  );
};
