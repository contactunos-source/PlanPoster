'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  addMonths,
  endOfDay,
  endOfMonth,
  format,
  getDay,
  getDaysInMonth,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from 'date-fns';
import { Calendar as CalendarIcon, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useClickOutside } from '@/hooks/useClickOutside';
import {
  DateRangePreset,
  formatRangeDisplay,
  toYmdString,
} from '@/lib/analyticsDateRange';

interface AnalyticsDateRangePickerProps {
  preset: DateRangePreset;
  startDate: Date;
  endDate: Date;
  dayCount: number;
  onSelectPreset: (preset: Exclude<DateRangePreset, 'custom'>) => void;
  onApplyCustomRange: (startYmd: string, endYmd: string) => void;
}

interface QuickRangeOption {
  id: string;
  label: string;
  hint: string;
  resolve: (today: Date) => { start: Date; end: Date; presetMatch?: Exclude<DateRangePreset, 'custom'> };
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const QUICK_RANGES: QuickRangeOption[] = [
  {
    id: 'today',
    label: 'Today',
    hint: 'Current day',
    resolve: (today) => ({ start: today, end: today }),
  },
  {
    id: '7d',
    label: 'Last 7 Days',
    hint: 'Rolling 7d',
    resolve: (today) => ({ start: startOfDay(subDays(today, 6)), end: today, presetMatch: '7d' }),
  },
  {
    id: '30d',
    label: 'Last 30 Days',
    hint: 'Rolling 30d',
    resolve: (today) => ({ start: startOfDay(subDays(today, 29)), end: today, presetMatch: '30d' }),
  },
  {
    id: 'mtd',
    label: 'Month to Date',
    hint: '1st to today',
    resolve: (today) => ({ start: startOfMonth(today), end: today, presetMatch: 'mtd' }),
  },
  {
    id: 'last_month',
    label: 'Last Month',
    hint: 'Full prior month',
    resolve: (today) => {
      const prev = subMonths(today, 1);
      return { start: startOfMonth(prev), end: startOfDay(endOfMonth(prev)) };
    },
  },
  {
    id: '90d',
    label: 'Last 90 Days',
    hint: 'Quarter window',
    resolve: (today) => ({ start: startOfDay(subDays(today, 89)), end: today }),
  },
];

const TOP_TABS: Array<{ id: DateRangePreset; label: string }> = [
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: 'mtd', label: 'Month to Date' },
  { id: 'custom', label: 'Custom Range' },
];

function computeInitialLeftMonth(endDate: Date, today: Date): Date {
  const anchorMonth = startOfMonth(endDate);
  const currentMonth = startOfMonth(today);
  // Show previous month on left and endDate's month on right by default (e.g. Nov | Dec)
  const desiredLeft = subMonths(anchorMonth, 1);
  return isAfter(desiredLeft, subMonths(currentMonth, 1))
    ? subMonths(currentMonth, 1)
    : desiredLeft;
}

export const AnalyticsDateRangePicker: React.FC<AnalyticsDateRangePickerProps> = ({
  preset,
  startDate,
  endDate,
  dayCount,
  onSelectPreset,
  onApplyCustomRange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const popoverContainerRef = useRef<HTMLDivElement>(null);

  const today = useMemo(() => startOfDay(new Date()), []);
  const todayEnd = useMemo(() => endOfDay(new Date()), []);

  const [draftStart, setDraftStart] = useState<Date>(() => startOfDay(startDate));
  const [draftEnd, setDraftEnd] = useState<Date | null>(() => startOfDay(endDate));
  const [awaitingEnd, setAwaitingEnd] = useState(false);
  const [hoverDate, setHoverDate] = useState<Date | null>(null);
  const [leftMonth, setLeftMonth] = useState<Date>(() => computeInitialLeftMonth(endDate, today));
  const [selectedQuickId, setSelectedQuickId] = useState<string | null>(null);

  useClickOutside(popoverContainerRef, () => setIsOpen(false), { enabled: isOpen });

  const openCalendar = () => {
    const cleanStart = startOfDay(startDate);
    const cleanEnd = startOfDay(endDate);
    setDraftStart(cleanStart);
    setDraftEnd(cleanEnd);
    setAwaitingEnd(false);
    setHoverDate(null);
    setLeftMonth(computeInitialLeftMonth(cleanEnd, today));
    setSelectedQuickId(preset !== 'custom' ? preset : null);
    setIsOpen(true);
  };

  const rightMonth = useMemo(() => addMonths(leftMonth, 1), [leftMonth]);
  const currentMonthStart = useMemo(() => startOfMonth(today), [today]);
  const canGoNext = isBefore(rightMonth, currentMonthStart);

  // Ordered preview bounds for rendering continuous range highlights cleanly
  const previewRange = useMemo(() => {
    if (awaitingEnd) {
      const target = hoverDate || draftStart;
      return isBefore(target, draftStart)
        ? { start: target, end: draftStart, isPreview: true }
        : { start: draftStart, end: target, isPreview: true };
    }
    const effectiveEnd = draftEnd || draftStart;
    return isBefore(effectiveEnd, draftStart)
      ? { start: effectiveEnd, end: draftStart, isPreview: false }
      : { start: draftStart, end: effectiveEnd, isPreview: false };
  }, [awaitingEnd, hoverDate, draftStart, draftEnd]);

  const draftDayCount = useMemo(() => {
    const diff = Math.round(
      (startOfDay(previewRange.end).getTime() - startOfDay(previewRange.start).getTime()) / 86400000
    );
    return Math.max(1, diff + 1);
  }, [previewRange]);

  const handleDayClick = (day: Date) => {
    if (isAfter(day, todayEnd)) return;
    setSelectedQuickId(null);

    if (!awaitingEnd) {
      setDraftStart(day);
      setDraftEnd(null);
      setAwaitingEnd(true);
      setHoverDate(day);
    } else {
      const [orderedStart, orderedEnd] = isBefore(day, draftStart)
        ? [day, draftStart]
        : [draftStart, day];
      setDraftStart(orderedStart);
      setDraftEnd(orderedEnd);
      setAwaitingEnd(false);
      setHoverDate(null);
    }
  };

  const handleQuickSelect = (opt: QuickRangeOption) => {
    const resolved = opt.resolve(today);
    setDraftStart(resolved.start);
    setDraftEnd(resolved.end);
    setAwaitingEnd(false);
    setHoverDate(null);
    setSelectedQuickId(opt.id);
    setLeftMonth(computeInitialLeftMonth(resolved.end, today));
  };

  const handleApply = () => {
    const finalStart = previewRange.start;
    const finalEnd = previewRange.end;

    if (selectedQuickId === '7d' || selectedQuickId === '30d' || selectedQuickId === 'mtd') {
      onSelectPreset(selectedQuickId);
    } else {
      onApplyCustomRange(toYmdString(finalStart), toYmdString(finalEnd));
    }
    setIsOpen(false);
  };

  const renderMonthGrid = (monthDate: Date, visibilityClass: string = '') => {
    const year = monthDate.getFullYear();
    const monthIdx = monthDate.getMonth();
    const daysCount = getDaysInMonth(monthDate);
    const firstWeekday = getDay(startOfMonth(monthDate));
    const trailingSlots = (7 - ((firstWeekday + daysCount) % 7)) % 7;

    return (
      <div className={`min-w-[248px] flex-1 ${visibilityClass}`}>
        <div className="text-center mb-3">
          <span className="text-xs font-bold text-gray-900 tracking-tight">
            {format(monthDate, 'MMMM yyyy')}
          </span>
        </div>

        {/* Weekday Header */}
        <div className="grid grid-cols-7 mb-1.5 text-center">
          {WEEKDAYS.map((wd) => (
            <span
              key={wd}
              className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 py-1"
            >
              {wd}
            </span>
          ))}
        </div>

        {/* Days Matrix */}
        <div
          className="grid grid-cols-7 gap-y-1 text-center"
          onMouseLeave={() => awaitingEnd && setHoverDate(null)}
        >
          {Array.from({ length: firstWeekday }).map((_, i) => (
            <div key={`lead-${i}`} className="h-8" />
          ))}

          {Array.from({ length: daysCount }).map((_, idx) => {
            const dayNum = idx + 1;
            const cellDate = new Date(year, monthIdx, dayNum, 0, 0, 0, 0);
            const isDisabled = isAfter(cellDate, today);
            const isTodayCell = isSameDay(cellDate, today);
            const isRangeStart = isSameDay(cellDate, previewRange.start);
            const isRangeEnd = isSameDay(cellDate, previewRange.end);
            const isSingleDayRange = isRangeStart && isRangeEnd;
            const isInRange =
              !isSingleDayRange &&
              isAfter(cellDate, previewRange.start) &&
              isBefore(cellDate, previewRange.end);

            const weekdayCol = (firstWeekday + idx) % 7;
            const isRowStart = weekdayCol === 0;
            const isRowEnd = weekdayCol === 6;

            // Band wrapper classes so selection spans cleanly across grid rows
            let bandClass = '';
            if (!isSingleDayRange && (isInRange || isRangeStart || isRangeEnd)) {
              const fill = awaitingEnd ? 'bg-[#CAE6D1]/35' : 'bg-[#CAE6D1]/55';
              if (isRangeStart) {
                bandClass = `${fill} rounded-l-full`;
              } else if (isRangeEnd) {
                bandClass = `${fill} rounded-r-full`;
              } else {
                bandClass = `${fill} ${isRowStart ? 'rounded-l-full' : ''} ${isRowEnd ? 'rounded-r-full' : ''}`;
              }
            }

            return (
              <div key={dayNum} className={`h-8 flex items-center justify-center ${bandClass}`}>
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handleDayClick(cellDate)}
                  onMouseEnter={() => {
                    if (awaitingEnd && !isDisabled) {
                      setHoverDate(cellDate);
                    }
                  }}
                  aria-label={format(cellDate, 'MMMM d, yyyy')}
                  className={`relative w-8 h-8 rounded-full text-xs flex items-center justify-center transition-all select-none ${
                    isRangeStart || isRangeEnd
                      ? 'bg-[#182B1E] text-white font-bold shadow-xs cursor-pointer z-10'
                      : isInRange
                      ? 'text-[#182B1E] font-semibold hover:bg-[#CAE6D1]/80 cursor-pointer'
                      : isDisabled
                      ? 'text-gray-300 cursor-not-allowed'
                      : isTodayCell
                      ? 'bg-[#CAE6D1]/45 text-[#182B1E] font-bold ring-1 ring-[#6FA581] hover:bg-[#CAE6D1] cursor-pointer'
                      : 'text-gray-700 font-medium hover:bg-gray-100 cursor-pointer'
                  }`}
                >
                  {dayNum}
                  {isTodayCell && !(isRangeStart || isRangeEnd) && (
                    <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[#386646]" />
                  )}
                </button>
              </div>
            );
          })}

          {Array.from({ length: trailingSlots }).map((_, i) => (
            <div key={`trail-${i}`} className="h-8" />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div ref={popoverContainerRef} className="relative">
      {/* Main Toolbar Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-gray-200/90 rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 shadow-2xs">
        {/* Preset & Custom Range Tabs */}
        <div
          className="flex flex-wrap items-center gap-1 bg-gray-100/80 border border-gray-200/60 p-1 rounded-xl w-full lg:w-auto"
          role="tablist"
          aria-label="Analytics time range"
        >
          {TOP_TABS.map((item) => {
            const isActive = preset === item.id;
            const isCustomBtn = item.id === 'custom';
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  if (item.id === 'custom') {
                    if (isOpen) {
                      setIsOpen(false);
                    } else {
                      openCalendar();
                    }
                  } else {
                    onSelectPreset(item.id);
                    setIsOpen(false);
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-white text-gray-950 font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.08)] ring-1 ring-black/[0.05]'
                    : 'text-gray-600 font-medium hover:text-gray-950 hover:bg-white/50'
                }`}
              >
                {isCustomBtn && (
                  <CalendarIcon
                    className={`w-3.5 h-3.5 ${
                      isActive ? 'text-[#386646]' : 'text-gray-400'
                    }`}
                  />
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Unified Interactive Date Range Trigger Pill */}
        <button
          type="button"
          onClick={() => (isOpen ? setIsOpen(false) : openCalendar())}
          aria-expanded={isOpen}
          className={`group flex items-center justify-between sm:justify-start gap-2.5 px-3 py-1.5 rounded-xl border text-xs transition-all cursor-pointer w-full lg:w-auto min-w-0 ${
            isOpen
              ? 'bg-white border-[#6FA581] ring-2 ring-[#CAE6D1]/60 shadow-xs text-gray-950'
              : 'bg-gray-50/90 hover:bg-white border-gray-200/90 hover:border-gray-300 text-gray-800'
          }`}
        >
          <span className="w-6 h-6 rounded-lg bg-[#CAE6D1]/65 text-[#1F3A28] flex items-center justify-center shrink-0">
            <CalendarRange className="w-3.5 h-3.5" />
          </span>
          <span className="font-semibold text-gray-900 truncate">
            {formatRangeDisplay(startDate, endDate)}
          </span>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#CAE6D1]/60 text-[#182B1E] border border-[#9CC7A8]/50 shrink-0">
            {dayCount} {dayCount === 1 ? 'day' : 'days'}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-gray-400 shrink-0 transition-transform duration-150 ${
              isOpen ? 'rotate-180 text-[#386646]' : 'group-hover:text-gray-600'
            }`}
          />
        </button>
      </div>

      {/* Interactive Dual-Month Range Calendar Popover */}
      {isOpen && (
        <div
          className="absolute right-0 mt-2 z-50 w-[min(94vw,760px)] bg-white/95 backdrop-blur-xl rounded-2xl border border-gray-200/95 shadow-[0_24px_60px_rgba(15,23,42,0.16),0_4px_16px_rgba(15,23,42,0.06)] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150"
          role="dialog"
          aria-label="Select analytics date range"
        >
          <div className="flex flex-col md:flex-row">
            {/* Left Sidebar: Quick Select Presets */}
            <div className="md:w-48 bg-gray-50/80 border-b md:border-b-0 md:border-r border-gray-200/80 p-3 flex flex-col justify-between shrink-0">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 px-2 mb-2">
                  Quick Select
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-1 gap-1">
                  {QUICK_RANGES.map((opt) => {
                    const resolved = opt.resolve(today);
                    const isOptSelected =
                      selectedQuickId === opt.id ||
                      (!awaitingEnd &&
                        isSameDay(previewRange.start, resolved.start) &&
                        isSameDay(previewRange.end, resolved.end));
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleQuickSelect(opt)}
                        className={`w-full text-left px-2.5 py-2 rounded-xl text-xs transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isOptSelected
                            ? 'bg-[#CAE6D1]/70 text-[#182B1E] font-bold ring-1 ring-[#9CC7A8]/70 shadow-2xs'
                            : 'text-gray-700 hover:bg-white hover:text-gray-950 font-medium'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate leading-tight">{opt.label}</div>
                          <div className="text-[10px] text-gray-500 font-normal truncate mt-0.5">
                            {opt.hint}
                          </div>
                        </div>
                        {isOptSelected && <Check className="w-3.5 h-3.5 text-[#182B1E] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="hidden md:block pt-3 mt-3 border-t border-gray-200/70 px-2 text-[11px] text-gray-500 leading-relaxed">
                Click any start date then end date to compare exact performance windows.
              </div>
            </div>

            {/* Right Area: Interactive Calendar Workspace */}
            <div className="flex-1 p-4 flex flex-col justify-between min-w-0">
              {/* Top Active Selection Readout + Navigation */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-gray-100">
                  <div className="flex items-center gap-2 text-xs">
                    <div
                      className={`px-2.5 py-1.5 rounded-xl border transition-colors ${
                        !awaitingEnd
                          ? 'bg-gray-50 border-gray-200 text-gray-900'
                          : 'bg-[#CAE6D1]/35 border-[#9CC7A8] text-[#182B1E]'
                      }`}
                    >
                      <span className="text-[10px] uppercase tracking-wider text-gray-400 block leading-none mb-0.5 font-semibold">
                        Start
                      </span>
                      <span className="font-bold">{format(previewRange.start, 'MMM d, yyyy')}</span>
                    </div>
                    <span className="text-gray-400 font-semibold">→</span>
                    <div
                      className={`px-2.5 py-1.5 rounded-xl border transition-colors ${
                        awaitingEnd
                          ? 'bg-[#CAE6D1]/55 border-[#6FA581] ring-2 ring-[#CAE6D1]/50 text-[#182B1E]'
                          : 'bg-gray-50 border-gray-200 text-gray-900'
                      }`}
                    >
                      <span className="text-[10px] uppercase tracking-wider text-gray-400 block leading-none mb-0.5 font-semibold">
                        End
                      </span>
                      <span className="font-bold">
                        {awaitingEnd && !hoverDate
                          ? 'Pick end date'
                          : format(previewRange.end, 'MMM d, yyyy')}
                      </span>
                    </div>
                  </div>

                  {/* Month Step Controls */}
                  <div className="flex items-center gap-1 ml-auto">
                    <button
                      type="button"
                      onClick={() => setLeftMonth((m) => subMonths(m, 1))}
                      className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 hover:text-gray-900 transition-colors cursor-pointer"
                      aria-label="Previous month"
                      title="Previous month"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeftMonth(subMonths(currentMonthStart, 1))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                        isSameMonth(rightMonth, currentMonthStart)
                          ? 'bg-[#CAE6D1]/50 border-[#9CC7A8] text-[#182B1E]'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                      }`}
                      title="Jump to current month"
                    >
                      Current
                    </button>
                    <button
                      type="button"
                      disabled={!canGoNext}
                      onClick={() => setLeftMonth((m) => addMonths(m, 1))}
                      className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 hover:text-gray-900 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      aria-label="Next month"
                      title="Next month"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Single Month on Mobile, Dual Month Side-by-Side on >= sm */}
                <div className="flex flex-col sm:flex-row gap-6">
                  {renderMonthGrid(leftMonth, 'hidden sm:block')}
                  {renderMonthGrid(rightMonth)}
                </div>
              </div>

              {/* Footer Action Bar */}
              <div className="mt-4 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-gray-500 flex items-center gap-2">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#CAE6D1]/60 text-[#182B1E] font-bold text-[11px]">
                    {draftDayCount} {draftDayCount === 1 ? 'day' : 'days'}
                  </span>
                  <span>
                    {awaitingEnd
                      ? 'Click another date to finish range (or Apply for single day)'
                      : formatRangeDisplay(previewRange.start, previewRange.end)}
                  </span>
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApply}
                    className="px-4 py-1.5 rounded-xl text-xs font-bold bg-[#182B1E] hover:bg-[#233D2B] text-white shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5 text-[#CAE6D1]" />
                    <span>Apply Range</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
