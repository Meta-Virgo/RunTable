import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type SetStateAction,
} from "react";
import { supabase } from "../supabase";
import type { RoomClue } from "../services/clueWall";
import {
  fetchRoomClueWall,
  parseRemoteClueWallContent,
  reconcileRoomCluesWithRemote,
  upsertRoomClueWall,
} from "../services/clueWallRepository";
import type { RoomInvite, RoomSchedule } from "../services/invitations";
import {
  buildPersistedRoomToolsState,
  getRoomToolsStorageKey,
  parsePersistedRoomToolsState,
  nowIso,
  parseTags,
  toLocalDateTimeValue,
} from "../services/roomToolsModel";

export { nowIso, parseTags, toLocalDateTimeValue };

export type RoomToolsTab = "clues" | "invite" | "management";
export type ClueSyncStatus = "connecting" | "synced" | "saving" | "local";

interface ClueWallRealtimeChannelLike {
  on: (
    type: string,
    filter: Record<string, unknown>,
    callback: (payload?: any) => void | Promise<void>
  ) => ClueWallRealtimeChannelLike;
  subscribe: () => ClueWallRealtimeChannelLike;
}

export function subscribeClueWallChannel(input: {
  roomId: string;
  isKP: boolean;
  createChannel: (name: string) => ClueWallRealtimeChannelLike;
  fetchClues: (
    roomId: string
  ) => Promise<{ clues: RoomClue[] | null; error: unknown }>;
  onRemoteClues: (remoteClues: RoomClue[]) => void;
}) {
  let channel = input.createChannel(`clue-wall:${input.roomId}`);

  // Direct clue_walls SELECT RLS is Keeper-only; non-keepers sync exclusively
  // via broadcast triggers + redacted get_room_clue_wall() RPC fetches.
  if (input.isKP) {
    channel = channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "clue_walls",
        filter: `room_id=eq.${input.roomId}`,
      },
      (payload) => {
        const row = payload?.new as { content?: unknown } | null;
        if (!row) return;
        const incoming = parseRemoteClueWallContent(row.content);
        input.onRemoteClues(incoming);
      }
    );
  }

  channel = channel
    .on("broadcast", { event: "clue-wall-updated" }, async () => {
      const { clues: remoteClues, error } = await input.fetchClues(input.roomId);
      if (error || !remoteClues) return;
      input.onRemoteClues(remoteClues);
    })
    .subscribe();

  return channel;
}

export function useRoomToolsState(roomId: string, isKP = false) {
  const [activeTab, setActiveTab] = useState<RoomToolsTab>("clues");
  const [clues, setCluesState] = useState<RoomClue[]>([]);
  const [clueSyncStatus, setClueSyncStatus] =
    useState<ClueSyncStatus>("connecting");
  const [clueTitle, setClueTitle] = useState("");
  const [clueBody, setClueBody] = useState("");
  const [clueTags, setClueTags] = useState("");
  const [keeperNote, setKeeperNote] = useState("");
  const [invite, setInvite] = useState<RoomInvite | null>(null);
  const [schedule, setSchedule] = useState<RoomSchedule | null>(null);
  const [startsAt, setStartsAt] = useState(() =>
    toLocalDateTimeValue(new Date(Date.now() + 24 * 60 * 60 * 1000))
  );
  const [scheduleNote, setScheduleNote] = useState("");

  const hasHydrated = useRef(false);
  const cluesRef = useRef<RoomClue[]>([]);
  const remoteAvailableRef = useRef(true);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingCluesToPersistRef = useRef<RoomClue[] | null>(null);

  useEffect(() => {
    cluesRef.current = clues;
  }, [clues]);

  const flushCluesToRemote = useCallback(
    async (targetRoomId: string, nextClues: RoomClue[]) => {
      if (!isKP || !remoteAvailableRef.current) return;
      pendingCluesToPersistRef.current = null;
      setClueSyncStatus("saving");
      try {
        const { error } = await upsertRoomClueWall(targetRoomId, nextClues);
        if (error) {
          console.warn("Failed to persist clue wall remotely:", error);
          setClueSyncStatus("local");
          return;
        }
        setClueSyncStatus("synced");
        void channelRef.current?.send({
          type: "broadcast",
          event: "clue-wall-updated",
          payload: { roomId: targetRoomId },
        });
      } catch (error) {
        console.warn("Clue wall sync error:", error);
        setClueSyncStatus("local");
      }
    },
    [isKP]
  );

  const scheduleRemotePersist = useCallback(
    (nextClues: RoomClue[]) => {
      if (!isKP || !remoteAvailableRef.current) return;
      pendingCluesToPersistRef.current = nextClues;
      setClueSyncStatus("saving");
      if (saveTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(saveTimerRef.current);
      }
      if (typeof window === "undefined") {
        void flushCluesToRemote(roomId, nextClues);
        return;
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        const latest = pendingCluesToPersistRef.current;
        if (latest) {
          void flushCluesToRemote(roomId, latest);
        }
      }, 350);
    },
    [flushCluesToRemote, isKP, roomId]
  );

  const setClues = useCallback(
    (updater: SetStateAction<RoomClue[]>) => {
      setCluesState((previous) => {
        const next =
          typeof updater === "function" ? updater(previous) : updater;
        cluesRef.current = next;
        if (isKP) {
          scheduleRemotePersist(next);
        }
        return next;
      });
    },
    [isKP, scheduleRemotePersist]
  );

  // 1. Hydrate localStorage immediately, then reconcile with Supabase clue_walls
  useEffect(() => {
    let cancelled = false;
    hasHydrated.current = false;
    remoteAvailableRef.current = true;
    setClueSyncStatus("connecting");

    let localClues: RoomClue[] = [];
    try {
      if (typeof localStorage !== "undefined") {
        const parsed = parsePersistedRoomToolsState(
          localStorage.getItem(getRoomToolsStorageKey(roomId))
        );
        localClues = parsed.clues;
        setCluesState(parsed.clues);
        cluesRef.current = parsed.clues;
        setInvite(parsed.invite);
        setSchedule(parsed.schedule);
      }
    } catch (error) {
      console.warn("Failed to load room tools state", error);
    } finally {
      hasHydrated.current = true;
    }

    const syncFromRemote = async () => {
      try {
        const { clues: remoteClues, error } = await fetchRoomClueWall(roomId);
        if (cancelled) return;
        if (error || !remoteClues) {
          remoteAvailableRef.current = false;
          setClueSyncStatus("local");
          return;
        }

        const reconciled = reconcileRoomCluesWithRemote({
          localClues: cluesRef.current.length ? cluesRef.current : localClues,
          remoteClues,
          isKP,
        });
        setCluesState(reconciled.clues);
        cluesRef.current = reconciled.clues;

        // Only Keepers push unsynced local clues back to the server.
        if (reconciled.shouldPersistToRemote) {
          await flushCluesToRemote(roomId, reconciled.clues);
        } else if (!cancelled) {
          setClueSyncStatus("synced");
        }
      } catch (error) {
        if (cancelled) return;
        console.warn("Clue wall bootstrap failed, using local cache:", error);
        remoteAvailableRef.current = false;
        setClueSyncStatus("local");
      }
    };

    void syncFromRemote();

    return () => {
      cancelled = true;
      if (saveTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (isKP && pendingCluesToPersistRef.current && remoteAvailableRef.current) {
        void upsertRoomClueWall(roomId, pendingCluesToPersistRef.current).catch(
          () => undefined
        );
        pendingCluesToPersistRef.current = null;
      }
    };
  }, [flushCluesToRemote, isKP, roomId]);

  // 2. Realtime subscription for live KP <-> Player clue sync
  useEffect(() => {
    if (!roomId || typeof window === "undefined") return;

    const channel = subscribeClueWallChannel({
      roomId,
      isKP,
      createChannel: (name) => supabase.channel(name) as unknown as ClueWallRealtimeChannelLike,
      fetchClues: fetchRoomClueWall,
      onRemoteClues: (remoteClues) => {
        setCluesState((previous) => {
          const reconciled = reconcileRoomCluesWithRemote({
            localClues: previous,
            remoteClues,
            isKP,
          });
          cluesRef.current = reconciled.clues;
          return reconciled.clues;
        });
        setClueSyncStatus("synced");
      },
    });

    channelRef.current = channel as unknown as ReturnType<typeof supabase.channel>;

    return () => {
      channelRef.current = null;
      void supabase.removeChannel(
        channel as unknown as ReturnType<typeof supabase.channel>
      );
    };
  }, [isKP, roomId]);

  // 3. Always keep localStorage cache in sync as offline/graceful fallback
  useEffect(() => {
    if (!hasHydrated.current || typeof localStorage === "undefined") return;
    const payload = buildPersistedRoomToolsState({
      clues,
      invite,
      schedule,
    });
    localStorage.setItem(
      getRoomToolsStorageKey(roomId),
      JSON.stringify(payload)
    );
  }, [clues, invite, roomId, schedule]);

  return {
    activeTab,
    setActiveTab,
    clues,
    setClues,
    clueSyncStatus,
    clueTitle,
    setClueTitle,
    clueBody,
    setClueBody,
    clueTags,
    setClueTags,
    keeperNote,
    setKeeperNote,
    invite,
    setInvite,
    schedule,
    setSchedule,
    startsAt,
    setStartsAt,
    scheduleNote,
    setScheduleNote,
  };
}
