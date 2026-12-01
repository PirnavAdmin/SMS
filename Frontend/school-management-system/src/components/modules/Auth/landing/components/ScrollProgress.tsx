import React, { useEffect, useRef, memo } from 'react';
import { subscribeScrollProgress } from '../hooks/useScrollProgress';

const SCENES = [
  { label: 'Hero', id: 'hero', at: 0 },
  { label: 'Attendance', id: 'attendance-feature', at: 0.14 },
  { label: 'Finance', id: 'finance-feature', at: 0.26 },
  { label: 'Transport', id: 'transport-feature', at: 0.38 },
  { label: 'Modules', id: 'modules', at: 0.52 },
  { label: 'Product', id: 'product-showcase', at: 0.66 },
  { label: 'Ecosystem', id: 'ecosystem', at: 0.78 },
  { label: 'Subscriptions', id: 'subscriptions', at: 0.89 },
  { label: 'Start', id: 'convergence', at: 0.97 },
];

export const ScrollProgress: React.FC = memo(() => {
  const barRef = useRef<HTMLDivElement>(null);
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    return subscribeScrollProgress((progress) => {
      if (barRef.current) {
        barRef.current.style.transform = `scaleY(${progress})`;
      }

      SCENES.forEach((scene, idx) => {
        const active = Math.abs(progress - scene.at) < 0.08;
        const dot = dotRefs.current[idx];
        const label = labelRefs.current[idx];
        if (dot) {
          dot.style.transform = active ? 'scale(1.6)' : 'scale(1)';
          dot.style.backgroundColor = active ? '#087bae' : 'rgba(100,116,139,0.35)';
        }
        if (label) {
          label.style.opacity = active ? '1' : '';
          label.style.transform = active ? 'translateX(0)' : '';
        }
      });
    });
  }, []);

  return (
    <div className="fixed right-4 top-1/2 z-50 hidden -translate-y-1/2 flex-col items-end gap-3 lg:flex">
      {SCENES.map((scene, idx) => (
        <button
          key={scene.label}
          type="button"
          className="group flex items-center gap-3"
          onClick={() => {
            const el = document.getElementById(scene.id);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          aria-label={`Scroll to ${scene.label}`}
        >
          <span
            ref={(el) => { labelRefs.current[idx] = el; }}
            className="text-xs font-semibold tracking-wide text-[#087bae] opacity-0 -translate-x-2 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100"
          >
            {scene.label}
          </span>
          <span
            ref={(el) => { dotRefs.current[idx] = el; }}
            className="block h-1.5 w-1.5 rounded-full bg-[#64748b]/35 transition-transform duration-200"
          />
        </button>
      ))}

      <div className="absolute -right-1 top-0 h-full w-px bg-[#dceaf2]">
        <div
          ref={barRef}
          className="h-full w-full origin-top"
          style={{
            background: 'linear-gradient(180deg, #087bae 0%, #18bcef 100%)',
            transform: 'scaleY(0)',
            willChange: 'transform',
          }}
        />
      </div>
    </div>
  );
});
