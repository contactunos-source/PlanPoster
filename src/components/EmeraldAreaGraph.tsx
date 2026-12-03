'use client';

import React, { useId, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

export interface EmeraldGraphPoint {
  label: string;
  fullLabel?: string;
  value: number;
  details?: Array<{ label: string; value: string; highlight?: boolean }>;
}

export interface EmeraldGraphTab {
  id: string;
  label: string;
}

export interface EmeraldGraphSummaryRow {
  icon?: React.ReactNode;
  label: string;
  value: string;
}

interface EmeraldAreaGraphProps {
  title?: string;
  subtitle?: string;
  tabs?: EmeraldGraphTab[];
  activeTabId?: string;
  onTabChange?: (tabId: string) => void;
  headlineValue?: string;
  deltaPercent?: number | null;
  deltaLabel?: string;
  data: EmeraldGraphPoint[];
  valuePrefix?: string;
  valueSuffix?: string;
  summaryRows?: EmeraldGraphSummaryRow[];
  actionLabel?: string;
  onActionClick?: () => void;
  heightClass?: string;
  embedded?: boolean;
}

const PAD_X_PCT = 3;
const TOP_PCT = 24;
const BOTTOM_PCT = 84;

export const EmeraldAreaGraph: React.FC<EmeraldAreaGraphProps> = ({
  title,
  subtitle,
  tabs,
  activeTabId,
  onTabChange,
  headlineValue,
  deltaPercent,
  deltaLabel,
  data,
  valuePrefix = '',
  valueSuffix = '',
  summaryRows,
  actionLabel,
  onActionClick,
  heightClass = 'h-56 sm:h-64',
  embedded = false,
}) => {
  const gradId = useId().replace(/:/g, '');
  const plotRef = useRef<HTMLDivElement>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const safeData = data || [];
  const count = safeData.length;
  const maxVal = count > 0 ? Math.max(...safeData.map((d) => d.value), 0) : 0;
  const scaleMax = maxVal > 0 ? maxVal : 1;

  const points = safeData.map((d, idx) => {
    const ratio = count === 1 ? 0.5 : idx / Math.max(1, count - 1);
    const xPct = PAD_X_PCT + ratio * (100 - 2 * PAD_X_PCT);
    const yNorm = d.value / scaleMax;
    const yPct = BOTTOM_PCT - yNorm * (BOTTOM_PCT - TOP_PCT);
    return {
      ...d,
      idx,
      xPct,
      yPct,
      svgX: xPct * 10,
      svgY: yPct * 2,
    };
  });

  const lineD = points.reduce(
    (acc, p, idx) => (idx === 0 ? `M ${p.svgX} ${p.svgY}` : `${acc} L ${p.svgX} ${p.svgY}`),
    ''
  );
  const baselineSvgY = BOTTOM_PCT * 2;
  const areaD =
    points.length > 1
      ? `${lineD} L ${points[points.length - 1].svgX} ${baselineSvgY} L ${points[0].svgX} ${baselineSvgY} Z`
      : '';

  const defaultIdx = points.length > 0 ? points.length - 1 : -1;
  const activeIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < points.length ? hoveredIdx : defaultIdx;
  const activePoint = activeIdx >= 0 ? points[activeIdx] : null;
  const isInteractiveHover = hoveredIdx !== null && activePoint !== null;

  const handlePointerMove = (clientX: number) => {
    if (!plotRef.current || points.length === 0) return;
    if (points.length === 1) {
      if (hoveredIdx !== 0) setHoveredIdx(0);
      return;
    }
    const rect = plotRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relPct = ((clientX - rect.left) / rect.width) * 100;
    const norm = Math.max(0, Math.min(1, (relPct - PAD_X_PCT) / (100 - 2 * PAD_X_PCT)));
    const nextIdx = Math.round(norm * (points.length - 1));
    if (nextIdx !== hoveredIdx) {
      setHoveredIdx(nextIdx);
    }
  };

  // Pick 3-4 clean uppercase date ticks matching Image 1
  const tickPoints = (() => {
    if (points.length === 0) return [];
    if (points.length === 1) return [points[0]];
    if (points.length <= 4) return points;
    const targetTicks = points.length >= 10 ? 3 : 4;
    const indices = new Set<number>();
    for (let i = 0; i < targetTicks; i++) {
      indices.add(Math.round((i / (targetTicks - 1)) * (points.length - 1)));
    }
    return Array.from(indices)
      .sort((a, b) => a - b)
      .map((i) => points[i]);
  })();

  const formattedHeadline =
    headlineValue !== undefined
      ? headlineValue
      : activePoint
      ? `${valuePrefix}${activePoint.value.toLocaleString()}${valueSuffix}`
      : '0';

  const cardInner = (
    <div className="space-y-5">
      {/* Header Row: Micro-Label + Segmented Pill Tabs */}
      {(title || (tabs && tabs.length > 0)) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {title ? (
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400 block">
                {title}
              </span>
              {subtitle && (
                <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>
              )}
            </div>
          ) : (
            <div />
          )}

          {tabs && tabs.length > 0 && onTabChange && (
            <div className="inline-flex items-center bg-[#F3F4F6] border border-gray-200/75 rounded-full p-1 self-start sm:self-auto">
              {tabs.map((tab) => {
                const isActive = tab.id === activeTabId;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onTabChange(tab.id)}
                    className={`px-4 py-1.5 rounded-full text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-gray-900 font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                        : 'text-gray-500 hover:text-gray-900 font-medium'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Big Tabular Headline Metric + Delta Badge */}
      {headlineValue !== undefined && (
        <div className="flex flex-wrap items-baseline gap-3">
          <span className="text-3xl sm:text-[40px] font-bold tracking-tight text-[#1F2937] tabular-nums leading-none">
            {formattedHeadline}
          </span>

          {deltaPercent !== null && deltaPercent !== undefined ? (
            <span
              className={`inline-flex items-center gap-0.5 text-xs font-bold tabular-nums px-2 py-0.5 rounded-full ${
                deltaPercent >= 0
                  ? 'text-[#10B981] bg-emerald-50/90 border border-emerald-200/70'
                  : 'text-rose-600 bg-rose-50/90 border border-rose-200/70'
              }`}
            >
              {deltaPercent >= 0 ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
              <span>{Math.abs(deltaPercent)}%</span>
            </span>
          ) : deltaLabel ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#10B981] bg-emerald-50/90 border border-emerald-200/70 px-2.5 py-0.5 rounded-full">
              {deltaLabel}
            </span>
          ) : null}
        </div>
      )}

      {/* Chart Canvas (Smooth SVG Line + Gradient + Crisp Unstretched HTML Overlay) */}
      {points.length === 0 ? (
        <div className={`${heightClass} flex items-center justify-center text-xs text-gray-400`}>
          No data available for this range.
        </div>
      ) : (
        <div className="space-y-2.5">
          <div
            ref={plotRef}
            onMouseMove={(e) => handlePointerMove(e.clientX)}
            onMouseLeave={() => setHoveredIdx(null)}
            onTouchMove={(e) => {
              if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
            }}
            onTouchEnd={() => setHoveredIdx(null)}
            className={`relative ${heightClass} w-full select-none cursor-crosshair`}
          >
            {/* SVG Layer: Scaled Line & Vertical Emerald Gradient Only */}
            <svg
              viewBox="0 0 1000 200"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.30" />
                  <stop offset="65%" stopColor="#34D399" stopOpacity="0.10" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
              </defs>

              {/* Subtle Image-1 Top Horizontal Dashed Reference Line */}
              <line
                x1={PAD_X_PCT * 10}
                y1={TOP_PCT * 2}
                x2={(100 - PAD_X_PCT) * 10}
                y2={TOP_PCT * 2}
                stroke="#E5E7EB"
                strokeWidth="1"
                strokeDasharray="4 4"
              />

              {/* Area + Crisp Emerald Curve */}
              {points.length === 1 ? (
                <line
                  x1={PAD_X_PCT * 10}
                  y1={points[0].svgY}
                  x2={(100 - PAD_X_PCT) * 10}
                  y2={points[0].svgY}
                  stroke="#10B981"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              ) : (
                <>
                  <path d={areaD} fill={`url(#${gradId})`} />
                  <path
                    d={lineD}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}
            </svg>

            {/* HTML Overlay: Vertical Stem, Floating White Callout Pill & Glowing Green Dot */}
            {activePoint && (() => {
              const flipBelow = isInteractiveHover && activePoint.yPct < 52;
              const pillLeft = Math.max(14, Math.min(86, activePoint.xPct));
              return (
                <div className="absolute inset-0 pointer-events-none">
                  {/* Delicate vertical dashed guide line */}
                  <div
                    className="absolute border-l border-dashed border-gray-300/90"
                    style={
                      flipBelow
                        ? {
                            left: `${activePoint.xPct}%`,
                            top: `${activePoint.yPct}%`,
                            height: '16px',
                          }
                        : {
                            left: `${activePoint.xPct}%`,
                            bottom: `calc(${100 - activePoint.yPct}% + 6px)`,
                            height: '14px',
                          }
                    }
                  />

                  {/* Glowing Emerald Active Dot (Perfect Circle at All Aspect Ratios) */}
                  <div
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-[#10B981] ring-4 ring-[#10B981]/25 shadow-[0_0_14px_rgba(16,185,129,0.65)]"
                    style={{
                      left: `${activePoint.xPct}%`,
                      top: `${activePoint.yPct}%`,
                    }}
                  />

                  {/* White Floating Pill Callout */}
                  <div
                    className="absolute z-20 -translate-x-1/2 bg-white/95 backdrop-blur-xs border border-gray-200/90 rounded-xl shadow-[0_6px_22px_rgba(15,23,42,0.08)] px-3 py-1.5 text-xs whitespace-nowrap"
                    style={{
                      left: `${pillLeft}%`,
                      ...(flipBelow
                        ? { top: `calc(${activePoint.yPct}% + 16px)` }
                        : { bottom: `calc(${100 - activePoint.yPct}% + 18px)` }),
                    }}
                  >
                    {isInteractiveHover ? (
                      <div className="space-y-1 min-w-[144px]">
                        <div className="font-semibold text-gray-800 text-[11px] border-b border-gray-100 pb-0.5">
                          {activePoint.fullLabel || activePoint.label}
                        </div>
                        {activePoint.details && activePoint.details.length > 0 ? (
                          <div className="space-y-0.5 text-[11px]">
                            {activePoint.details.map((row) => (
                              <div key={row.label} className="flex items-center justify-between gap-4">
                                <span className="text-gray-400">{row.label}:</span>
                                <span
                                  className={`font-semibold tabular-nums ${
                                    row.highlight ? 'text-[#10B981]' : 'text-gray-900'
                                  }`}
                                >
                                  {row.value}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="font-bold text-gray-900 tabular-nums text-xs">
                            {valuePrefix}
                            {activePoint.value.toLocaleString()}
                            {valueSuffix}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-gray-600">
                        {activePoint.label}
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* X-Axis Mono Uppercase Labels (Zero Overlapping) */}
          <div className="flex items-center justify-between px-[3%] pt-1">
            {tickPoints.map((tp, idx) => (
              <span
                key={`${tp.label}-${idx}`}
                className="font-mono text-[11px] font-medium uppercase tracking-wider text-gray-400"
              >
                {tp.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Optional Clean Summary Rows + Action Button (Matching Image 1 Bottom Section) */}
      {summaryRows && summaryRows.length > 0 && (
        <div className="pt-3 border-t border-gray-100 space-y-3">
          {summaryRows.map((row) => (
            <div key={row.label} className="flex items-center justify-between text-xs sm:text-sm">
              <div className="flex items-center gap-2.5 text-gray-600 font-medium">
                {row.icon && <span className="text-gray-400 shrink-0">{row.icon}</span>}
                <span>{row.label}</span>
              </div>
              <span className="font-bold text-gray-900 tabular-nums">{row.value}</span>
            </div>
          ))}
        </div>
      )}

      {actionLabel && onActionClick && (
        <button
          type="button"
          onClick={onActionClick}
          className="w-full py-2.5 px-4 rounded-2xl bg-white hover:bg-gray-50 active:bg-gray-100/80 border border-gray-200/90 text-xs sm:text-sm font-semibold text-gray-800 shadow-2xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>{actionLabel}</span>
          <span aria-hidden="true">→</span>
        </button>
      )}
    </div>
  );

  if (embedded) {
    return cardInner;
  }

  return (
    <div className="bg-white border border-gray-200/85 rounded-3xl p-6 sm:p-7 shadow-[0_8px_30px_rgba(15,23,42,0.04)]">
      {cardInner}
    </div>
  );
};
