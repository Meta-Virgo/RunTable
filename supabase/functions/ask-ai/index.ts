import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://trpgtool.monocanto.com",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
];

const DEFAULT_AI_API_URL = "https://api.deepseek.com/chat/completions";
const DEFAULT_AI_MODEL = "deepseek-chat";
const MAX_MESSAGES = 20;
const MAX_TOTAL_CHARS = 12_000;
const UPSTREAM_TIMEOUT_MS = 30_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const VALID_ROLES = new Set(["system", "user", "assistant"]);

const userRequestTimestamps = new Map<string, number[]>();

class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;

  constructor(status: number, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const getAllowedOrigins = () => {
  const configured = (Deno.env.get("APP_ORIGIN") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
};

const buildCorsHeaders = (origin: string | null) => {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "OPTIONS,POST",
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

const checkRateLimit = (userId: string) => {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (userRequestTimestamps.get(userId) ?? []).filter(
    (ts) => ts > windowStart
  );

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0];
    const retryAfter = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000)
    );
    userRequestTimestamps.set(userId, recent);
    throw new ApiError(
      429,
      "AI requests are rate-limited. Please wait a moment and try again.",
      retryAfter
    );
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
};

interface SanitizedMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const validateMessages = (rawMessages: unknown): SanitizedMessage[] => {
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    throw new ApiError(400, "messages must be a non-empty array");
  }

  if (rawMessages.length > MAX_MESSAGES) {
    throw new ApiError(
      400,
      `messages exceeds maximum length of ${MAX_MESSAGES}`
    );
  }

  let totalChars = 0;
  const sanitized: SanitizedMessage[] = [];

  for (const item of rawMessages) {
    if (!item || typeof item !== "object") {
      throw new ApiError(400, "Each message must be an object");
    }

    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;

    if (typeof role !== "string" || !VALID_ROLES.has(role)) {
      throw new ApiError(400, "Invalid message role");
    }

    if (typeof content !== "string") {
      throw new ApiError(400, "Message content must be a string");
    }

    totalChars += content.length;
    if (totalChars > MAX_TOTAL_CHARS) {
      throw new ApiError(
        400,
        `Total message content exceeds maximum of ${MAX_TOTAL_CHARS} characters`
      );
    }

    sanitized.push({
      role: role as SanitizedMessage["role"],
      content,
    });
  }

  return sanitized;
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
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 403,
    });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 405,
    });
  }

  try {
    // 1. Verify User & VIP Status
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      throw new ApiError(401, "Missing Authorization header");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new ApiError(500, "Server misconfigured");
    }

    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });

    const {
      data: { user },
      error: userError,
    } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      throw new ApiError(401, "Unauthorized: Invalid token");
    }

    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles")
      .select("is_vip")
      .eq("id", user.id)
      .single();

    if (profileError || !profile) {
      throw new ApiError(403, "Profile not found");
    }

    if (!profile.is_vip) {
      throw new ApiError(403, "AI functionality is restricted to VIP users only.");
    }

    checkRateLimit(user.id);

    // 2. Validate Request Body
    let parsedBody: { messages?: unknown };
    try {
      parsedBody = (await req.json()) as { messages?: unknown };
    } catch {
      throw new ApiError(400, "Invalid JSON body");
    }

    const messages = validateMessages(parsedBody?.messages);

    // 3. Forward to AI Gateway / DeepSeek API
    const apiUrl = Deno.env.get("AI_API_URL")?.trim() || DEFAULT_AI_API_URL;
    const apiKey =
      Deno.env.get("AI_API_KEY")?.trim() ||
      Deno.env.get("DEEPSEEK_API_KEY")?.trim();

    if (!apiKey) {
      throw new ApiError(500, "Missing AI API Key");
    }

    const model =
      Deno.env.get("AI_MODEL")?.trim() ||
      Deno.env.get("DEEPSEEK_MODEL")?.trim() ||
      DEFAULT_AI_MODEL;

    let response: Response;
    try {
      response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.7,
          max_tokens: 2000,
        }),
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch (fetchError: any) {
      const isTimeout =
        fetchError?.name === "TimeoutError" || fetchError?.name === "AbortError";
      throw new ApiError(
        502,
        isTimeout ? "AI upstream request timed out" : "AI upstream request failed"
      );
    }

    if (!response.ok) {
      let upstreamMessage = `AI upstream returned HTTP ${response.status}`;
      try {
        const errorData = await response.json();
        if (errorData?.error?.message) {
          upstreamMessage = String(errorData.error.message);
        }
      } catch {
        // Ignore non-JSON upstream error bodies
      }

      const mappedStatus =
        response.status === 401 ||
        response.status === 403 ||
        response.status === 429
          ? response.status
          : 502;
      throw new ApiError(mappedStatus, upstreamMessage);
    }

    const data = await response.json();
    const aiContent = data?.choices?.[0]?.message?.content;
    if (typeof aiContent !== "string") {
      throw new ApiError(502, "Unexpected AI upstream response payload");
    }

    return new Response(JSON.stringify({ content: aiContent }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error: any) {
    const status = error instanceof ApiError ? error.status : 500;
    const extraHeaders: Record<string, string> = {};
    if (error instanceof ApiError && error.retryAfterSeconds) {
      extraHeaders["Retry-After"] = String(error.retryAfterSeconds);
    }
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "AI request failed",
      }),
      {
        headers: {
          ...corsHeaders,
          ...extraHeaders,
          "Content-Type": "application/json",
        },
        status,
      }
    );
  }
});
