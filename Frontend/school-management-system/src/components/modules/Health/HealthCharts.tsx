import React from 'react';
import type { HealthMeasurement } from '../../../types/health';

export const PediatricGrowthChart: React.FC<{ measurements: HealthMeasurement[] }> = ({ measurements }) => {
  const sorted = [...measurements]
    .sort((a, b) => new Date(a.measurementDate).getTime() - new Date(b.measurementDate).getTime())
    .slice(-10);

  if (sorted.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
        No height &amp; weight measurements recorded yet.
      </div>
    );
  }

  const w = 540;
  const h = 190;
  const padX = 40;
  const padY = 24;
  const minH = Math.min(...sorted.map((m) => m.heightCm)) - 5;
  const maxH = Math.max(...sorted.map((m) => m.heightCm)) + 5;
  const minW = Math.min(...sorted.map((m) => m.weightKg)) - 3;
  const maxW = Math.max(...sorted.map((m) => m.weightKg)) + 3;

  const xPos = (i: number) =>
    sorted.length === 1 ? w / 2 : padX + (i / (sorted.length - 1)) * (w - padX * 2);
  const yHeight = (val: number) =>
    h - padY - ((val - minH) / Math.max(1, maxH - minH)) * (h - padY * 2);
  const yWeight = (val: number) =>
    h - padY - ((val - minW) / Math.max(1, maxW - minW)) * (h - padY * 2);

  const heightPath = sorted.map((m, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i)} ${yHeight(m.heightCm)}`).join(' ');
  const weightPath = sorted.map((m, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i)} ${yWeight(m.weightKg)}`).join(' ');

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-700">Growth History (Height cm &amp; Weight kg)</span>
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-sky-700">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" /> Height (cm)
          </span>
          <span className="flex items-center gap-1.5 text-emerald-700">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Weight (kg)
          </span>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-44 overflow-visible">
        <line x1={padX} y1={h - padY} x2={w - padX} y2={h - padY} stroke="#e2e8f0" strokeWidth="1" />
        <line x1={padX} y1={padY} x2={padX} y2={h - padY} stroke="#e2e8f0" strokeWidth="1" />
        {sorted.length > 1 && (
          <>
            <path d={heightPath} fill="none" stroke="#0ea5e9" strokeWidth="2.5" strokeLinecap="round" />
            <path d={weightPath} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" />
          </>
        )}
        {sorted.map((m, i) => (
          <g key={m.id}>
            <circle cx={xPos(i)} cy={yHeight(m.heightCm)} r="4" fill="#0ea5e9" />
            <circle cx={xPos(i)} cy={yWeight(m.weightKg)} r="4" fill="#10b981" />
            <text x={xPos(i)} y={h - 6} textAnchor="middle" className="fill-slate-400 text-[9px]">
              {new Date(m.measurementDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export const SimpleBarChart: React.FC<{
  title: string;
  items: { label: string; value: number }[];
  barColor?: string;
}> = ({ title, items, barColor = '#087bae' }) => {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h4 className="mb-3 text-sm font-semibold text-slate-800">{title}</h4>
      {items.length === 0 ? (
        <div className="flex h-36 items-center justify-center text-xs text-slate-400">No database records yet</div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-700 truncate max-w-[70%]">{item.label}</span>
                <span className="font-semibold text-slate-900">{item.value}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(4, (item.value / max) * 100)}%`, backgroundColor: barColor }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
