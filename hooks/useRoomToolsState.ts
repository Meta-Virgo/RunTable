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
  mergeRoomClues,
  parseRemoteClueWallContent,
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

export function useRoomToolsState(roomId: string) {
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
      if (!remoteAvailableRef.current) return;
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
    []
  );

  const scheduleRemotePersist = useCallback(
    (nextClues: RoomClue[]) => {
      if (!remoteAvailableRef.current) return;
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
    [flushCluesToRemote, roomId]
  );

  const setClues = useCallback(
    (updater: SetStateAction<RoomClue[]>) => {
      setCluesState((previous) => {
        const next =
          typeof updater === "function" ? updater(previous) : updater;
        cluesRef.current = next;
        scheduleRemotePersist(next);
        return next;
      });
    },
    [scheduleRemotePersist]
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

        const merged = mergeRoomClues(cluesRef.current.length ? cluesRef.current : localClues, remoteClues);
        setCluesState(merged);
        cluesRef.current = merged;

        // If local cache had unsynced clues not yet on server, push merged copy once
        if (merged.length > remoteClues.length) {
          await flushCluesToRemote(roomId, merged);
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
      if (pendingCluesToPersistRef.current && remoteAvailableRef.current) {
        void upsertRoomClueWall(roomId, pendingCluesToPersistRef.current).catch(
          () => undefined
        );
        pendingCluesToPersistRef.current = null;
      }
    };
  }, [flushCluesToRemote, roomId]);

  // 2. Realtime subscription to public.clue_walls for live KP <-> Player clue sync
  useEffect(() => {
    if (!roomId || typeof window === "undefined") return;

    const channel = supabase
      .channel(`clue-wall:${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "clue_walls",
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const row = payload.new as { content?: unknown } | null;
          if (!row) return;
          const incoming = parseRemoteClueWallContent(row.content);
          setCluesState((previous) => {
            const merged = mergeRoomClues(previous, incoming);
            cluesRef.current = merged;
            return merged;
          });
          setClueSyncStatus("synced");
        }
      )
      .on("broadcast", { event: "clue-wall-updated" }, async () => {
        const { clues: remoteClues, error } = await fetchRoomClueWall(roomId);
        if (error || !remoteClues) return;
        setCluesState((previous) => {
          const merged = mergeRoomClues(previous, remoteClues);
          cluesRef.current = merged;
          return merged;
        });
        setClueSyncStatus("synced");
      })
      .subscribe();

    channelRef.current = channel;

    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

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
