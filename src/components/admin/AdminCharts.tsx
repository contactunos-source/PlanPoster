'use client';

import React from 'react';
import { EmeraldAreaGraph } from '@/components/EmeraldAreaGraph';

/**
 * Interactive SVG Area & Line Chart matching PlanPoster's Image 1 emerald graph system
 */
export const InteractiveAreaChart: React.FC<{
  data: Array<{ label: string; value: number }>;
  color?: string;
  fillColor?: string;
  valuePrefix?: string;
  valueSuffix?: string;
  height?: number;
}> = ({
  data,
  valuePrefix = '',
  valueSuffix = '',
}) => {
  if (!data || data.length === 0) {
    return <div className="h-44 flex items-center justify-center text-xs text-gray-400">No chart data</div>;
  }

  return (
    <EmeraldAreaGraph
      embedded
      data={data.map((d) => ({
        label: d.label,
        value: d.value,
      }))}
      valuePrefix={valuePrefix}
      valueSuffix={valueSuffix}
      heightClass="h-44 sm:h-52"
    />
  );
};

/**
 * Donut / Distribution Ring Chart
 */
export const DonutDistributionChart: React.FC<{
  segments: Array<{ label: string; count: number; color: string }>;
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerSublabel?: string;
}> = ({ segments, size = 160, thickness = 20, centerLabel, centerSublabel }) => {
  const total = segments.reduce((sum, s) => sum + s.count, 0) || 1;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;

  let currentOffset = 0;

  return (
    <div className="relative inline-flex items-center justify-center select-none" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="transform -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#f1f5f9" strokeWidth={thickness} />
        {segments.map((seg, idx) => {
          const pct = seg.count / total;
          const strokeDasharray = `${pct * circumference} ${circumference}`;
          const strokeDashoffset = -currentOffset * circumference;
          currentOffset += pct;

          return (
            <circle
              key={idx}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={thickness}
              strokeDasharray={strokeDasharray}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              className="transition-all duration-500 ease-out hover:opacity-85"
            />
          );
        })}
      </svg>
      {(centerLabel || centerSublabel) && (
        <div className="absolute text-center flex flex-col items-center justify-center pointer-events-none">
          {centerLabel && <span className="text-lg font-black text-gray-900 leading-none">{centerLabel}</span>}
          {centerSublabel && <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mt-0.5">{centerSublabel}</span>}
        </div>
      )}
    </div>
  );
};

/**
 * Clean Horizontal Comparison Bar
 */
export const HorizontalComparisonBar: React.FC<{
  label: string;
  value: number;
  total: number;
  color?: string;
  icon?: React.ReactNode;
}> = ({ label, value, total, color = '#386646', icon }) => {
  const pct = Math.min(100, Math.round(((value || 0) / Math.max(1, total)) * 100));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center space-x-1.5 font-medium text-gray-700">
          {icon}
          <span>{label}</span>
        </div>
        <div className="flex items-center space-x-2">
          <span className="font-bold text-gray-900">{value.toLocaleString()}</span>
          <span className="text-[10px] text-gray-400 font-mono">({pct}%)</span>
        </div>
      </div>
      <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
};
