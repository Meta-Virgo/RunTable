import { describe, expect, it, vi } from "vitest";
import { createClue, updateClue, type RoomClue } from "../services/clueWall";
import { reconcileRoomCluesWithRemote } from "../services/clueWallRepository";
import { subscribeClueWallChannel } from "./useRoomToolsState";

function createFakeChannel() {
  const listeners: Array<{
    type: string;
    filter: Record<string, unknown>;
    callback: (payload?: any) => void | Promise<void>;
  }> = [];

  const channel = {
    on(
      type: string,
      filter: Record<string, unknown>,
      callback: (payload?: any) => void | Promise<void>
    ) {
      listeners.push({ type, filter, callback });
      return channel;
    },
    subscribe() {
      return channel;
    },
  };

  return { channel, listeners };
}

describe("subscribeClueWallChannel", () => {
  it("subscribes non-keepers only to broadcast updates and removes clues hidden or deleted by KP", async () => {
    const revealedClue = updateClue(
      createClue({
        id: "clue-1",
        roomId: "room-1",
        title: "密信",
        body: "火漆封口",
        createdByUserId: "kp-1",
        now: "2026-12-14T10:00:00.000Z",
      }),
      { visibility: "revealed", now: "2026-12-14T10:01:00.000Z" }
    );

    let playerState: RoomClue[] = [revealedClue];
    const { channel, listeners } = createFakeChannel();

    // Server returns empty list after KP hides or deletes clue-1
    const fetchClues = vi.fn(async () => ({ clues: [], error: null }));

    subscribeClueWallChannel({
      roomId: "room-1",
      isKP: false,
      createChannel: () => channel,
      fetchClues,
      onRemoteClues: (remoteClues) => {
        playerState = reconcileRoomCluesWithRemote({
          localClues: playerState,
          remoteClues,
          isKP: false,
        }).clues;
      },
    });

    // Non-keepers must NOT open a postgres_changes subscription on clue_walls
    expect(listeners.map((item) => item.type)).toEqual(["broadcast"]);

    await listeners[0].callback();
    expect(fetchClues).toHaveBeenCalledWith("room-1");
    expect(playerState).toEqual([]);
  });

  it("subscribes keepers to both postgres_changes and broadcast updates", () => {
    const { channel, listeners } = createFakeChannel();

    subscribeClueWallChannel({
      roomId: "room-1",
      isKP: true,
      createChannel: () => channel,
      fetchClues: vi.fn(async () => ({ clues: [], error: null })),
      onRemoteClues: vi.fn(),
    });

    expect(listeners.map((item) => item.type)).toEqual([
      "postgres_changes",
      "broadcast",
    ]);
  });
});
