import { useRef } from 'react';

/**
 * Preserves native browser scrolling for zero-lag wheel & touch responsiveness
 * without artificial scroll hijacking.
 */
export function useSmoothScroll() {
  return useRef<null>(null);
}
