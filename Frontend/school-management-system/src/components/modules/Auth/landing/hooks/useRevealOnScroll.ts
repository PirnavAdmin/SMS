import { useEffect, type RefObject } from 'react';
import { useReducedMotion } from './useReducedMotion';

/**
 * Observes matching selector elements (or container itself) with IntersectionObserver
 * and adds `.is-visible` once in view, then unobserves to avoid ongoing scroll overhead.
 */
export function useRevealOnScroll(
  containerRef: RefObject<HTMLElement | null>,
  selector = '.pirnav-reveal',
  deps: unknown[] = [],
) {
  const reduced = useReducedMotion();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const targets = selector
      ? Array.from(container.querySelectorAll<HTMLElement>(selector))
      : [container];

    if (targets.length === 0) return;

    if (reduced || typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -32px 0px' },
    );

    targets.forEach((el) => {
      if (!el.classList.contains('is-visible')) {
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, selector, reduced, ...deps]);
}
