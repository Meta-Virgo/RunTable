import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const CHUNK_RELOAD_STORAGE_KEY = "runtable:chunk-reload-attempted-at";
const CHUNK_RELOAD_WINDOW_MS = 30_000;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name =
    error instanceof Error
      ? error.name
      : typeof (error as { name?: unknown }).name === "string"
        ? String((error as { name: string }).name)
        : "";
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : typeof (error as { message?: unknown }).message === "string"
          ? String((error as { message: string }).message)
          : "";

  const combined = `${name} ${message}`.toLowerCase();
  return (
    combined.includes("chunkloaderror") ||
    combined.includes("loading chunk") ||
    combined.includes("failed to fetch dynamically imported module") ||
    combined.includes("importing a module script failed") ||
    combined.includes("error loading dynamically imported module") ||
    combined.includes("unable to preload css")
  );
}

function hasRecentChunkReloadAttempt(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    if (!Number.isFinite(timestamp)) return false;
    return Date.now() - timestamp < CHUNK_RELOAD_WINDOW_MS;
  } catch {
    return true;
  }
}

function markChunkReloadAttempt(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota/privacy-mode errors
  }
}

function clearChunkReloadAttempt(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function importWithChunkRetry<T>(
  importer: () => Promise<T>,
  options?: { reload?: () => void }
): Promise<T> {
  try {
    const loaded = await importer();
    clearChunkReloadAttempt();
    return loaded;
  } catch (error) {
    if (
      typeof window !== "undefined" &&
      isChunkLoadError(error) &&
      !hasRecentChunkReloadAttempt()
    ) {
      markChunkReloadAttempt();
      const reload = options?.reload ?? (() => window.location.reload());
      reload();
      return new Promise<T>(() => {
        // Keep Suspense fallback visible until the reload navigates away.
      });
    }
    throw error;
  }
}

export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(() => importWithChunkRetry(importer));
}
