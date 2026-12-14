import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://trpgtool.monocanto.com",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
];

const NUMERIC_ID = /^\d{1,16}$/;
const NUMERIC_ID_LIST = /^\d{1,16}(,\d{1,16}){0,99}$/;
const UPSTREAM_TIMEOUT_MS = 10_000;
const MAX_PLAYLIST_TRACKS = 200;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;

const userRequestTimestamps = new Map<string, number[]>();

const getAllowedOrigins = () => {
  const configured = (Deno.env.get("APP_ORIGIN") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
};

const buildCorsHeaders = (origin: string | null) => {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "OPTIONS,GET",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    Vary: "Origin",
  };

  if (origin && getAllowedOrigins().has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
};

const isOriginAllowed = (origin: string | null, reqUrl?: string) => {
  if (origin) {
    return getAllowedOrigins().has(origin);
  }
  if (Deno.env.get("ALLOW_EMPTY_ORIGIN") === "true") {
    return true;
  }
  if (reqUrl) {
    try {
      const host = new URL(reqUrl).hostname;
      if (host === "localhost" || host === "127.0.0.1") {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
};

const checkRateLimit = (userId: string): { allowed: boolean; retryAfter?: number } => {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (userRequestTimestamps.get(userId) ?? []).filter(
    (ts) => ts > windowStart
  );

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0];
    userRequestTimestamps.set(userId, recent);
    return {
      allowed: false,
      retryAfter: Math.max(
        1,
        Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000)
      ),
    };
  }

  recent.push(now);
  userRequestTimestamps.set(userId, recent);

  if (userRequestTimestamps.size > 500) {
    for (const [key, timestamps] of userRequestTimestamps.entries()) {
      const active = timestamps.filter((ts) => ts > windowStart);
      if (active.length === 0) {
        userRequestTimestamps.delete(key);
      } else {
        userRequestTimestamps.set(key, active);
      }
    }
  }

  return { allowed: true };
};

const resolveUpstreamTarget = (url: URL) => {
  const action = url.searchParams.get("action");

  if (action === "song-detail") {
    const ids = url.searchParams.get("ids") ?? "";
    if (!NUMERIC_ID_LIST.test(ids)) {
      return { error: "Invalid song ids" };
    }
    return {
      target: `https://music.163.com/api/song/detail?ids=[${ids}]`,
      cacheControl: "private, max-age=300",
    };
  }

  if (action === "playlist-detail") {
    const id = url.searchParams.get("id") ?? "";
    if (!NUMERIC_ID.test(id)) {
      return { error: "Invalid playlist id" };
    }
    const rawLimit = Number(url.searchParams.get("n") ?? MAX_PLAYLIST_TRACKS);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(MAX_PLAYLIST_TRACKS, Math.max(1, Math.floor(rawLimit)))
      : MAX_PLAYLIST_TRACKS;
    return {
      target: `https://music.163.com/api/v6/playlist/detail?id=${id}&n=${limit}&s=8`,
      cacheControl: "private, max-age=180",
    };
  }

  if (action === "player-url") {
    const id = url.searchParams.get("id") ?? "";
    if (!NUMERIC_ID.test(id)) {
      return { error: "Invalid song id" };
    }
    return {
      target: `https://music.163.com/api/song/enhance/player/url?ids=[${id}]&br=320000`,
      cacheControl: "private, max-age=120",
    };
  }

  return { error: "Unsupported action" };
};

const readBodyWithinLimit = async (
  response: Response,
  maxBytes: number
): Promise<Uint8Array | null> => {
  const contentLength = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return null;
  }

  if (!response.body) {
    return new Uint8Array();
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
};

serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const corsHeaders = buildCorsHeaders(origin);
  const allowedOrigin = isOriginAllowed(origin, req.url);

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      status: allowedOrigin ? 200 : 403,
      headers: corsHeaders,
    });
  }

  if (!allowedOrigin) {
    return new Response(JSON.stringify({ error: "Origin not allowed" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
    return new Response(JSON.stringify({ error: "Missing authorization" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !supabaseAnonKey) {
    return new Response(JSON.stringify({ error: "Server misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const rate = checkRateLimit(user.id);
  if (!rate.allowed) {
    return new Response(JSON.stringify({ error: "Too many requests" }), {
      status: 429,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        ...(rate.retryAfter ? { "Retry-After": String(rate.retryAfter) } : {}),
      },
    });
  }

  const resolved = resolveUpstreamTarget(new URL(req.url));
  if ("error" in resolved) {
    return new Response(JSON.stringify({ error: resolved.error }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const upstream = await fetch(resolved.target, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; RunTableMusicProxy/1.0)",
        Referer: "https://music.163.com/",
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!upstream.ok) {
      return new Response(
        JSON.stringify({ error: `Upstream HTTP ${upstream.status}` }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const bytes = await readBodyWithinLimit(upstream, MAX_RESPONSE_BYTES);
    if (!bytes) {
      return new Response(
        JSON.stringify({ error: "Upstream response exceeded size limit" }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    return new Response(bytes, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": resolved.cacheControl,
      },
    });
  } catch (error) {
    console.error("music-proxy failed", error);
    return new Response(JSON.stringify({ error: "Upstream request failed" }), {
      status: 502,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
