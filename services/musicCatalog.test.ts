import { afterEach, describe, expect, it, vi } from "vitest";

const { getSessionMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(async () => ({
    data: { session: { access_token: "test-access-token" } },
  })),
}));

vi.mock("../supabase", () => ({
  supabase: {
    auth: {
      getSession: getSessionMock,
    },
  },
}));

import {
  fetchPlayableSongUrl,
  fetchPlaylistDetails,
  fetchSongDetails,
  parseMusicSource,
} from "./musicCatalog";

describe("musicCatalog service", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    getSessionMock.mockClear();
  });

  it("parses song and playlist identifiers", () => {
    expect(parseMusicSource("s:12345")).toEqual({ id: "12345", type: 2 });
    expect(parseMusicSource("p:67890")).toEqual({ id: "67890", type: 0 });
  });

  it("uses the Supabase music-proxy Edge Function with session auth for song details", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");

    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ songs: [{ id: 123, name: "Track" }] }), {
        status: 200,
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const songs = await fetchSongDetails(["123"]);
    expect(songs).toEqual([{ id: 123, name: "Track" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.supabase.co/functions/v1/music-proxy?action=song-detail&ids=123",
      {
        headers: {
          apikey: "anon-key",
          Authorization: "Bearer test-access-token",
        },
      }
    );
  });

  it("does not fall back to untrusted third-party public proxies when the Edge Function fails", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPlaylistDetails("42")).rejects.toThrow("HTTP 401");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("normalizes playable song URLs to HTTPS", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ data: [{ url: "http://music.example.com/song.mp3" }] }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPlayableSongUrl("999")).resolves.toBe(
      "https://music.example.com/song.mp3"
    );
  });

  it("falls back to the official NetEase outer mp3 URL when player-url proxy fails", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");

    const fetchMock = vi.fn(async () => new Response("Bad Gateway", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPlayableSongUrl("999")).resolves.toBe(
      "https://music.163.com/song/media/outer/url?id=999.mp3"
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
