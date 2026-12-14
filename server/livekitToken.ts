import { createClient } from "@supabase/supabase-js";
import { AccessToken } from "livekit-server-sdk";

export interface TokenBody {
  roomName?: string;
  participantName?: string;
  characterId?: string;
}

interface GenerateLiveKitTokenOptions {
  body: TokenBody;
  authHeader?: string;
  env: Record<string, string | undefined>;
}

const TOKEN_TTL_SECONDS = 2 * 60 * 60;

export class TokenRequestError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
    this.name = "TokenRequestError";
  }
}

export async function generateLiveKitToken({
  body,
  authHeader,
  env,
}: GenerateLiveKitTokenOptions) {
  const { roomName, participantName, characterId } = body;

  if (!roomName || !participantName || !characterId) {
    throw new TokenRequestError(
      400,
      "Missing roomName, participantName, or characterId"
    );
  }

  const apiKey = env.LIVEKIT_API_KEY;
  const apiSecret = env.LIVEKIT_API_SECRET;
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const supabaseAnonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;

  if (!apiKey || !apiSecret || !supabaseUrl || !supabaseAnonKey) {
    throw new TokenRequestError(500, "Server misconfigured");
  }

  if (!authHeader) {
    throw new TokenRequestError(401, "Missing authorization");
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
    throw new TokenRequestError(401, "Unauthorized");
  }

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("id, kp_id, type, status")
    .eq("id", roomName)
    .single();

  if (
    roomError ||
    !room ||
    room.type !== "voice" ||
    room.status === "archived" ||
    room.status === "completed"
  ) {
    throw new TokenRequestError(403, "Voice room not available");
  }

  const isKeeper = room.kp_id === user.id;
  if (characterId === "pc") {
    if (!isKeeper) {
      throw new TokenRequestError(403, "Only the keeper can join as KP");
    }
  } else if (!isKeeper) {
    const { data: membership, error: membershipError } = await supabase
      .from("room_members")
      .select("room_id, user_id, character_id, status")
      .eq("room_id", roomName)
      .eq("user_id", user.id)
      .eq("status", "active")
      .maybeSingle();

    if (membershipError || !membership) {
      throw new TokenRequestError(
        403,
        "User is not an active member of this room"
      );
    }

    if (membership.character_id && membership.character_id !== characterId) {
      throw new TokenRequestError(
        403,
        "Character does not match active room membership"
      );
    }
  }

  const token = new AccessToken(apiKey, apiSecret, {
    identity: `${user.id}:${characterId}`,
    name: participantName,
    ttl: TOKEN_TTL_SECONDS,
  });
  token.addGrant({ roomJoin: true, room: roomName });

  return token.toJwt();
}
