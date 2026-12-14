import { supabase } from "../supabase";
import type { RoomClue } from "./clueWall";

export interface RemoteClueWallPayload {
  version: 1;
  clues: RoomClue[];
}

function isValidRoomClue(item: unknown): item is RoomClue {
  if (!item || typeof item !== "object") return false;
  const candidate = item as Partial<RoomClue>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.updatedAt === "string"
  );
}

export function parseRemoteClueWallContent(content: unknown): RoomClue[] {
  if (!content) return [];
  const rawClues: unknown[] = Array.isArray(content)
    ? content
    : typeof content === "object" && Array.isArray((content as any).clues)
      ? (content as any).clues
      : [];

  return rawClues.filter(isValidRoomClue).map((clue: RoomClue) => ({
    ...clue,
    tags: Array.isArray(clue.tags) ? clue.tags : [],
    evidenceLinks: Array.isArray(clue.evidenceLinks) ? clue.evidenceLinks : [],
    visibility: clue.visibility === "revealed" ? "revealed" : "hidden",
    status: clue.status === "deleted" ? "deleted" : "active",
    keeperNote: typeof clue.keeperNote === "string" ? clue.keeperNote : null,
  }));
}

export function buildRemoteClueWallContent(
  clues: RoomClue[]
): RemoteClueWallPayload {
  return {
    version: 1,
    clues,
  };
}

function parseTimestampMs(iso?: string) {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sortRoomCluesByCreatedAtDesc(clues: RoomClue[]): RoomClue[] {
  return [...clues].sort(
    (a, b) => parseTimestampMs(b.createdAt) - parseTimestampMs(a.createdAt)
  );
}

export function mergeRoomClues(
  localClues: RoomClue[],
  remoteClues: RoomClue[]
): RoomClue[] {
  const byId = new Map<string, RoomClue>();

  for (const clue of localClues) {
    byId.set(clue.id, clue);
  }

  for (const remote of remoteClues) {
    const existing = byId.get(remote.id);
    if (!existing) {
      byId.set(remote.id, remote);
      continue;
    }

    const remoteTime = parseTimestampMs(remote.updatedAt);
    const localTime = parseTimestampMs(existing.updatedAt);
    if (remoteTime >= localTime) {
      byId.set(remote.id, remote);
    }
  }

  return sortRoomCluesByCreatedAtDesc(Array.from(byId.values()));
}

export function reconcileRoomCluesWithRemote(input: {
  localClues: RoomClue[];
  remoteClues: RoomClue[];
  isKP: boolean;
}): { clues: RoomClue[]; shouldPersistToRemote: boolean } {
  if (!input.isKP) {
    return {
      clues: sortRoomCluesByCreatedAtDesc(input.remoteClues),
      shouldPersistToRemote: false,
    };
  }

  const merged = mergeRoomClues(input.localClues, input.remoteClues);
  return {
    clues: merged,
    shouldPersistToRemote: merged.length > input.remoteClues.length,
  };
}

function isMissingClueWallRpcError(error: unknown) {
  const maybeError = error as {
    code?: string;
    message?: string;
    details?: string;
    hint?: string;
  } | null;
  const text = [maybeError?.message, maybeError?.details, maybeError?.hint]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return (
    maybeError?.code === "42883" ||
    maybeError?.code === "PGRST202" ||
    text.includes("get_room_clue_wall")
  );
}

export async function fetchRoomClueWall(roomId: string) {
  // Prefer server-side redacted RPC so hidden clues & keeperNote never cross the wire to players
  const rpcResult = await supabase.rpc("get_room_clue_wall", {
    p_room_id: roomId,
  });

  if (!rpcResult.error) {
    return {
      clues: parseRemoteClueWallContent(rpcResult.data),
      error: null,
    };
  }

  if (!isMissingClueWallRpcError(rpcResult.error)) {
    return { clues: null as RoomClue[] | null, error: rpcResult.error };
  }

  // Graceful fallback for environments where the new migration has not yet been pushed
  const { data, error } = await supabase
    .from("clue_walls")
    .select("room_id, content, updated_at")
    .eq("room_id", roomId)
    .maybeSingle();

  if (error) {
    return { clues: null as RoomClue[] | null, error };
  }

  return {
    clues: data ? parseRemoteClueWallContent(data.content) : [],
    error: null,
  };
}

export async function upsertRoomClueWall(roomId: string, clues: RoomClue[]) {
  return supabase.from("clue_walls").upsert(
    {
      room_id: roomId,
      content: buildRemoteClueWallContent(clues),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "room_id" }
  );
}
