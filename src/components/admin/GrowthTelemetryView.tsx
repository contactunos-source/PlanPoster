'use client';

import React, { useState, useMemo, useId, useRef } from 'react';
import Link from 'next/link';
import type { GrowthTelemetryPayload, GrowthDailyPoint } from '@/app/api/admin/growth/route';
import {
  RefreshCw,
  Calendar,
  ExternalLink,
  Activity,
  Users,
  Clock,
  CheckCircle2,
  Radio,
  ArrowUpRight,
} from 'lucide-react';

export type GrowthPreset = 'all' | 'launch6d' | '6d' | '7d' | '14d' | '30d' | 'custom';

interface GrowthTelemetryViewProps {
  data: GrowthTelemetryPayload | null;
  isLoading: boolean;
  preset: GrowthPreset;
  customStart: string;
  customEnd: string;
  autoRefresh: boolean;
  onToggleAutoRefresh: () => void;
  onPresetChange: (preset: GrowthPreset) => void;
  onCustomRangeApply: (startDate: string, endDate: string) => void;
  onRefresh: () => void;
  isStandalonePage?: boolean;
}

function formatCompactNumber(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 10_000) return `${(val / 1_000).toFixed(1)}k`;
  return val.toLocaleString();
}

function getRetentionBadgeClass(pct: number | null): string {
  if (pct === null || pct === undefined) return 'text-gray-300';
  if (pct >= 50) return 'bg-[#9CE11C] text-gray-950 font-bold border border-[#8AD110]';
  if (pct >= 25) return 'bg-[#C1EE54] text-gray-950 font-bold border border-[#AEE135]';
  if (pct >= 10) return 'bg-[#DFF79E] text-gray-900 font-semibold border border-[#CCE97B]';
  if (pct > 0) return 'bg-[#F0FAD6] text-gray-800 font-semibold border border-[#E0F2B2]';
  return 'bg-gray-100 text-gray-500 font-medium border border-gray-200/70';
}

function formatWindowHeadline(preset: GrowthPreset, daysCount?: number): string {
  if (preset === 'launch6d') return 'First 6 days after launch';
  if (preset === '6d') return 'Last 6 days';
  if (preset === '7d') return 'Last 7 days';
  if (preset === '14d') return 'Last 14 days';
  if (preset === '30d') return 'Last 30 days';
  if (preset === 'custom') return `Custom window (${daysCount || 1} days)`;
  return `Since launch (${daysCount || 1} days)`;
}

function formatEventLabel(eventType: string): { label: string; badgeClass: string } {
  switch (eventType) {
    case 'post_published':
      return { label: 'Published', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'post_partially_published':
      return { label: 'Partial Publish', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'post_scheduled':
      return { label: 'Scheduled', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'post_failed':
      return { label: 'Post Failed', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' };
    case 'channel_connected':
      return { label: 'Channel Connected', badgeClass: 'bg-[#E7F6B8] text-[#284708] border-[#C9E774]' };
    case 'session_start':
      return { label: 'Session Started', badgeClass: 'bg-gray-100 text-gray-700 border-gray-200' };
    case 'user_sync':
      return { label: 'Signed In', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    case 'tab_view':
      return { label: 'Tab View', badgeClass: 'bg-slate-50 text-slate-600 border-slate-200' };
    default:
      return { label: eventType, badgeClass: 'bg-gray-50 text-gray-600 border-gray-200' };
  }
}

export const GrowthTelemetryView: React.FC<GrowthTelemetryViewProps> = ({
  data,
  isLoading,
  preset,
  customStart,
  customEnd,
  autoRefresh,
  onToggleAutoRefresh,
  onPresetChange,
  onCustomRangeApply,
  onRefresh,
  isStandalonePage = false,
}) => {
  const [draftStart, setDraftStart] = useState(customStart || '');
  const [draftEnd, setDraftEnd] = useState(customEnd || '');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const growthPlotRef = useRef<HTMLDivElement>(null);
  const growthGradId = useId().replace(/:/g, '');

  const presets: Array<{ id: GrowthPreset; label: string }> = [
    { id: 'all', label: 'All Time' },
    { id: 'launch6d', label: 'First 6 Days' },
    { id: '6d', label: 'Last 6 Days' },
    { id: '7d', label: 'Last 7 Days' },
    { id: '30d', label: 'Last 30 Days' },
    { id: 'custom', label: 'Custom' },
  ];

  const kpis = data?.kpis;
  const series = useMemo(() => data?.dailySeries || [], [data?.dailySeries]);
  const cohorts = useMemo(() => data?.cohorts || [], [data?.cohorts]);
  const footer = data?.footer;
  const win = data?.window;

  // Chart calculations (responsive SVG combo: bars for New Accounts + polyline for DAU)
  const chartLayout = useMemo(() => {
    const svgWidth = 560;
    const svgHeight = 235;
    const padLeft = 18;
    const padRight = 18;
    const padTop = 28;
    const padBottom = 30;
    const plotWidth = svgWidth - padLeft - padRight;
    const plotHeight = svgHeight - padTop - padBottom;

    const maxVal = Math.max(
      4,
      ...series.map((p) => Math.max(p.newAccounts || 0, p.dau || 0))
    );

    const n = Math.max(1, series.length);
    const slotW = plotWidth / n;
    const barW = Math.min(34, Math.max(4, slotW * 0.62));

    const peakDauIdx = series.reduce(
      (bestIdx, pt, i, arr) => (pt.dau > (arr[bestIdx]?.dau ?? -1) ? i : bestIdx),
      series.length > 0 ? 0 : -1
    );

    const points = series.map((pt, i) => {
      const cx = padLeft + slotW * i + slotW / 2;
      const barH = (pt.newAccounts / maxVal) * plotHeight;
      const barY = padTop + plotHeight - barH;
      const lineY = padTop + plotHeight - (pt.dau / maxVal) * plotHeight;
      return { ...pt, cx, barH, barY, barW, barX: cx - barW / 2, lineY, idx: i };
    });

    const polyPoints = points.map((p) => `${p.cx},${p.lineY}`).join(' ');
    const lineD = points.reduce(
      (acc, p, idx) => (idx === 0 ? `M ${p.cx} ${p.lineY}` : `${acc} L ${p.cx} ${p.lineY}`),
      ''
    );
    const baselineY = padTop + plotHeight;
    const areaD =
      points.length > 1
        ? `${lineD} L ${points[points.length - 1].cx} ${baselineY} L ${points[0].cx} ${baselineY} Z`
        : '';

    return {
      svgWidth,
      svgHeight,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotWidth,
      plotHeight,
      baselineY,
      maxVal,
      slotW,
      points,
      polyPoints,
      lineD,
      areaD,
      peakDauIdx,
    };
  }, [series]);

  const activeGrowthIdx =
    hoveredIdx !== null && series[hoveredIdx]
      ? hoveredIdx
      : series.length > 0
      ? series.length - 1
      : -1;
  const activeChartPoint =
    activeGrowthIdx >= 0 && chartLayout.points[activeGrowthIdx]
      ? chartLayout.points[activeGrowthIdx]
      : null;

  const handleGrowthPointerMove = (clientX: number) => {
    if (!growthPlotRef.current || chartLayout.points.length === 0) return;
    if (chartLayout.points.length === 1) {
      if (hoveredIdx !== 0) setHoveredIdx(0);
      return;
    }
    const rect = growthPlotRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const padLeftPct = (chartLayout.padLeft / chartLayout.svgWidth) * 100;
    const padRightPct = (chartLayout.padRight / chartLayout.svgWidth) * 100;
    const relPct = ((clientX - rect.left) / rect.width) * 100;
    const norm = Math.max(0, Math.min(1, (relPct - padLeftPct) / (100 - padLeftPct - padRightPct)));
    const nextIdx = Math.round(norm * (chartLayout.points.length - 1));
    if (nextIdx !== hoveredIdx) {
      setHoveredIdx(nextIdx);
    }
  };

  const hoveredPoint: GrowthDailyPoint | null =
    hoveredIdx !== null && series[hoveredIdx] ? series[hoveredIdx] : null;

  const revenueText = footer
    ? `₹${Number(footer.totalRevenue || 0).toLocaleString('en-IN')}`
    : '₹0';

  if (isLoading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-14 bg-gray-100 rounded-2xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-32 bg-gray-100 rounded-2xl border border-gray-200/70" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-72 bg-gray-100 rounded-2xl" />
          <div className="h-72 bg-gray-100 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 font-sans">
      {/* Main Presentation Shell */}
      <div className="bg-[#FCFCFA] border border-gray-200/90 rounded-3xl p-5 sm:p-7 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-6">
        {/* Top Meta Strip */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-2 border-b border-gray-200/70">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-base font-black text-gray-900 tracking-tight">Plan Poster</span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#B9EE3C] text-gray-950 text-[10px] font-black tracking-wider uppercase border border-[#A2DC20]">
              {preset === 'launch6d' ? 'Launch Week' : 'Organic Growth'}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200/80">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Real Supabase Telemetry
            </span>
            {!isStandalonePage && (
              <Link
                href="/admin/growth"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white hover:bg-gray-50 text-gray-700 text-[11px] font-semibold border border-gray-200 transition-colors"
                title="Open dedicated full-screen Launch & Growth page"
              >
                <span>Open Standalone Page</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Window Preset Pills */}
            <div className="bg-gray-100/90 p-1 rounded-xl flex flex-wrap items-center gap-1 border border-gray-200/80">
              {presets.map((p) => {
                const active = preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onPresetChange(p.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-white text-gray-900 shadow-xs border border-gray-200/80'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleAutoRefresh}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                autoRefresh
                  ? 'bg-[#EDF9CA] text-[#284207] border-[#C5E86C]'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
              title="Toggle 30-second live auto-refresh"
            >
              <Radio className={`w-3.5 h-3.5 ${autoRefresh ? 'text-[#4C820C]' : 'text-gray-400'}`} />
              <span>Live {autoRefresh ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-gray-50 text-gray-800 border border-gray-200 text-[11px] font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-gray-600 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* Custom Range Picker Row */}
        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2.5 bg-white border border-gray-200 rounded-2xl p-3">
            <Calendar className="w-4 h-4 text-gray-500 ml-1" />
            <span className="text-xs font-bold text-gray-700">Custom range:</span>
            <input
              type="date"
              value={draftStart}
              onChange={(e) => setDraftStart(e.target.value)}
              className="text-xs font-semibold text-gray-800 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-hidden focus:border-gray-900"
            />
            <span className="text-xs text-gray-400 font-semibold">to</span>
            <input
              type="date"
              value={draftEnd}
              onChange={(e) => setDraftEnd(e.target.value)}
              className="text-xs font-semibold text-gray-800 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-hidden focus:border-gray-900"
            />
            <button
              type="button"
              onClick={() => {
                if (draftStart && draftEnd) {
                  onCustomRangeApply(draftStart, draftEnd);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Apply Range
            </button>
          </div>
        )}

        {/* Headline Row */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-[28px] font-black text-gray-950 tracking-tight leading-tight">
              {formatWindowHeadline(preset, win?.daysCount)}
            </h1>
            {win && (
              <p className="text-xs font-semibold text-gray-500">
                {win.startLabel} — {win.endLabel}
              </p>
            )}
          </div>
          <div className="text-xs font-semibold text-gray-500">
            100% organic · no fake or demo data
          </div>
        </div>

        {/* Top 8 KPI Cards (2 Rows x 4 Columns) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Card 1: Hero Lime Highlighted Card — Accounts Created */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[#C8F552] via-[#B4EB38] to-[#9EE11F] border border-[#8FD414] shadow-xs flex flex-col justify-between min-h-[126px]">
            <div className="flex items-start justify-between gap-2">
              <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
                {(kpis?.accountsCreated ?? 0).toLocaleString()}
              </span>
              {preset !== 'all' && kpis && (
                <span className="text-[10px] font-extrabold text-gray-900/80 bg-white/45 px-2 py-0.5 rounded-full tabular-nums">
                  {kpis.accountsAllTime} total
                </span>
              )}
            </div>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-950">accounts created</div>
              <div className="text-[11px] font-semibold text-gray-900/80 mt-0.5">
                {preset === 'all'
                  ? `${kpis?.allTimeChannelConnectedPct ?? 0}% connected a channel (${kpis?.allTimeWithChannel ?? 0})`
                  : `${kpis?.channelConnectedPct ?? 0}% connected a channel (${kpis?.accountsWithChannel ?? 0})`}
              </div>
            </div>
          </div>

          {/* Card 2: Peak Daily Active Users */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
              {(kpis?.peakDau ?? 0).toLocaleString()}
            </span>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">peak daily active users</div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {kpis?.peakDauDate
                  ? `${(kpis.peakDayDevices || kpis.peakDau).toLocaleString()} devices that day (${kpis.peakDauDate})`
                  : 'No active days in selected window'}
              </div>
            </div>
          </div>

          {/* Card 3: Day-1 Retention */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
              {kpis?.day1RetentionPct ?? 0}%
            </span>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">day-1 retention</div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {kpis && kpis.largestCohortSize > 0
                  ? `largest cohort (${kpis.largestCohortSize} ${kpis.largestCohortSize === 1 ? 'signup' : 'signups'}, ${kpis.largestCohortDate})`
                  : 'no mature cohorts in range'}
              </div>
            </div>
          </div>

          {/* Card 4: Returning Actives % */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
              {kpis?.latestReturningPct ?? 0}%
            </span>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">
                of {kpis?.latestDayLabel || 'latest day'} actives were returning
              </div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {(kpis?.latestReturningCount ?? 0).toLocaleString()} of{' '}
                {(kpis?.latestTotalActives ?? 0).toLocaleString()} active signed-in users
              </div>
            </div>
          </div>

          {/* Card 5: Median Time Per Active User */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <div className="flex items-start justify-between gap-2">
              <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
                {(kpis?.medianSessionMinutes ?? 0).toFixed(1)} min
              </span>
              <Clock className="w-4 h-4 text-gray-300 shrink-0" />
            </div>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">median time per active user</div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {kpis && kpis.timedSessionsCount > 0
                  ? `per day · average ${kpis.avgPeakMinutes.toFixed(1)} min (${kpis.peakDurationDate || kpis.latestDayLabel})`
                  : 'active timer recording live sessions now'}
              </div>
            </div>
          </div>

          {/* Card 6: Accounts Posted */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
              {(kpis?.accountsPosted ?? 0).toLocaleString()}
            </span>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">accounts posted</div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {kpis?.accountsPostedPct ?? 0}% of all · posters return {kpis?.postersReturnPct ?? 0}% vs{' '}
                {kpis?.nonPostersReturnPct ?? 0}%
              </div>
            </div>
          </div>

          {/* Card 7: Posts & Channel Dispatches */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
              {formatCompactNumber(kpis?.totalPosts ?? 0)}
            </span>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">posts &amp; channel deliveries</div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {(kpis?.publishedPosts ?? 0).toLocaleString()} published ·{' '}
                {(kpis?.scheduledPosts ?? 0).toLocaleString()} scheduled ·{' '}
                {(kpis?.channelDispatches ?? 0).toLocaleString()} dispatches
              </div>
            </div>
          </div>

          {/* Card 8: Likes, Comments & Shares (Real Post Analytics) */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
              {formatCompactNumber(kpis?.totalEngagement ?? 0)}
            </span>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">likes, comments &amp; shares</div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {formatCompactNumber(kpis?.totalLikes ?? 0)} likes ·{' '}
                {formatCompactNumber(kpis?.totalComments ?? 0)} comments ·{' '}
                {formatCompactNumber(kpis?.totalShares ?? 0)} shares
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 2-Column Analytical Panels */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Panel: Signups & Daily Active Users Combo Chart (Image 1 Emerald Style) */}
          <div className="lg:col-span-6 bg-white border border-gray-200/85 rounded-3xl p-6 shadow-[0_8px_30px_rgba(15,23,42,0.04)] flex flex-col justify-between relative">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400 block">
                  Growth Telemetry
                </span>
                <h2 className="text-sm font-bold text-gray-900 tracking-tight mt-0.5">
                  Signups and daily active users
                </h2>
              </div>
              <div className="flex items-center gap-4 text-[11px] font-semibold text-gray-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-200 border border-emerald-400" />
                  New accounts
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                  Daily active users
                </span>
              </div>
            </div>

            {series.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-xs text-gray-400">
                No daily points in selected window.
              </div>
            ) : (
              <div
                ref={growthPlotRef}
                onMouseMove={(e) => handleGrowthPointerMove(e.clientX)}
                onMouseLeave={() => setHoveredIdx(null)}
                onTouchMove={(e) => {
                  if (e.touches[0]) handleGrowthPointerMove(e.touches[0].clientX);
                }}
                onTouchEnd={() => setHoveredIdx(null)}
                className="relative w-full h-[230px] select-none cursor-crosshair"
              >
                <svg
                  viewBox={`0 0 ${chartLayout.svgWidth} ${chartLayout.svgHeight}`}
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
                >
                  <defs>
                    <linearGradient id={growthGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity="0.30" />
                      <stop offset="65%" stopColor="#34D399" stopOpacity="0.10" />
                      <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  {/* Top subtle horizontal dashed reference line */}
                  <line
                    x1={chartLayout.padLeft}
                    x2={chartLayout.svgWidth - chartLayout.padRight}
                    y1={chartLayout.padTop}
                    y2={chartLayout.padTop}
                    stroke="#E5E7EB"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />

                  {/* Baseline */}
                  <line
                    x1={chartLayout.padLeft}
                    x2={chartLayout.svgWidth - chartLayout.padRight}
                    y1={chartLayout.baselineY}
                    y2={chartLayout.baselineY}
                    stroke="#F3F4F6"
                    strokeWidth="1"
                  />

                  {/* Soft Emerald Bars for New Accounts */}
                  {chartLayout.points.map((pt) => (
                    <g key={`bar-${pt.date}`}>
                      {pt.barH > 0 && (
                        <rect
                          x={pt.barX}
                          y={pt.barY}
                          width={pt.barW}
                          height={Math.max(2, pt.barH)}
                          rx={Math.min(5, pt.barW / 2)}
                          fill={hoveredIdx === pt.idx ? '#6EE7B7' : '#A7F3D0'}
                        />
                      )}
                    </g>
                  ))}

                  {/* DAU Emerald Area + Stroke */}
                  {chartLayout.points.length > 1 && (
                    <>
                      <path d={chartLayout.areaD} fill={`url(#${growthGradId})`} />
                      <path
                        d={chartLayout.lineD}
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  )}
                </svg>

                {/* Crisp HTML Overlay: Single Glowing Dot, Dashed Guide & Floating White Callout */}
                {activeChartPoint && (() => {
                  const xPct = (activeChartPoint.cx / chartLayout.svgWidth) * 100;
                  const yPct = (activeChartPoint.lineY / chartLayout.svgHeight) * 100;
                  const isHovering = hoveredIdx !== null;
                  const flipBelow = isHovering && yPct < 52;
                  const pillLeft = Math.max(16, Math.min(84, xPct));

                  return (
                    <div className="absolute inset-0 pointer-events-none">
                      {/* Vertical dashed hairline */}
                      <div
                        className="absolute border-l border-dashed border-gray-300/90"
                        style={
                          flipBelow
                            ? { left: `${xPct}%`, top: `${yPct}%`, height: '14px' }
                            : { left: `${xPct}%`, bottom: `calc(${100 - yPct}% + 6px)`, height: '14px' }
                        }
                      />

                      {/* Glowing Emerald Dot */}
                      <div
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-[#10B981] ring-4 ring-[#10B981]/25 shadow-[0_0_14px_rgba(16,185,129,0.65)]"
                        style={{ left: `${xPct}%`, top: `${yPct}%` }}
                      />

                      {/* Floating White Pill Tooltip */}
                      <div
                        className="absolute z-20 -translate-x-1/2 bg-white/95 backdrop-blur-xs border border-gray-200/90 rounded-xl shadow-[0_6px_22px_rgba(15,23,42,0.08)] px-3 py-1.5 text-[11px] whitespace-nowrap"
                        style={{
                          left: `${pillLeft}%`,
                          ...(flipBelow
                            ? { top: `calc(${yPct}% + 16px)` }
                            : { bottom: `calc(${100 - yPct}% + 16px)` }),
                        }}
                      >
                        {isHovering && hoveredPoint ? (
                          <div className="space-y-0.5 min-w-[155px]">
                            <div className="font-semibold text-gray-800 border-b border-gray-100 pb-0.5">
                              {hoveredPoint.label}
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-gray-400">New signups:</span>
                              <span className="font-semibold text-gray-900 tabular-nums">{hoveredPoint.newAccounts}</span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-gray-400">Daily active users:</span>
                              <span className="font-semibold text-[#10B981] tabular-nums">{hoveredPoint.dau}</span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-gray-400">Returning users:</span>
                              <span className="font-semibold text-gray-900 tabular-nums">{hoveredPoint.returningUsers}</span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-gray-400">Posts created:</span>
                              <span className="font-semibold text-gray-900 tabular-nums">{hoveredPoint.postsCreated}</span>
                            </div>
                          </div>
                        ) : (
                          <span className="font-semibold text-gray-600">
                            {activeChartPoint.label} · {activeChartPoint.dau} DAU
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Crisp HTML Monospace Uppercase X-Axis Labels */}
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between px-[3%] pointer-events-none">
                  {(() => {
                    const pts = chartLayout.points;
                    if (pts.length === 0) return null;
                    if (pts.length === 1) {
                      return (
                        <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-gray-400 mx-auto">
                          {pts[0].label}
                        </span>
                      );
                    }
                    const target = Math.min(4, pts.length);
                    const idxs = Array.from(
                      new Set(
                        Array.from({ length: target }, (_, k) =>
                          Math.round((k / Math.max(1, target - 1)) * (pts.length - 1))
                        )
                      )
                    ).sort((a, b) => a - b);
                    return idxs.map((idx) => (
                      <span
                        key={`xtick-${pts[idx].date}`}
                        className="font-mono text-[10px] font-medium uppercase tracking-wider text-gray-400"
                      >
                        {pts[idx].label}
                      </span>
                    ));
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Retention Cohort Table by Signup Day */}
          <div className="lg:col-span-6 bg-white border border-gray-200/85 rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-black text-gray-950 tracking-tight">
                Retention by signup day
              </h2>
              <span className="text-[11px] font-medium text-gray-400">
                Cohort retention (%)
              </span>
            </div>

            {cohorts.length === 0 ? (
              <div className="h-56 flex flex-col items-center justify-center text-center gap-3 px-4">
                <p className="text-xs text-gray-500 max-w-xs">
                  No new user signups occurred within this selected date range ({win?.startLabel} — {win?.endLabel}).
                </p>
                {preset !== 'all' && (
                  <button
                    type="button"
                    onClick={() => onPresetChange('all')}
                    className="px-3.5 py-1.5 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>View All Launch Cohorts</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-100 text-[11px] font-bold text-gray-400">
                      <th className="py-2 pr-3 font-semibold">Signed up</th>
                      <th className="py-2 px-3 font-semibold text-right">Accounts</th>
                      <th className="py-2 px-3 font-semibold text-center">Day 1</th>
                      <th className="py-2 px-3 font-semibold text-center">Day 2</th>
                      <th className="py-2 pl-3 font-semibold text-center">Day 3</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-xs">
                    {cohorts.map((row) => (
                      <tr key={row.cohortDate} className="hover:bg-gray-50/70 transition-colors">
                        <td className="py-2.5 pr-3 font-bold text-gray-900 whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-gray-800 tabular-nums">
                          {row.accounts.toLocaleString()}
                        </td>
                        {[
                          { pct: row.day1Pct, cnt: row.day1Count, day: 1 },
                          { pct: row.day2Pct, cnt: row.day2Count, day: 2 },
                          { pct: row.day3Pct, cnt: row.day3Count, day: 3 },
                        ].map((cell) => (
                          <td key={cell.day} className="py-2 px-2 text-center">
                            {cell.pct === null ? (
                              <span className="text-gray-300 font-semibold">—</span>
                            ) : (
                              <span
                                title={`${cell.cnt ?? 0} of ${row.accounts} accounts returned on Day ${cell.day}`}
                                className={`inline-block min-w-[54px] px-2.5 py-1 rounded-md text-[11px] tabular-nums ${getRetentionBadgeClass(
                                  cell.pct
                                )}`}
                              >
                                {cell.pct.toFixed(1)}%
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Summary Footer Strip matching Reference Layout */}
        <div className="pt-3 border-t border-gray-200/80 flex flex-col md:flex-row md:items-center justify-between gap-2 text-[11px] font-medium text-gray-500">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold text-gray-700">Also:</span>
            <span>{(footer?.verifiedAccounts ?? 0).toLocaleString()} verified accounts</span>
            <span>·</span>
            <span>{(footer?.connectedChannels ?? 0).toLocaleString()} connected channels</span>
            <span>·</span>
            <span>{footer?.mobileSharePct ?? 0}% mobile</span>
            <span>·</span>
            <span>
              {(footer?.paidSubscriptions ?? 0).toLocaleString()} paid subscriptions ({revenueText} billing)
            </span>
            <span>·</span>
            <span>{(footer?.activeWorkspaces ?? 0).toLocaleString()} workspaces</span>
          </div>
          <div className="text-gray-400 font-semibold shrink-0 tabular-nums">
            {win ? `${win.endLabel} counted until ${win.cutoffTime} (${win.timezone})` : 'Live sync'}
          </div>
        </div>
      </div>

      {/* Live Product Telemetry Stream & Channel Distribution Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Live Events Log */}
        <div className="lg:col-span-8 bg-white border border-gray-200/90 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#4C820C]" />
              <h3 className="text-sm font-black text-gray-900">Real-Time Organic Telemetry Stream</h3>
            </div>
            <span className="text-[11px] font-semibold text-gray-400">
              Latest 20 verified Supabase events
            </span>
          </div>

          {!data?.recentEvents || data.recentEvents.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-500 bg-gray-50/70 rounded-xl border border-dashed border-gray-200">
              Live event streaming just went online. Every sign-in, active dashboard session heartbeat, channel connect, and post dispatch will appear here in real time.
            </div>
          ) : (
            <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
              {data.recentEvents.map((ev) => {
                const badge = formatEventLabel(ev.eventType);
                return (
                  <div
                    key={ev.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                      <span className="font-semibold text-gray-800 truncate">{ev.actorEmail}</span>
                    </div>
                    <span className="text-[11px] text-gray-400 tabular-nums shrink-0">
                      {new Date(ev.createdAt).toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Channel Mix & Verification Card */}
        <div className="lg:col-span-4 bg-white border border-gray-200/90 rounded-2xl p-5 shadow-2xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-gray-700" />
              <h3 className="text-sm font-black text-gray-900">Connected Channel Mix</h3>
            </div>
            <div className="space-y-2.5">
              {Object.entries(footer?.platformBreakdown || {}).length === 0 ? (
                <p className="text-xs text-gray-400">No social channels connected yet.</p>
              ) : (
                Object.entries(footer?.platformBreakdown || {}).map(([platform, count]) => (
                  <div key={platform} className="flex items-center justify-between text-xs">
                    <span className="capitalize font-bold text-gray-700">{platform}</span>
                    <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-900 font-bold tabular-nums">
                      {count}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-gray-100 space-y-1.5 text-[11px] text-gray-500">
            <div className="flex items-center gap-1.5 text-emerald-700 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Data Integrity Guarantee</span>
            </div>
            <p className="leading-relaxed">
              Every counter above queries live Supabase Auth, profiles, active session heartbeats, connected channels, posts, and payments. Demo guest sessions are strictly excluded.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
