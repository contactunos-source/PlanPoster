'use client';

import React, { useState, useMemo, useId, useRef } from 'react';
import Link from 'next/link';
import type {
  GrowthTelemetryPayload,
  GrowthDailyPoint,
  GrowthCohortRow,
} from '@/app/api/admin/growth/route';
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
  ChevronRight,
  X,
  Flame,
  Sparkles,
} from 'lucide-react';

export type GrowthPreset = 'all' | 'launch6d' | 'today' | '6d' | '7d' | '14d' | '30d' | '90d' | 'custom';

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
  onOpenUserProfile?: (userEmailOrId: string) => void;
  isStandalonePage?: boolean;
}

function formatCompactNumber(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 10_000) return `${(val / 1_000).toFixed(1)}k`;
  return val.toLocaleString();
}

function getRetentionBadgeClass(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return 'text-gray-300';
  if (pct >= 50) return 'bg-[#9CE11C] text-gray-950 font-bold border border-[#8AD110]';
  if (pct >= 25) return 'bg-[#C1EE54] text-gray-950 font-bold border border-[#AEE135]';
  if (pct >= 10) return 'bg-[#DFF79E] text-gray-900 font-semibold border border-[#CCE97B]';
  if (pct > 0) return 'bg-[#F0FAD6] text-gray-800 font-semibold border border-[#E0F2B2]';
  return 'bg-gray-100 text-gray-500 font-medium border border-gray-200/70';
}

function formatWindowHeadline(preset: GrowthPreset, daysCount?: number): string {
  if (preset === 'today') return 'Today';
  if (preset === 'launch6d') return 'First 6 days after launch';
  if (preset === '6d') return 'Last 6 days';
  if (preset === '7d') return 'Last 7 days';
  if (preset === '14d') return 'Last 14 days';
  if (preset === '30d') return 'Last 30 days';
  if (preset === '90d') return 'Last 90 days';
  if (preset === 'custom') return `Selected range (${daysCount || 1} ${(daysCount || 1) === 1 ? 'day' : 'days'})`;
  return `Since launch (${daysCount || 1} days)`;
}

const TAB_LABELS: Record<string, string> = {
  'new-post': 'New Post',
  'create-composer': 'Post Composer',
  'posts-all': 'All Posts',
  'posts-scheduled': 'Scheduled Posts',
  'posts-posted': 'Published Posts',
  'posts-drafts': 'Drafts',
  'posts-failed': 'Failed Posts',
  'calendar': 'Calendar',
  'insights': 'Insights',
  'analytics': 'Analytics',
  'connections': 'Channels',
  'plans-billings': 'Plans & Billing',
  'settings': 'Settings',
};

function formatHumanEvent(
  eventType: string,
  metadata?: Record<string, unknown>
): { label: string; detail: string; badgeClass: string; category: 'auth' | 'features' | 'posts' } {
  const rawTab = typeof metadata?.tab === 'string' ? metadata.tab : '';
  const niceTab = TAB_LABELS[rawTab] || rawTab;
  const deviceCat = typeof metadata?.device_category === 'string' ? metadata.device_category : '';

  switch (eventType) {
    case 'post_published':
      return {
        label: 'Published Post',
        detail: 'Sent live post to social channels',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        category: 'posts',
      };
    case 'post_partially_published':
      return {
        label: 'Partial Publish',
        detail: 'Published to selected channels',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
        category: 'posts',
      };
    case 'post_scheduled':
      return {
        label: 'Scheduled Post',
        detail: 'Queued post on calendar',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
        category: 'posts',
      };
    case 'post_created':
      return {
        label: 'Created Post',
        detail: 'Saved or drafted post',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        category: 'posts',
      };
    case 'post_failed':
      return {
        label: 'Post Failed',
        detail: 'Dispatch error logged',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        category: 'posts',
      };
    case 'channel_connected':
      return {
        label: 'Connected Channel',
        detail: typeof metadata?.platform === 'string' ? `Connected ${metadata.platform}` : 'Linked social channel',
        badgeClass: 'bg-[#E7F6B8] text-[#284708] border-[#C9E774]',
        category: 'posts',
      };
    case 'session_start':
      return {
        label: 'Started Session',
        detail: `${niceTab ? `Opened ${niceTab}` : 'Entered workspace'}${deviceCat ? ` · ${deviceCat}` : ''}`,
        badgeClass: 'bg-gray-100 text-gray-800 border-gray-200',
        category: 'auth',
      };
    case 'user_sync':
      return {
        label: 'Signed In',
        detail: `Verified login${deviceCat ? ` · ${deviceCat}` : ''}`,
        badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        category: 'auth',
      };
    case 'tab_resumed':
      return {
        label: 'Returned to App',
        detail: `Resumed active tab${deviceCat ? ` · ${deviceCat}` : ''}`,
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
        category: 'auth',
      };
    case 'tab_view':
      return {
        label: niceTab ? `Opened ${niceTab}` : 'Opened Feature',
        detail: typeof metadata?.path === 'string' ? metadata.path : 'Switched page',
        badgeClass: 'bg-slate-50 text-slate-700 border-slate-200',
        category: 'features',
      };
    default:
      return {
        label: eventType.replace(/_/g, ' '),
        detail: niceTab || '',
        badgeClass: 'bg-gray-50 text-gray-600 border-gray-200',
        category: 'features',
      };
  }
}

function formatDateTimeShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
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
  onOpenUserProfile,
  isStandalonePage = false,
}) => {
  const win = data?.window;
  const kpis = data?.kpis;
  const series = useMemo(() => data?.dailySeries || [], [data?.dailySeries]);
  const cohorts = useMemo(() => data?.cohorts || [], [data?.cohorts]);
  const userProfiles = useMemo(() => data?.userRetentionProfiles || [], [data?.userRetentionProfiles]);
  const footer = data?.footer;

  const [showCalendarBar, setShowCalendarBar] = useState(false);
  const [draftStart, setDraftStart] = useState<string>('');
  const [draftEnd, setDraftEnd] = useState<string>('');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedCohortDate, setSelectedCohortDate] = useState<string | null>(null);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);
  const [activityFilter, setActivityFilter] = useState<'all' | 'auth' | 'features' | 'posts'>('all');

  const growthPlotRef = useRef<HTMLDivElement>(null);
  const growthGradId = useId().replace(/:/g, '');

  const effectiveDraftStart = draftStart || customStart || win?.startDate || '';
  const effectiveDraftEnd = draftEnd || customEnd || win?.endDate || '';
  const todayIso = win?.todayDate || win?.endDate || new Date().toISOString().slice(0, 10);

  const presets: Array<{ id: GrowthPreset; label: string }> = [
    { id: 'all', label: 'All Time' },
    { id: 'today', label: 'Today' },
    { id: '7d', label: '7 Days' },
    { id: '14d', label: '14 Days' },
    { id: '30d', label: '30 Days' },
    { id: 'launch6d', label: 'Launch Week' },
    { id: 'custom', label: 'Calendar' },
  ];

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

    const maxVal = Math.max(4, ...series.map((p) => Math.max(p.newAccounts || 0, p.dau || 0)));
    const n = Math.max(1, series.length);
    const slotW = plotWidth / n;
    const barW = Math.min(34, Math.max(4, slotW * 0.62));

    const points = series.map((pt, i) => {
      const cx = padLeft + slotW * i + slotW / 2;
      const barH = (pt.newAccounts / maxVal) * plotHeight;
      const barY = padTop + plotHeight - barH;
      const lineY = padTop + plotHeight - (pt.dau / maxVal) * plotHeight;
      return { ...pt, cx, barH, barY, barW, barX: cx - barW / 2, lineY, idx: i };
    });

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
      lineD,
      areaD,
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

  const selectedCohort: GrowthCohortRow | null = useMemo(
    () => cohorts.find((c) => c.cohortDate === selectedCohortDate) || null,
    [cohorts, selectedCohortDate]
  );

  const selectedDayPoint: GrowthDailyPoint | null = useMemo(
    () => series.find((d) => d.date === selectedCalendarDate) || null,
    [series, selectedCalendarDate]
  );

  const filteredRecentEvents = useMemo(() => {
    const events = data?.recentEvents || [];
    if (activityFilter === 'all') return events;
    return events.filter((ev) => formatHumanEvent(ev.eventType, ev.metadata).category === activityFilter);
  }, [data?.recentEvents, activityFilter]);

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
        {/* Top Meta & Controls Bar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-3 border-b border-gray-200/70">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-base font-black text-gray-900 tracking-tight">Plan Poster</span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#B9EE3C] text-gray-950 text-[10px] font-black tracking-wider uppercase border border-[#A2DC20]">
              {preset === 'launch6d' ? 'Launch Week' : 'Live Growth & Retention'}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200/80">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Up to Today ({win?.todayDate || todayIso})
            </span>
            {!isStandalonePage && (
              <Link
                href="/admin/growth"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white hover:bg-gray-50 text-gray-700 text-[11px] font-semibold border border-gray-200 transition-colors"
                title="Open dedicated full-screen Growth & Retention page"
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
                    onClick={() => {
                      if (p.id === 'custom') {
                        setShowCalendarBar(true);
                        if (!draftStart && win?.startDate) setDraftStart(win.startDate);
                        if (!draftEnd && win?.endDate) setDraftEnd(win.endDate);
                        onPresetChange('custom');
                      } else {
                        setShowCalendarBar(false);
                        setSelectedCalendarDate(null);
                        onPresetChange(p.id);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer inline-flex items-center gap-1 ${
                      active
                        ? 'bg-white text-gray-900 shadow-xs border border-gray-200/80'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {p.id === 'custom' && <Calendar className="w-3 h-3" />}
                    <span>{p.label}</span>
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
              <span>{isLoading ? 'Syncing...' : 'Sync'}</span>
            </button>
          </div>
        </div>

        {/* Interactive Calendar Range Picker (Always visible when Calendar selected or toggled) */}
        {(preset === 'custom' || showCalendarBar) && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-2xl p-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <Calendar className="w-4 h-4 text-emerald-700 ml-1" />
              <span className="text-xs font-bold text-gray-800">Select Dates:</span>
              <input
                type="date"
                value={effectiveDraftStart}
                min={win?.earliestSignupDate || '2026-10-01'}
                max={todayIso}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftStart(val);
                  if (val && effectiveDraftEnd) {
                    onCustomRangeApply(val, effectiveDraftEnd);
                  }
                }}
                className="text-xs font-semibold text-gray-900 bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-hidden focus:border-gray-900 cursor-pointer"
              />
              <span className="text-xs text-gray-400 font-semibold">to</span>
              <input
                type="date"
                value={effectiveDraftEnd}
                min={win?.earliestSignupDate || '2026-10-01'}
                max={todayIso}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftEnd(val);
                  if (effectiveDraftStart && val) {
                    onCustomRangeApply(effectiveDraftStart, val);
                  }
                }}
                className="text-xs font-semibold text-gray-900 bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-hidden focus:border-gray-900 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  if (effectiveDraftStart && effectiveDraftEnd) {
                    onCustomRangeApply(effectiveDraftStart, effectiveDraftEnd);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Apply Dates
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const decStart = `${todayIso.slice(0, 7)}-01`;
                  setDraftStart(decStart);
                  setDraftEnd(todayIso);
                  onCustomRangeApply(decStart, todayIso);
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer"
              >
                This Month ({todayIso.slice(0, 7)})
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftStart(todayIso);
                  setDraftEnd(todayIso);
                  onCustomRangeApply(todayIso, todayIso);
                }}
                className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11px] font-bold cursor-pointer"
              >
                Today Only
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = win?.earliestSignupDate || '2026-10-30';
                  setDraftStart(s);
                  setDraftEnd(todayIso);
                  onPresetChange('all');
                  setShowCalendarBar(false);
                }}
                className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-[11px] font-bold cursor-pointer"
              >
                Reset to All Time
              </button>
            </div>
          </div>
        )}

        {/* Headline Row */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl sm:text-[28px] font-black text-gray-950 tracking-tight leading-tight">
                {formatWindowHeadline(preset, win?.daysCount)}
              </h1>
              <button
                type="button"
                onClick={() => setShowCalendarBar((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[11px] font-bold text-gray-700 cursor-pointer shadow-2xs"
              >
                <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                <span>{showCalendarBar ? 'Hide Calendar Picker' : 'Pick Custom Dates'}</span>
              </button>
            </div>
            {win && (
              <p className="text-xs font-semibold text-gray-500">
                Showing live Supabase data from <strong className="text-gray-800">{win.startLabel}</strong> through{' '}
                <strong className="text-gray-800">{win.endLabel}</strong> (First user joined {win.earliestSignupDate})
              </p>
            )}
          </div>
          <div className="text-xs font-semibold text-gray-500">
            100% live database · Free Launch Mode (No paid gateway required)
          </div>
        </div>

        {/* Top 8 KPI Cards (2 Rows x 4 Columns) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Card 1 */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[#C8F552] via-[#B4EB38] to-[#9EE11F] border border-[#8FD414] shadow-xs flex flex-col justify-between min-h-[126px]">
            <div className="flex items-start justify-between gap-2">
              <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
                {(kpis?.accountsCreated ?? 0).toLocaleString()}
              </span>
              {preset !== 'all' && kpis && (
                <span className="text-[10px] font-extrabold text-gray-900/80 bg-white/45 px-2 py-0.5 rounded-full tabular-nums">
                  {kpis.accountsAllTime} all time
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

          {/* Card 2 */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
              {(kpis?.peakDau ?? 0).toLocaleString()}
            </span>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">peak daily active users</div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {kpis?.peakDauDate
                  ? `${(kpis.peakDayDevices || kpis.peakDau).toLocaleString()} sessions/devices (${kpis.peakDauDate})`
                  : 'No active days in selected window'}
              </div>
            </div>
          </div>

          {/* Card 3: Latest Active Users Returning % */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
              {kpis?.latestReturningPct ?? 0}%
            </span>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">
                of {kpis?.latestDayLabel || 'latest day'} actives returned
              </div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {(kpis?.latestReturningCount ?? 0).toLocaleString()} returning of{' '}
                {(kpis?.latestTotalActives ?? 0).toLocaleString()} active users
              </div>
            </div>
          </div>

          {/* Card 4: Active This Week vs Total */}
          <div className="rounded-2xl p-4 sm:p-5 bg-white border border-gray-200/85 shadow-2xs flex flex-col justify-between min-h-[126px]">
            <span className="text-3xl sm:text-[34px] font-black text-gray-950 tracking-tight tabular-nums leading-none">
              {userProfiles.filter((u) => u.activeDays7d > 0).length} / {kpis?.accountsAllTime ?? 0}
            </span>
            <div className="mt-3">
              <div className="text-xs font-extrabold text-gray-900">users active in last 7 days</div>
              <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                {userProfiles.filter((u) => u.lastActiveDate === todayIso).length} active today ({win?.todayDate || todayIso})
              </div>
            </div>
          </div>

          {/* Card 5 */}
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
                  ? `per day · peak avg ${kpis.avgPeakMinutes.toFixed(1)} min (${kpis.peakDurationDate || kpis.latestDayLabel})`
                  : 'live timer recording active sessions'}
              </div>
            </div>
          </div>

          {/* Card 6 */}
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

          {/* Card 7 */}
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

          {/* Card 8 */}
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

        {/* Middle Row: Daily Activity Graph + Interactive Day-by-Day Calendar Activity Map */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Panel: Signups & Daily Active Users Combo Chart */}
          <div className="lg:col-span-6 bg-white border border-gray-200/85 rounded-3xl p-6 shadow-[0_8px_30px_rgba(15,23,42,0.04)] flex flex-col justify-between relative">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400 block">
                  Daily Activity up to Today
                </span>
                <h2 className="text-sm font-bold text-gray-900 tracking-tight mt-0.5">
                  Signups and daily active users
                </h2>
              </div>
              <div className="flex items-center gap-4 text-[11px] font-semibold text-gray-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-200 border border-emerald-400" />
                  New signups
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                  Active users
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
                onClick={() => {
                  if (hoveredPoint) {
                    setSelectedCalendarDate(hoveredPoint.date);
                  }
                }}
                onTouchMove={(e) => {
                  if (e.touches[0]) handleGrowthPointerMove(e.touches[0].clientX);
                }}
                className="relative w-full h-[230px] select-none cursor-pointer"
                title="Hover to inspect any day · Click to open user breakdown for that day"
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

                  <line
                    x1={chartLayout.padLeft}
                    x2={chartLayout.svgWidth - chartLayout.padRight}
                    y1={chartLayout.padTop}
                    y2={chartLayout.padTop}
                    stroke="#E5E7EB"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <line
                    x1={chartLayout.padLeft}
                    x2={chartLayout.svgWidth - chartLayout.padRight}
                    y1={chartLayout.baselineY}
                    y2={chartLayout.baselineY}
                    stroke="#F3F4F6"
                    strokeWidth="1"
                  />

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

                {activeChartPoint && (() => {
                  const xPct = (activeChartPoint.cx / chartLayout.svgWidth) * 100;
                  const yPct = (activeChartPoint.lineY / chartLayout.svgHeight) * 100;
                  const isHovering = hoveredIdx !== null;
                  const flipBelow = isHovering && yPct < 52;
                  const pillLeft = Math.max(16, Math.min(84, xPct));

                  return (
                    <div className="absolute inset-0 pointer-events-none">
                      <div
                        className="absolute border-l border-dashed border-gray-300/90"
                        style={
                          flipBelow
                            ? { left: `${xPct}%`, top: `${yPct}%`, height: '14px' }
                            : { left: `${xPct}%`, bottom: `calc(${100 - yPct}% + 6px)`, height: '14px' }
                        }
                      />
                      <div
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-[#10B981] ring-4 ring-[#10B981]/25 shadow-[0_0_14px_rgba(16,185,129,0.65)]"
                        style={{ left: `${xPct}%`, top: `${yPct}%` }}
                      />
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
                              {hoveredPoint.label} (Click to inspect)
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-gray-400">New signups:</span>
                              <span className="font-semibold text-gray-900 tabular-nums">{hoveredPoint.newAccounts}</span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-gray-400">Active users:</span>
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
                            {activeChartPoint.label} · {activeChartPoint.dau} active
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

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

          {/* Right Panel: Interactive Daily Calendar Activity Grid (Every Day up to Today) */}
          <div className="lg:col-span-6 bg-white border border-gray-200/85 rounded-3xl p-5 sm:p-6 shadow-[0_8px_30px_rgba(15,23,42,0.04)] flex flex-col justify-between space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400 block">
                  Interactive Calendar Activity
                </span>
                <h2 className="text-sm font-bold text-gray-900 tracking-tight mt-0.5">
                  Click any date to see who logged in &amp; used PlanPoster
                </h2>
              </div>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                Up to {win?.endLabel || 'Today'}
              </span>
            </div>

            {series.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-gray-400">No dates in range.</div>
            ) : (
              <div className="grid grid-cols-5 sm:grid-cols-7 gap-1.5 max-h-[210px] overflow-y-auto pr-1">
                {series.map((day) => {
                  const isToday = day.date === todayIso;
                  const isSelected = selectedCalendarDate === day.date;
                  const hasActivity = day.dau > 0 || day.newAccounts > 0 || day.postsCreated > 0;
                  const bgTone =
                    day.dau >= 3
                      ? 'bg-[#A6EB2E] border-[#82C91E] text-gray-950'
                      : day.dau >= 1
                      ? 'bg-[#DFF7A8] border-[#BCE86D] text-gray-900'
                      : hasActivity
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-gray-50 border-gray-200/80 text-gray-400';

                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() =>
                        setSelectedCalendarDate((prev) => (prev === day.date ? null : day.date))
                      }
                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${bgTone} ${
                        isSelected ? 'ring-2 ring-gray-950 scale-[1.02]' : 'hover:border-gray-400'
                      }`}
                      title={`${day.label}: ${day.dau} active, ${day.newAccounts} new signups, ${day.postsCreated} posts`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold truncate">{day.label}</span>
                        {isToday && (
                          <span className="w-1.5 h-1.5 rounded-full bg-gray-950 shrink-0" title="Today" />
                        )}
                      </div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="text-xs font-black tabular-nums">{day.dau}</span>
                        <span className="text-[9px] font-semibold opacity-75">
                          {day.newAccounts > 0 ? `+${day.newAccounts}` : day.postsCreated > 0 ? `${day.postsCreated}p` : 'act'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Selected Calendar Date Drill-down Card */}
            {selectedDayPoint ? (
              <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200/90 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-black text-gray-900">
                    {selectedDayPoint.label} ({selectedDayPoint.date}) · {selectedDayPoint.dau} active user(s)
                    {selectedDayPoint.newAccounts > 0 && ` · +${selectedDayPoint.newAccounts} new signup(s)`}
                    {selectedDayPoint.postsCreated > 0 && ` · ${selectedDayPoint.postsCreated} post(s)`}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftStart(selectedDayPoint.date);
                        setDraftEnd(selectedDayPoint.date);
                        onCustomRangeApply(selectedDayPoint.date, selectedDayPoint.date);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-gray-900 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Filter This Day
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCalendarDate(null)}
                      className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {selectedDayPoint.activeUsers && selectedDayPoint.activeUsers.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedDayPoint.activeUsers.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => onOpenUserProfile?.(u.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-gray-200 hover:border-gray-900 text-[11px] font-semibold text-gray-800 cursor-pointer transition-colors"
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${u.isNew ? 'bg-blue-500' : 'bg-emerald-500'}`} />
                        <span>{u.fullName || u.email}</span>
                        <span className="text-[10px] text-gray-400 font-mono">({u.email})</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-gray-500">No user login or workspace activity on this date.</div>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-gray-500 bg-gray-50/70 rounded-xl px-3 py-2 border border-gray-100">
                Tip: Click any highlighted date tile above (including <strong>Dec 2 – Dec 9</strong>) to inspect the exact users active on that date.
              </div>
            )}
          </div>
        </div>

        {/* Interactive Multi-Horizon Retention Table by Signup Day */}
        <div className="bg-white border border-gray-200/85 rounded-2xl p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-gray-950 tracking-tight">
                Retention by signup day (Early Days + December Ongoing Activity)
              </h2>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Click any signup date row below to inspect which users joined that day and how recently they returned up to Today ({win?.todayDate || todayIso}).
              </p>
            </div>
            <span className="text-[11px] font-semibold text-gray-500">
              {cohorts.length} signup {cohorts.length === 1 ? 'cohort' : 'cohorts'} in window
            </span>
          </div>

          {cohorts.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center text-center gap-3 px-4 bg-gray-50/60 rounded-2xl border border-dashed border-gray-200">
              <p className="text-xs text-gray-600 max-w-md">
                No new user registrations occurred between <strong>{win?.startLabel}</strong> and <strong>{win?.endLabel}</strong>. All existing users registered starting {win?.earliestSignupDate} and continue returning across December.
              </p>
              {preset !== 'all' && (
                <button
                  type="button"
                  onClick={() => onPresetChange('all')}
                  className="px-3.5 py-1.5 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Show All Cohorts (Oct 30 – Today)</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 text-[11px] font-bold text-gray-400">
                    <th className="py-2 pr-3 font-semibold">Signed up</th>
                    <th className="py-2 px-2.5 font-semibold text-right">Users</th>
                    <th className="py-2 px-2 font-semibold text-center">Day 1</th>
                    <th className="py-2 px-2 font-semibold text-center">Day 2</th>
                    <th className="py-2 px-2 font-semibold text-center">Day 3</th>
                    <th className="py-2 px-2 font-semibold text-center">Days 4–7</th>
                    <th className="py-2 px-2 font-semibold text-center">Days 8–14</th>
                    <th className="py-2 px-2 font-semibold text-center">Day 15+ (Ongoing)</th>
                    <th className="py-2 px-2 font-semibold text-center">Active Last 7d</th>
                    <th className="py-2 pl-2 font-semibold text-right">Latest Seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {cohorts.map((row) => {
                    const isSelected = selectedCohortDate === row.cohortDate;
                    return (
                      <tr
                        key={row.cohortDate}
                        onClick={() =>
                          setSelectedCohortDate((prev) => (prev === row.cohortDate ? null : row.cohortDate))
                        }
                        className={`transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#EDF9CA]/55' : 'hover:bg-gray-50/80'
                        }`}
                      >
                        <td className="py-2.5 pr-3 font-bold text-gray-900 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span>{row.label}</span>
                            <ChevronRight
                              className={`w-3.5 h-3.5 text-gray-400 transition-transform ${
                                isSelected ? 'rotate-90 text-gray-900' : ''
                              }`}
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-black text-gray-900 tabular-nums">
                          {row.accounts.toLocaleString()}
                        </td>
                        {[
                          { pct: row.day1Pct, cnt: row.day1Count, tag: 'Day 1' },
                          { pct: row.day2Pct, cnt: row.day2Count, tag: 'Day 2' },
                          { pct: row.day3Pct, cnt: row.day3Count, tag: 'Day 3' },
                          { pct: row.week1Pct ?? null, cnt: row.week1Count ?? null, tag: 'Days 4–7' },
                          { pct: row.week2Pct ?? null, cnt: row.week2Count ?? null, tag: 'Days 8–14' },
                          { pct: row.monthPlusPct ?? null, cnt: row.monthPlusCount ?? null, tag: 'Day 15+' },
                          { pct: row.recent7dPct ?? null, cnt: row.recent7dCount ?? null, tag: 'Last 7d' },
                        ].map((cell) => (
                          <td key={cell.tag} className="py-2 px-1.5 text-center">
                            {cell.pct === null || cell.pct === undefined ? (
                              <span className="text-gray-300 font-semibold">—</span>
                            ) : (
                              <span
                                title={`${cell.cnt ?? 0} of ${row.accounts} users active during ${cell.tag}`}
                                className={`inline-block min-w-[50px] px-2 py-1 rounded-md text-[11px] tabular-nums ${getRetentionBadgeClass(
                                  cell.pct
                                )}`}
                              >
                                {cell.pct.toFixed(0)}%
                              </span>
                            )}
                          </td>
                        ))}
                        <td className="py-2.5 pl-2 text-right font-semibold text-gray-700 whitespace-nowrap">
                          {row.lastActiveLabel || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Selected Signup Cohort User Drill-down */}
          {selectedCohort && (
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/90 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black text-gray-900">
                    Users who joined on {selectedCohort.label} ({selectedCohort.accounts} accounts)
                  </h3>
                  <p className="text-[11px] text-gray-500">
                    Shows their Gmail/Email login, total active days, recent 7-day usage, and active minutes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCohortDate(null)}
                  className="p-1 text-gray-400 hover:text-gray-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(selectedCohort.users || []).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onOpenUserProfile?.(u.id)}
                    className="p-3 rounded-xl bg-white border border-gray-200 hover:border-gray-900 text-left space-y-1.5 transition-all cursor-pointer shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-gray-900 truncate">{u.fullName}</span>
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 shrink-0">
                        {u.authProvider === 'google' ? 'Google Gmail' : 'Email'}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-500 truncate">{u.email}</div>
                    <div className="pt-1 border-t border-gray-100 flex items-center justify-between text-[10px] text-gray-600">
                      <span>{u.totalActiveDays} active days ({u.activeDays7d}/7d)</span>
                      <span className="font-bold text-emerald-700">Last: {u.lastActiveDate || '—'}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Summary Footer Strip */}
        <div className="pt-3 border-t border-gray-200/80 flex flex-col md:flex-row md:items-center justify-between gap-2 text-[11px] font-medium text-gray-500">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold text-gray-700">Summary:</span>
            <span>{(footer?.verifiedAccounts ?? 0).toLocaleString()} verified accounts</span>
            <span>·</span>
            <span>{(footer?.connectedChannels ?? 0).toLocaleString()} connected channels</span>
            <span>·</span>
            <span>{footer?.mobileSharePct ?? 0}% mobile users</span>
            <span>·</span>
            <span>{(footer?.activeWorkspaces ?? 0).toLocaleString()} workspaces</span>
          </div>
          <div className="text-gray-400 font-semibold shrink-0 tabular-nums">
            {win ? `Counted up to ${win.endLabel} · ${win.cutoffTime} (${win.timezone})` : 'Live sync'}
          </div>
        </div>
      </div>

      {/* Per-User Daily Engagement & Retention Ledger (Who logs in daily, when they joined, what they use) */}
      {userProfiles.length > 0 && (
        <div className="bg-white border border-gray-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-gray-900">
                User Daily Engagement &amp; Feature Usage
              </h3>
              <p className="text-[11px] text-gray-500 mt-0.5">
                See exactly when each user joined PlanPoster, how many days they logged in, connected channels &amp; dates, and features they use.
              </p>
            </div>
            <span className="text-[11px] font-bold text-gray-500">{userProfiles.length} real users</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-100 text-[10px] font-bold uppercase tracking-wider text-gray-400 bg-gray-50/70">
                  <th className="py-2.5 px-3">User &amp; Login Method</th>
                  <th className="py-2.5 px-3">Joined PlanPoster</th>
                  <th className="py-2.5 px-3">Last Login / Active</th>
                  <th className="py-2.5 px-3">Active Days (7d / All)</th>
                  <th className="py-2.5 px-3">Time Spent</th>
                  <th className="py-2.5 px-3">Channels Connected</th>
                  <th className="py-2.5 px-3">Features Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {userProfiles.map((u) => {
                  const isTodayActive = u.lastActiveDate === todayIso;
                  return (
                    <tr
                      key={u.id}
                      onClick={() => onOpenUserProfile?.(u.id)}
                      className={`hover:bg-gray-50/80 transition-colors ${onOpenUserProfile ? 'cursor-pointer' : ''}`}
                    >
                      <td className="py-3 px-3">
                        <div className="font-bold text-gray-900">{u.fullName}</div>
                        <div className="text-[11px] text-gray-500 flex items-center gap-1.5 mt-0.5">
                          <span className="truncate max-w-[180px]">{u.email}</span>
                          <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 text-[9px] font-bold uppercase">
                            {u.authProvider === 'google' ? 'Google' : 'Email'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[11px] text-gray-600 whitespace-nowrap">
                        {formatDateTimeShort(u.joinedAt)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {isTodayActive && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold">
                              <Flame className="w-2.5 h-2.5" /> Today
                            </span>
                          )}
                          <span className="text-[11px] font-semibold text-gray-800">
                            {formatDateTimeShort(u.lastActiveAt)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-black text-gray-900 tabular-nums">
                          {u.activeDays7d} / 7d · <span className="text-emerald-700">{u.totalActiveDays} total</span>
                        </div>
                        <div className="text-[10px] text-gray-400">{u.activeDays30d} days in last 30d</div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-gray-800 tabular-nums">
                        {Number(u.totalActiveMinutes || 0).toFixed(1)} min
                      </td>
                      <td className="py-3 px-3">
                        {u.channels && u.channels.length > 0 ? (
                          <div className="space-y-0.5">
                            {u.channels.map((c, idx) => (
                              <div key={idx} className="text-[11px]">
                                <span className="capitalize font-bold text-gray-800">{c.platform}</span>{' '}
                                <span className="text-gray-400">@{c.username}</span>
                                <span className="block text-[10px] text-gray-400">
                                  Connected {new Date(c.connectedAt).toLocaleDateString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-400">None yet</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        {u.topFeatures && u.topFeatures.length > 0 ? (
                          <div className="flex flex-wrap gap-1 max-w-[220px]">
                            {u.topFeatures.slice(0, 4).map((f, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-[10px] font-semibold"
                              >
                                {TAB_LABELS[f.tab] || f.tab.replace(/_/g, ' ')} ({f.count})
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-400">Workspace</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Live User Activity Feed & Channel Distribution Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Live Events Log */}
        <div className="lg:col-span-8 bg-white border border-gray-200/90 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#4C820C]" />
              <h3 className="text-sm font-black text-gray-900">Live User Activity Feed</h3>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {[
                { id: 'all', label: 'All' },
                { id: 'auth', label: 'Sign-ins' },
                { id: 'features', label: 'Features Used' },
                { id: 'posts', label: 'Posts & Channels' },
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setActivityFilter(chip.id as typeof activityFilter)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    activityFilter === chip.id
                      ? 'bg-gray-900 text-white'
                      : 'bg-gray-100 text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {filteredRecentEvents.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-500 bg-gray-50/70 rounded-xl border border-dashed border-gray-200">
              No matching user actions recorded in this selected date range ({win?.startLabel} – {win?.endLabel}).
            </div>
          ) : (
            <div className="divide-y divide-gray-100 max-h-72 overflow-y-auto">
              {filteredRecentEvents.map((ev) => {
                const formatted = formatHumanEvent(ev.eventType, ev.metadata);
                return (
                  <div
                    key={ev.id}
                    onClick={() => (ev.userId || ev.actorEmail) && onOpenUserProfile?.(ev.userId || ev.actorEmail)}
                    className={`py-2.5 px-1.5 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-gray-50 transition-colors ${
                      onOpenUserProfile ? 'cursor-pointer' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${formatted.badgeClass}`}
                      >
                        {formatted.label}
                      </span>
                      <span className="font-bold text-gray-900 truncate">{ev.actorName || ev.actorEmail}</span>
                      <span className="text-[11px] text-gray-400 truncate hidden sm:inline">
                        ({ev.actorEmail})
                      </span>
                      {formatted.detail && (
                        <span className="text-[11px] text-gray-500 truncate hidden md:inline">
                          · {formatted.detail}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-gray-400 tabular-nums shrink-0">
                      {formatDateTimeShort(ev.createdAt)}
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
              <span>Verified Live Supabase Data</span>
            </div>
            <p className="leading-relaxed flex items-start gap-1">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Every metric above comes directly from Supabase Auth logins, session timers, page views, connected channels, and posts up to Today ({win?.todayDate || todayIso}).
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
