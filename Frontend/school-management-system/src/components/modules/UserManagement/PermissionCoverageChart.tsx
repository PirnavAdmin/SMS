import React from 'react';

interface PermissionCoverageChartProps {
  granted: number;
  total: number;
}

export const PermissionCoverageChart: React.FC<PermissionCoverageChartProps> = ({ granted, total }) => {
  const safeTotal = Math.max(total, 0);
  const safeGranted = Math.min(Math.max(granted, 0), safeTotal);
  const notGranted = Math.max(safeTotal - safeGranted, 0);
  const pct = safeTotal > 0 ? Math.round((safeGranted / safeTotal) * 100) : 0;

  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative h-20 w-20 shrink-0">
        <svg viewBox="0 0 96 96" className="h-20 w-20 -rotate-90">
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="10"
          />
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="none"
            stroke="#0284c7"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-sm font-bold text-slate-900">{pct}%</span>
          <span className="text-[9px] text-slate-500">Coverage</span>
        </div>
      </div>
      <div className="min-w-[130px] flex-1 space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
            Granted
          </span>
          <span className="font-semibold text-slate-900">{safeGranted}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
            Not Granted
          </span>
          <span className="font-semibold text-slate-900">{notGranted}</span>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 pt-1">
          <span className="text-slate-500">Total Applicable</span>
          <span className="font-semibold text-slate-700">{safeTotal}</span>
        </div>
      </div>
    </div>
  );
};
