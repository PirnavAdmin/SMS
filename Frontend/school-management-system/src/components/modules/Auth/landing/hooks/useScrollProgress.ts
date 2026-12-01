import { useEffect, useRef } from 'react';

type ScrollSubscriber = (progress: number, scrollY: number) => void;

const subscribers = new Set<ScrollSubscriber>();
let listenerAttached = false;
let rafPending = false;
let latestProgress = 0;
let latestScrollY = 0;

function computeScroll() {
  rafPending = false;
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  latestScrollY = window.scrollY;
  latestProgress = scrollable > 0 ? Math.max(0, Math.min(1, latestScrollY / scrollable)) : 0;
  subscribers.forEach((cb) => cb(latestProgress, latestScrollY));
}

function onNativeScroll() {
  if (!rafPending) {
    rafPending = true;
    requestAnimationFrame(computeScroll);
  }
}

/**
 * Subscribe to normalized 0→1 scroll progress WITHOUT triggering React re-renders.
 * Uses a single shared passive scroll listener + rAF coalescing.
 */
export function subscribeScrollProgress(cb: ScrollSubscriber): () => void {
  subscribers.add(cb);
  if (!listenerAttached && typeof window !== 'undefined') {
    listenerAttached = true;
    window.addEventListener('scroll', onNativeScroll, { passive: true });
    computeScroll();
  } else {
    cb(latestProgress, latestScrollY);
  }

  return () => {
    subscribers.delete(cb);
    if (subscribers.size === 0 && listenerAttached && typeof window !== 'undefined') {
      listenerAttached = false;
      window.removeEventListener('scroll', onNativeScroll);
    }
  };
}

/**
 * Returns a mutable ref that always holds the latest 0→1 scroll progress
 * without ever causing React component re-renders.
 */
export function useScrollProgressRef() {
  const ref = useRef<number>(latestProgress);

  useEffect(() => {
    return subscribeScrollProgress((p) => {
      ref.current = p;
    });
  }, []);

  return ref;
}
