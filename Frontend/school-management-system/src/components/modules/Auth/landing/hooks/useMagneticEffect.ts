import { useCallback, useRef, type MouseEvent as ReactMouseEvent } from 'react';

interface MagneticOptions {
  strength?: number;   // 0-1 pull strength (default 0.3)
  radius?: number;     // px detection radius (default 100)
}

/**
 * Provides onMouseMove / onMouseLeave handlers that apply a magnetic
 * pull transform to the target element.
 */
export function useMagneticEffect(options: MagneticOptions = {}) {
  const { strength = 0.3, radius = 100 } = options;
  const ref = useRef<HTMLElement | null>(null);

  const onMouseMove = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      const el = ref.current ?? (e.currentTarget as HTMLElement);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < radius) {
        const pull = (1 - dist / radius) * strength;
        el.style.transform = `translate(${dx * pull}px, ${dy * pull}px)`;
      }
    },
    [strength, radius],
  );

  const onMouseLeave = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    const el = ref.current ?? (e.currentTarget as HTMLElement);
    if (el) {
      el.style.transform = 'translate(0px, 0px)';
      el.style.transition = 'transform 0.4s cubic-bezier(0.23, 1, 0.32, 1)';
      const reset = () => { el.style.transition = ''; };
      el.addEventListener('transitionend', reset, { once: true });
    }
  }, []);

  return { ref, onMouseMove, onMouseLeave };
}
