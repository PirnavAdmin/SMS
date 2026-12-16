import React, { lazy } from "react";

const CHUNK_RELOAD_KEY = "sms_chunk_reload_at";
const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const lower = message.toLowerCase();
  return (
    lower.includes("dynamically imported module") ||
    lower.includes("loading chunk") ||
    lower.includes("loading css chunk") ||
    lower.includes("chunkloaderror") ||
    lower.includes("importing a module script failed") ||
    lower.includes("error loading dynamically imported module")
  );
}

/**
 * Triggers a single hard reload when a stale hashed chunk fails to load after a deployment.
 * Uses a short sessionStorage cooldown to prevent infinite reload loops.
 * Returns true if a reload was initiated.
 */
export function tryReloadOnceForChunkError(): boolean {
  try {
    const lastReloadRaw = window.sessionStorage.getItem(CHUNK_RELOAD_KEY);
    const lastReloadAt = lastReloadRaw ? Number(lastReloadRaw) : 0;
    const now = Date.now();
    if (!Number.isFinite(lastReloadAt) || now - lastReloadAt > RELOAD_COOLDOWN_MS) {
      window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  return false;
}

export function installVitePreloadErrorHandler(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("vite:preloadError", (event) => {
    if (tryReloadOnceForChunkError()) {
      event.preventDefault();
    }
  });
}

export function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
) {
  return lazy(() =>
    loader().catch((error) => {
      if (isChunkLoadError(error) && tryReloadOnceForChunkError()) {
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    }),
  );
}

export function lazyNamed<T extends Record<string, any>, K extends keyof T>(
  loader: () => Promise<T>,
  exportName: K,
) {
  return lazyWithRetry(() =>
    loader().then((mod) => ({
      default: mod[exportName] as T[K] extends React.ComponentType<any>
        ? T[K]
        : React.ComponentType<any>,
    })),
  );
}
