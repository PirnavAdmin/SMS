import React, { useEffect, useRef } from 'react';

/**
 * Zero-re-render custom cursor aligned with PeopleHRSync ocean blue (#087bae / #18bcef).
 */
export const CustomCursor: React.FC = () => {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    const dot = dotRef.current;
    const ring = ringRef.current;
    if (!dot || !ring) return;

    let targetX = -100;
    let targetY = -100;
    let ringX = -100;
    let ringY = -100;
    let isHovering = false;
    let isVisible = false;
    let rafId = 0;

    const render = () => {
      rafId = 0;
      dot.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) translate(-50%, -50%)`;

      const dx = targetX - ringX;
      const dy = targetY - ringY;
      ringX += dx * 0.2;
      ringY += dy * 0.2;

      const scale = isHovering ? 1.45 : 1;
      ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) scale(${scale})`;

      if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) {
        rafId = requestAnimationFrame(render);
      }
    };

    const schedule = () => {
      if (!rafId) rafId = requestAnimationFrame(render);
    };

    const onMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!isVisible) {
        isVisible = true;
        ringX = targetX;
        ringY = targetY;
        dot.style.opacity = '1';
        ring.style.opacity = '1';
      }
      schedule();
    };

    const onOver = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const interactive = Boolean(
        target?.closest('button, a, [role="button"], input, select, textarea'),
      );
      if (interactive !== isHovering) {
        isHovering = interactive;
        ring.style.borderColor = interactive ? 'rgba(24, 188, 239, 0.85)' : 'rgba(8, 123, 174, 0.45)';
        schedule();
      }
    };

    const onLeave = () => {
      isVisible = false;
      dot.style.opacity = '0';
      ring.style.opacity = '0';
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerover', onOver, { passive: true });
    document.addEventListener('pointerleave', onLeave, { passive: true });

    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerleave', onLeave);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <>
      <div
        ref={dotRef}
        className="pointer-events-none fixed left-0 top-0 z-[9999] h-2 w-2 rounded-full bg-[#087bae] opacity-0 transition-opacity duration-150"
        style={{ willChange: 'transform' }}
      />
      <div
        ref={ringRef}
        className="pointer-events-none fixed left-0 top-0 z-[9998] h-7 w-7 rounded-full border border-[#087bae]/45 opacity-0 transition-opacity duration-150"
        style={{ willChange: 'transform' }}
      />
    </>
  );
};
