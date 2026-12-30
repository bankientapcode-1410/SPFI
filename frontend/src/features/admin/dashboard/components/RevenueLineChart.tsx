import React, { useEffect, useRef, useState } from 'react';
import { formatOrderVnd } from '@/utils/orderLabels';
import type { RevenuePoint, SeriesGranularity } from '../types/dashboard.types';
import {
  EMPTY_PERIOD_MESSAGE,
  formatBucket,
  formatBucketTick,
  formatCompactVnd,
  formatNumber,
  niceAxisTicks,
} from '../utils/dashboardFormat';
import { DashboardCard, EmptyNote } from './DashboardCard';

const HEIGHT = 320;
const PAD = { top: 12, right: 16, bottom: 28, left: 60 };
const LINE_COLOR = '#1A44D8';
const TOOLTIP_WIDTH = 168;

interface RevenueLineChartProps {
  points: RevenuePoint[];
  granularity: SeriesGranularity;
  className?: string;
}

/** Chiều rộng thật của khung, để chữ trong SVG không bị co giãn theo màn hình. */
function useWidth(initial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

const LineChart: React.FC<Omit<RevenueLineChartProps, 'className'>> = ({ points, granularity }) => {
  const { ref, width } = useWidth(640);
  const [active, setActive] = useState<number | null>(null);

  const plotWidth = Math.max(width - PAD.left - PAD.right, 1);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const baseline = PAD.top + plotHeight;
  const last = points.length - 1;
  const axisTicks = niceAxisTicks(Math.max(...points.map((p) => p.revenue)));
  const axisMax = axisTicks[axisTicks.length - 1];
  const xOf = (index: number) =>
    PAD.left + (last === 0 ? plotWidth / 2 : (index / last) * plotWidth);
  const yOf = (value: number) => baseline - (value / axisMax) * plotHeight;

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i)},${yOf(p.revenue)}`).join('');
  const area = `${line}L${xOf(last)},${baseline}L${xOf(0)},${baseline}Z`;

  const maxTicks = Math.max(2, Math.floor(plotWidth / 64));
  const tickStep = Math.ceil(points.length / maxTicks);
  const activeIndex = active === null ? null : Math.min(active, last);
  const activePoint = activeIndex === null ? null : points[activeIndex];

  const handlePointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left - PAD.left) / plotWidth;
    setActive(Math.min(last, Math.max(0, Math.round(ratio * last))));
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    const from = active ?? last;
    const next: Record<string, number> = {
      ArrowLeft: active === null ? last : from - 1,
      ArrowRight: active === null ? 0 : from + 1,
      Home: 0,
      End: last,
    };
    if (event.key === 'Escape') setActive(null);
    if (!(event.key in next)) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, next[event.key])));
  };

  const activeText =
    activePoint &&
    `${formatBucket(activePoint.bucket_start, granularity)}: ${formatOrderVnd(activePoint.revenue)}, ${formatNumber(activePoint.order_count)} đơn`;

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="group"
      aria-label="Biểu đồ doanh thu, dùng phím mũi tên để xem từng mốc"
      onKeyDown={handleKeyDown}
      onBlur={() => setActive(null)}
      className="relative rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-smart-blue/40"
    >
      <svg
        width={width}
        height={HEIGHT}
        className="block max-w-full"
        aria-hidden="true"
        data-testid="revenue-line-chart"
        onPointerMove={handlePointer}
        onPointerDown={handlePointer}
        onPointerLeave={() => setActive(null)}
      >
        {axisTicks.map((value) => (
          <g key={value}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={yOf(value)}
              y2={yOf(value)}
              stroke={value === 0 ? '#CBD5E1' : '#E8ECF1'}
              strokeWidth={1}
            />
            <text
              x={PAD.left - 8}
              y={yOf(value) + 4}
              textAnchor="end"
              className="fill-ink-muted text-[11px] tabular-nums"
            >
              {formatCompactVnd(value)}
            </text>
          </g>
        ))}

        {points.map((point, index) =>
          index % tickStep === 0 ? (
            <text
              key={point.bucket_start}
              x={xOf(index)}
              y={HEIGHT - 8}
              textAnchor="middle"
              className="fill-ink-muted text-[11px] tabular-nums"
            >
              {formatBucketTick(point.bucket_start, granularity)}
            </text>
          ) : null
        )}

        {points.length > 1 ? (
          <>
            <path d={area} fill={LINE_COLOR} fillOpacity={0.1} />
            <path
              d={line}
              fill="none"
              stroke={LINE_COLOR}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              data-testid="revenue-line"
            />
          </>
        ) : (
          <circle
            cx={xOf(0)}
            cy={yOf(points[0].revenue)}
            r={5}
            fill={LINE_COLOR}
            data-testid="revenue-single-point"
          />
        )}

        {activeIndex !== null && activePoint && (
          <>
            <line
              x1={xOf(activeIndex)}
              x2={xOf(activeIndex)}
              y1={PAD.top}
              y2={baseline}
              stroke="#94A3B8"
              strokeWidth={1}
            />
            <circle
              cx={xOf(activeIndex)}
              cy={yOf(activePoint.revenue)}
              r={5}
              fill={LINE_COLOR}
              stroke="#FFFFFF"
              strokeWidth={2}
            />
          </>
        )}
      </svg>

      {activeIndex !== null && activePoint && (
        <div
          data-testid="revenue-tooltip"
          className="pointer-events-none absolute top-2 rounded-lg border border-slate-900/[0.08] bg-white px-3 py-2 text-xs shadow-ink-float"
          style={{
            width: TOOLTIP_WIDTH,
            left:
              xOf(activeIndex) + TOOLTIP_WIDTH + 12 > width
                ? Math.max(0, xOf(activeIndex) - TOOLTIP_WIDTH - 12)
                : xOf(activeIndex) + 12,
          }}
        >
          <p className="text-ink-muted">{formatBucket(activePoint.bucket_start, granularity)}</p>
          <p className="mt-0.5 text-sm font-medium text-ink-primary tabular-nums">
            {formatOrderVnd(activePoint.revenue)}
          </p>
          <p className="text-ink-secondary tabular-nums">{formatNumber(activePoint.order_count)} đơn</p>
        </div>
      )}
      <span className="sr-only" aria-live="polite">
        {activeText}
      </span>
    </div>
  );
};

export const RevenueLineChart: React.FC<RevenueLineChartProps> = ({
  points,
  granularity,
  className,
}) => {
  const [showTable, setShowTable] = useState(false);
  const isEmpty = points.every((point) => point.order_count === 0);

  return (
    <DashboardCard
      title="Doanh thu theo thời gian"
      className={className}
      action={
        isEmpty ? undefined : (
          <button
            type="button"
            aria-pressed={showTable}
            onClick={() => setShowTable((value) => !value)}
            className="text-xs font-medium text-smart-blue hover:underline"
          >
            {showTable ? 'Xem biểu đồ' : 'Xem bảng số liệu'}
          </button>
        )
      }
    >
      {isEmpty ? (
        <EmptyNote className="h-[320px]">{EMPTY_PERIOD_MESSAGE}</EmptyNote>
      ) : showTable ? (
        <div className="h-[320px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-white text-ink-muted">
              <tr className="border-b border-slate-900/[0.08]">
                <th className="py-2 text-left font-medium">Thời gian</th>
                <th className="py-2 text-right font-medium">Số đơn</th>
                <th className="py-2 text-right font-medium">Doanh thu</th>
              </tr>
            </thead>
            <tbody className="tabular-nums text-ink-primary">
              {points.map((point) => (
                <tr key={point.bucket_start} className="border-b border-slate-900/[0.05]">
                  <td className="py-1.5">{formatBucket(point.bucket_start, granularity)}</td>
                  <td className="py-1.5 text-right">{formatNumber(point.order_count)}</td>
                  <td className="py-1.5 text-right">{formatOrderVnd(point.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <LineChart points={points} granularity={granularity} />
      )}
    </DashboardCard>
  );
};
