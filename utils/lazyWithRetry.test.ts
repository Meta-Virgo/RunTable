import { afterEach, describe, expect, it, vi } from "vitest";
import { importWithChunkRetry, isChunkLoadError } from "./lazyWithRetry";

describe("lazyWithRetry", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("recognizes Vite and bundler chunk load failures", () => {
    expect(
      isChunkLoadError(
        new TypeError(
          "Failed to fetch dynamically imported module: https://trpgtool.monocanto.com/assets/Home-old.js"
        )
      )
    ).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(
      true
    );
    expect(isChunkLoadError(new Error("Regular runtime error"))).toBe(false);
  });

  it("reloads once on chunk load failure and throws on a second failure to avoid infinite loops", async () => {
    const storage = new Map<string, string>();
    const reload = vi.fn();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value);
        },
        removeItem: (key: string) => {
          storage.delete(key);
        },
      },
      location: { reload },
    });

    const chunkError = new TypeError(
      "Failed to fetch dynamically imported module: /assets/Home-abc.js"
    );

    // First failure triggers reload once
    const firstAttempt = importWithChunkRetry(
      () => Promise.reject(chunkError),
      { reload }
    );
    await Promise.resolve();
    expect(reload).toHaveBeenCalledTimes(1);
    void firstAttempt;

    // Second failure within window rethrows for ErrorBoundary instead of looping
    await expect(
      importWithChunkRetry(() => Promise.reject(chunkError), { reload })
    ).rejects.toThrow("Failed to fetch dynamically imported module");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("clears the reload marker after a successful import", async () => {
    const storage = new Map<string, string>([
      ["runtable:chunk-reload-attempted-at", String(Date.now())],
    ]);
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value);
        },
        removeItem: (key: string) => {
          storage.delete(key);
        },
      },
      location: { reload: vi.fn() },
    });

    await expect(
      importWithChunkRetry(() => Promise.resolve({ default: "ok" }))
    ).resolves.toEqual({ default: "ok" });
    expect(storage.has("runtable:chunk-reload-attempted-at")).toBe(false);
  });
});
