import { useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";

interface UseGlobalPresenceOptions {
  /**
   * When false (e.g. while inside an active TRPG room), keep tracking the
   * current user's own presence so lobby visitors still see online Keepers,
   * but avoid pushing unrelated global presence sync state into the top-level
   * React tree.
   */
  syncEnabled?: boolean;
}

function extractOnlineUserIds(presenceState: Record<string, unknown>): Set<string> {
  const userIds = new Set<string>();
  for (const key in presenceState) {
    const entries = presenceState[key];
    if (!Array.isArray(entries)) continue;
    for (const presence of entries) {
      if (presence && typeof presence === "object" && "user_id" in presence) {
        const id = (presence as { user_id?: unknown }).user_id;
        if (typeof id === "string" && id) {
          userIds.add(id);
        }
      }
    }
  }
  return userIds;
}

function areSetsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

export function useGlobalPresence(
  userId?: string,
  options?: UseGlobalPresenceOptions
) {
  const syncEnabled = options?.syncEnabled ?? true;
  const [globalOnlineUsers, setGlobalOnlineUsers] = useState<Set<string>>(
    () => new Set()
  );
  const syncEnabledRef = useRef(syncEnabled);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    syncEnabledRef.current = syncEnabled;
    if (syncEnabled && channelRef.current) {
      const next = extractOnlineUserIds(channelRef.current.presenceState());
      setGlobalOnlineUsers((previous) =>
        areSetsEqual(previous, next) ? previous : next
      );
    }
  }, [syncEnabled]);

  useEffect(() => {
    const channel = supabase
      .channel("global_presence")
      .on("presence", { event: "sync" }, () => {
        if (!syncEnabledRef.current) return;
        const next = extractOnlineUserIds(channel.presenceState());
        setGlobalOnlineUsers((previous) =>
          areSetsEqual(previous, next) ? previous : next
        );
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED" && userId) {
          await channel.track({
            user_id: userId,
            online_at: new Date().toISOString(),
          });
        }
      });

    channelRef.current = channel;

    return () => {
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return globalOnlineUsers;
}
