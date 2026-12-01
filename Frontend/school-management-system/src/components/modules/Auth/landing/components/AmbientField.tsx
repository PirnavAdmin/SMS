import React, { memo } from 'react';

const GLOW_DOTS = [
  { top: '9%', left: '11%', size: 5, color: '#087bae', delay: '0s' },
  { top: '18%', left: '86%', size: 6, color: '#18bcef', delay: '1.1s' },
  { top: '30%', left: '20%', size: 4, color: '#18bcef', delay: '0.6s' },
  { top: '40%', left: '91%', size: 5, color: '#087bae', delay: '1.8s' },
  { top: '52%', left: '7%', size: 5, color: '#10b981', delay: '0.4s' },
  { top: '62%', left: '80%', size: 4, color: '#087bae', delay: '2.2s' },
  { top: '74%', left: '14%', size: 5, color: '#18bcef', delay: '1.5s' },
  { top: '85%', left: '88%', size: 5, color: '#087bae', delay: '0.9s' },
];

/**
 * Continuous edge-to-edge PeopleHRSync-aligned background atmosphere:
 * #f5f9fc base with soft #e5f5fc / #f0f9fd radial washes, subtle grid, and flowing #087bae/#18bcef curves.
 */
export const AmbientField: React.FC = memo(() => {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Subtle architectural grid matching PeopleHRSync */}
      <div
        className="absolute inset-0 opacity-[0.45]"
        style={{
          backgroundImage: `linear-gradient(to right, rgba(217, 231, 240, 0.45) 1px, transparent 1px),
                            linear-gradient(to bottom, rgba(217, 231, 240, 0.45) 1px, transparent 1px)`,
          backgroundSize: '56px 56px',
        }}
      />

      {/* Soft PeopleHRSync ocean-blue & cyan washes */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 14% 18%, rgba(24,188,239,0.12) 0%, transparent 45%), radial-gradient(circle at 86% 28%, rgba(8,123,174,0.10) 0%, transparent 46%), radial-gradient(circle at 20% 72%, rgba(24,188,239,0.09) 0%, transparent 45%), radial-gradient(circle at 82% 85%, rgba(8,123,174,0.08) 0%, transparent 45%)',
        }}
      />

      {/* Flowing edge-to-edge curves (static GPU-composited backdrop for smooth scroll) */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.22]"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        fill="none"
      >
        <path
          d="M -80 180 C 320 60, 620 340, 1020 190 C 1240 110, 1380 220, 1520 160"
          stroke="url(#phsCurve1)"
          strokeWidth="1.4"
          strokeDasharray="6 6"
        />
        <path
          d="M -60 660 C 280 760, 680 480, 1080 650 C 1280 735, 1400 600, 1520 640"
          stroke="url(#phsCurve2)"
          strokeWidth="1.4"
          strokeDasharray="6 6"
        />
        <defs>
          <linearGradient id="phsCurve1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#087bae" stopOpacity="0" />
            <stop offset="50%" stopColor="#18bcef" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#087bae" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="phsCurve2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#18bcef" stopOpacity="0" />
            <stop offset="50%" stopColor="#087bae" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#18bcef" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>

      {GLOW_DOTS.map((d, i) => (
        <span
          key={i}
          className="pirnav-dot-pulse absolute rounded-full opacity-50"
          style={{
            top: d.top,
            left: d.left,
            width: d.size,
            height: d.size,
            backgroundColor: d.color,
            boxShadow: `0 0 ${d.size * 2.5}px ${d.color}55`,
            animationDelay: d.delay,
          }}
        />
      ))}
    </div>
  );
});
