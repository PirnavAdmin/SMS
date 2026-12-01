import { useCallback, useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';

interface MagneticOptions {
  strength?: number;   // 0-1 pull strength (default 0.22)
  radius?: number;     // px detection radius (default 110)
}

/**
 * Provides GPU-accelerated rAF + lerp magnetic hover transforms
 * without synchronous layout thrashing on mousemove.
 */
export function useMagneticEffect(options: MagneticOptions = {}) {
  const { strength = 0.22, radius = 110 } = options;
  const ref = useRef<HTMLElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const targetRef = useRef({ x: 0, y: 0, scale: 1 });
  const currentRef = useRef({ x: 0, y: 0, scale: 1 });
  const rafRef = useRef<number>(0);

  const canAnimate = useCallback(() => {
    if (typeof window === 'undefined') return false;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    if (!window.matchMedia('(pointer: fine)').matches) return false;
    return !document.hidden;
  }, []);

  const stopRaf = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const tick = useCallback(() => {
    rafRef.current = 0;
    const el = ref.current;
    if (!el) return;

    const cur = currentRef.current;
    const tgt = targetRef.current;
    const dx = tgt.x - cur.x;
    const dy = tgt.y - cur.y;
    const ds = tgt.scale - cur.scale;

    cur.x += dx * 0.22;
    cur.y += dy * 0.22;
    cur.scale += ds * 0.22;

    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05 && Math.abs(ds) < 0.002) {
      cur.x = tgt.x;
      cur.y = tgt.y;
      cur.scale = tgt.scale;
      el.style.transform =
        cur.x === 0 && cur.y === 0 && cur.scale === 1
          ? ''
          : `translate3d(${cur.x.toFixed(2)}px, ${cur.y.toFixed(2)}px, 0) scale(${cur.scale.toFixed(3)})`;
      return;
    }

    el.style.transform = `translate3d(${cur.x.toFixed(2)}px, ${cur.y.toFixed(2)}px, 0) scale(${cur.scale.toFixed(3)})`;
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const schedule = useCallback(() => {
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [tick]);

  useEffect(() => stopRaf, [stopRaf]);

  const onMouseEnter = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      const el = e.currentTarget as HTMLElement;
      ref.current = el;
      if (!canAnimate()) return;
      rectRef.current = el.getBoundingClientRect();
      targetRef.current.scale = 1.015;
      schedule();
    },
    [canAnimate, schedule],
  );

  const onMouseMove = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      const el = ref.current ?? (e.currentTarget as HTMLElement);
      ref.current = el;
      if (!el || !canAnimate()) return;
      const rect = rectRef.current ?? el.getBoundingClientRect();
      rectRef.current = rect;

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (dist < radius) {
        const pull = (1 - dist / radius) * strength;
        targetRef.current.x = dx * pull;
        targetRef.current.y = dy * pull;
        targetRef.current.scale = 1.015;
      } else {
        targetRef.current.x = 0;
        targetRef.current.y = 0;
      }
      schedule();
    },
    [canAnimate, radius, schedule, strength],
  );

  const onMouseLeave = useCallback(() => {
    rectRef.current = null;
    targetRef.current = { x: 0, y: 0, scale: 1 };
    if (ref.current && canAnimate()) {
      schedule();
    } else if (ref.current) {
      ref.current.style.transform = '';
    }
  }, [canAnimate, schedule]);

  return { ref, onMouseEnter, onMouseMove, onMouseLeave };
}
