import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { FieldError } from '@/components/FieldError';
import { INVALID_INPUT_CLASS, keepFocus, useFieldErrors } from '@/hooks/useFieldErrors';
import type {
  BuildItemInput,
  UpgradeGoal,
  UpgradeOptionDTO,
  UpgradeSuggestionResponse,
} from '@/features/pc-builder/types/builder.types';
import { extractErrorMessage } from '@/services/authService';
import { pcBuilderService } from '@/services/pcBuilderService';
import { BottleneckSummaryPanel } from './BottleneckSummaryPanel';
import { UpgradeOptionCard } from './UpgradeOptionCard';

export interface UpgradeAdvisorModalProps {
  isOpen: boolean;
  currentItems: BuildItemInput[];
  onApplyOption: (option: UpgradeOptionDTO) => void;
  onAddOptionToCart: (option: UpgradeOptionDTO) => void;
  onStartFreshBuild?: () => void;
  onClose: () => void;
}

const BUDGET_PRESETS = [
  { label: '3 triệu', value: 3_000_000 },
  { label: '5 triệu', value: 5_000_000 },
  { label: '10 triệu', value: 10_000_000 },
  { label: '15 triệu', value: 15_000_000 },
  { label: '25 triệu', value: 25_000_000 },
];

const GOALS: Array<{ value: UpgradeGoal; label: string }> = [
  { value: 'GAMING', label: 'Gaming' },
  { value: 'CREATOR_WORKSTATION', label: 'Đồ họa / Render' },
  { value: 'STREAMING', label: 'Streaming' },
  { value: 'OFFICE_MULTITASK', label: 'Văn phòng & Đa nhiệm' },
];

// Khớp với PCBuilderUpgradeService.MIN_BUDGET_VND / MAX_BUDGET_VND.
const validateBudget = (value: number): string | undefined =>
  Number.isInteger(value) && value >= 500_000 && value <= 500_000_000
    ? undefined
    : 'Ngân sách nâng cấp phải từ 500.000đ đến 500.000.000đ';

const formatVnd = (amount: number): string =>
  `${new Intl.NumberFormat('vi-VN').format(amount)}đ`;

export const UpgradeAdvisorModal: React.FC<UpgradeAdvisorModalProps> = ({
  isOpen,
  currentItems,
  onApplyOption,
  onAddOptionToCart,
  onStartFreshBuild,
  onClose,
}) => {
  const [budgetInput, setBudgetInput] = useState<string>('10000000');
  const [goal, setGoal] = useState<UpgradeGoal>('GAMING');
  const [goalNote, setGoalNote] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<UpgradeSuggestionResponse | null>(null);
  const { errorOf, fieldProps, touch, revealAll } = useFieldErrors({
    budget: validateBudget(Number(budgetInput)),
  });

  const runAnalysis = useCallback(
    async (overrideBudget?: number) => {
      const numericBudget = overrideBudget ?? Number(budgetInput);
      if (currentItems.length === 0) {
        setErrorMsg('Vui lòng chọn ít nhất một linh kiện trong cấu hình PC trước khi phân tích.');
        return;
      }

      if (overrideBudget !== undefined) {
        setBudgetInput(String(overrideBudget));
      }
      setErrorMsg(null);
      setIsLoading(true);
      try {
        const response = await pcBuilderService.getUpgradeSuggestions({
          current_items: currentItems,
          budget_vnd: numericBudget,
          goal,
          goal_note: goalNote.trim() || undefined,
          max_options: 3,
        });
        if (response.success && response.data) {
          setResult(response.data);
        } else {
          setResult(null);
          setErrorMsg(
            response.message || 'Không thể phân tích nâng cấp lúc này. Vui lòng thử lại.'
          );
        }
      } catch (err) {
        setResult(null);
        setErrorMsg(
          extractErrorMessage(
            err,
            'Không thể phân tích nâng cấp lúc này. Vui lòng thử lại.'
          )
        );
      } finally {
        setIsLoading(false);
      }
    },
    [budgetInput, currentItems, goal, goalNote]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-advisor-title"
      data-testid="upgrade-advisor-modal"
    >
      <div className="bg-slate-50 rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-smart-blue flex items-center justify-center flex-shrink-0">
              <TrendingUp className="w-5 h-5" />
            </span>
            <div>
              <h2
                id="upgrade-advisor-title"
                className="text-base sm:text-lg font-black text-smart-navy leading-tight"
              >
                Phân tích Điểm nghẽn &amp; Tư vấn Nâng cấp
              </h2>
            </div>
          </div>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={onClose}
            aria-label="Đóng cửa sổ tư vấn nâng cấp"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Input Form */}
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (revealAll(e.currentTarget, ['budget'])) return;
              void runAnalysis();
            }}
            className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-xs"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Budget Input */}
              <div className="md:col-span-5 space-y-2">
                <label
                  htmlFor="upgrade-budget-input"
                  className="text-xs font-extrabold text-smart-navy block"
                >
                  Ngân sách nâng cấp (VNĐ)
                </label>
                <input
                  id="upgrade-budget-input"
                  data-testid="upgrade-budget-input"
                  type="number"
                  min={500000}
                  max={500000000}
                  step={100000}
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  {...fieldProps('budget')}
                  className={`w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold text-smart-navy focus:outline-none focus:border-smart-blue ${INVALID_INPUT_CLASS}`}
                  placeholder="Ví dụ: 10000000"
                />
                <FieldError field="budget" message={errorOf('budget')} />
                <div className="flex flex-wrap gap-1.5">
                  {BUDGET_PRESETS.map((preset) => {
                    const active = Number(budgetInput) === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onMouseDown={keepFocus}
                        onClick={() => {
                          setBudgetInput(String(preset.value));
                          touch('budget');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                          active
                            ? 'bg-smart-blue text-white border-smart-blue'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-blue-50 hover:text-smart-blue'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Goal Selector */}
              <div className="md:col-span-4 space-y-2">
                <label
                  htmlFor="upgrade-goal-select"
                  className="text-xs font-extrabold text-smart-navy block"
                >
                  Mục tiêu nâng cấp
                </label>
                <select
                  id="upgrade-goal-select"
                  data-testid="upgrade-goal-select"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value as UpgradeGoal)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-smart-navy bg-white focus:outline-none focus:border-smart-blue"
                >
                  {GOALS.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
                <input
                  data-testid="upgrade-goal-note-input"
                  type="text"
                  maxLength={200}
                  value={goalNote}
                  onChange={(e) => setGoalNote(e.target.value)}
                  placeholder="Ghi chú (VD: Chơi mượt Cyberpunk 2K)"
                  className="w-full px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-700 focus:outline-none focus:border-smart-blue"
                />
              </div>

              {/* Submit CTA */}
              <div className="md:col-span-3 flex flex-col justify-end">
                <button
                  type="submit"
                  data-testid="upgrade-submit-btn"
                  onMouseDown={keepFocus}
                  disabled={isLoading || currentItems.length === 0}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-smart-blue hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-extrabold transition shadow-sm"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang phân tích...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Phân tích &amp; Đề xuất</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-smart-red"
              >
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </form>

          {/* Results Area */}
          {!result && !isLoading && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center space-y-2">
              <Sparkles className="w-8 h-8 text-smart-blue mx-auto" />
              <p className="text-sm font-bold text-smart-navy">
                Sẵn sàng phân tích cấu hình ({currentItems.length} linh kiện)
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Chọn ngân sách và mục tiêu sử dụng ở trên, sau đó nhấn{' '}
                <strong>Phân tích &amp; Đề xuất</strong> để tìm lộ trình nâng cấp tương thích tối ưu nhất.
              </p>
            </div>
          )}

          {result && (
            <div className="space-y-5" data-testid="upgrade-advisor-results">
              <BottleneckSummaryPanel
                analysis={result.analysis}
                aiSummary={result.ai_summary}
                aiGuidance={result.ai_guidance}
              />

              {/* UPGRADE_AVAILABLE */}
              {result.outcome_status === 'UPGRADE_AVAILABLE' && result.options.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-black text-smart-navy">
                    Lộ trình nâng cấp đề xuất ({result.options.length} phương án)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {result.options.map((opt) => (
                      <UpgradeOptionCard
                        key={opt.option_id}
                        option={opt}
                        onApplyToBuilder={onApplyOption}
                        onAddUpgradeToCart={onAddOptionToCart}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* BUDGET_TOO_LOW */}
              {result.outcome_status === 'BUDGET_TOO_LOW' && (
                <div
                  data-testid="upgrade-outcome-budget-too-low"
                  className="rounded-2xl border border-amber-300 bg-amber-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-amber-900 font-black text-sm">
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                      <span>Ngân sách hiện tại chưa đủ để nâng cấp rõ rệt</span>
                    </div>
                    <p className="text-xs text-amber-900/90 leading-relaxed">
                      {result.additional_budget_needed_vnd
                        ? `Bạn nên tích lũy thêm khoảng ${formatVnd(result.additional_budget_needed_vnd)} để đạt mức tối thiểu ${formatVnd(result.minimum_recommended_budget_vnd ?? 0)} cho phương án tương thích tốt nhất.`
                        : 'Vui lòng tăng thêm ngân sách để mở khóa các linh kiện nâng cấp vượt trội hơn.'}
                    </p>
                  </div>
                  {result.minimum_recommended_budget_vnd && (
                    <button
                      type="button"
                      data-testid="upgrade-try-min-budget-btn"
                      onClick={() => void runAnalysis(result.minimum_recommended_budget_vnd!)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold whitespace-nowrap transition shadow-sm"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        Thử với mức tối thiểu {formatVnd(result.minimum_recommended_budget_vnd)}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* ALREADY_BALANCED */}
              {result.outcome_status === 'ALREADY_BALANCED' && (
                <div
                  data-testid="upgrade-outcome-already-balanced"
                  className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 flex items-start gap-3"
                >
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
                  <div className="space-y-1">
                    <h4 className="text-sm font-black text-emerald-900">
                      Cấu hình đã tối ưu, chưa cần nâng cấp gấp
                    </h4>
                    <p className="text-xs text-emerald-800 leading-relaxed">
                      Các linh kiện chính đang cân bằng tốt với mục tiêu sử dụng của bạn.
                    </p>
                  </div>
                </div>
              )}

              {/* PLATFORM_END_OF_LIFE */}
              {result.outcome_status === 'PLATFORM_END_OF_LIFE' && (
                <div
                  data-testid="upgrade-outcome-platform-eol"
                  className="rounded-2xl border border-red-200 bg-red-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-red-900 font-black text-sm">
                      <AlertTriangle className="w-5 h-5 text-smart-red" />
                      <span>Nền tảng đã chạm giới hạn nâng cấp lẻ</span>
                    </div>
                    <p className="text-xs text-red-800 leading-relaxed">
                      {result.minimum_recommended_budget_vnd
                        ? `Không còn linh kiện nâng cấp lẻ tương thích trên nền tảng hiện tại. Combo nâng cấp nền tảng tối thiểu cần khoảng ${formatVnd(result.minimum_recommended_budget_vnd)}.`
                        : 'Cấu hình đã hết vòng đời nâng cấp lẻ. Bạn nên xây dựng dàn PC mới trên nền tảng hiện đại hơn.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {result.minimum_recommended_budget_vnd && (
                      <button
                        type="button"
                        onClick={() => void runAnalysis(result.minimum_recommended_budget_vnd!)}
                        className="px-3.5 py-2 rounded-xl bg-white border border-red-200 text-smart-red hover:bg-red-100 text-xs font-bold whitespace-nowrap transition"
                      >
                        Xem combo {formatVnd(result.minimum_recommended_budget_vnd)}
                      </button>
                    )}
                    {onStartFreshBuild && (
                      <button
                        type="button"
                        onClick={onStartFreshBuild}
                        className="px-3.5 py-2 rounded-xl bg-smart-red hover:bg-red-700 text-white text-xs font-extrabold whitespace-nowrap transition"
                      >
                        Xóa nháp để build mới
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
