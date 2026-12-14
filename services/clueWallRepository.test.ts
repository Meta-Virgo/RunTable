import { describe, expect, it } from "vitest";
import { createClue, deleteClue, updateClue } from "./clueWall";
import {
  buildRemoteClueWallContent,
  mergeRoomClues,
  parseRemoteClueWallContent,
  reconcileRoomCluesWithRemote,
} from "./clueWallRepository";

describe("clue wall repository model", () => {
  const makeClue = (id: string, createdAt: string) =>
    createClue({
      id,
      roomId: "room-1",
      title: `Clue ${id}`,
      body: "details",
      createdByUserId: "kp-1",
      now: createdAt,
    });

  it("parses structured and legacy remote payloads while skipping invalid rows", () => {
    const clue = makeClue("c-1", "2026-06-15T10:00:00.000Z");
    const parsed = parseRemoteClueWallContent({
      version: 1,
      clues: [clue, { invalid: true }],
    });

    expect(parsed.length).toBe(1);
    expect(parsed[0].id).toBe("c-1");
    expect(buildRemoteClueWallContent(parsed)).toEqual({
      version: 1,
      clues: parsed,
    });
    expect(parseRemoteClueWallContent(null)).toEqual([]);
  });

  it("merges local and remote clues by newest updatedAt without resurrecting deleted clues", () => {
    const c1Local = makeClue("c-1", "2026-06-15T10:00:00.000Z");
    const c1RemoteRevealed = updateClue(c1Local, {
      visibility: "revealed",
      now: "2026-06-15T10:05:00.000Z",
    });

    const c2Local = makeClue("c-2", "2026-06-15T10:01:00.000Z");
    const c2RemoteDeleted = deleteClue(c2Local, "2026-06-15T10:06:00.000Z");

    const c3LocalOnly = makeClue("c-3", "2026-06-15T10:02:00.000Z");

    const merged = mergeRoomClues(
      [c1Local, c2Local, c3LocalOnly],
      [c1RemoteRevealed, c2RemoteDeleted]
    );

    expect(merged.map((item) => item.id)).toEqual(["c-3", "c-2", "c-1"]);
    expect(merged.find((item) => item.id === "c-1")?.visibility).toBe("revealed");
    expect(merged.find((item) => item.id === "c-2")?.status).toBe("deleted");
  });

  it("replaces player clues with server-authoritative remote clues when KP hides or deletes a clue", () => {
    const revealedClue = updateClue(
      makeClue("c-1", "2026-06-15T10:00:00.000Z"),
      { visibility: "revealed", now: "2026-06-15T10:01:00.000Z" }
    );
    const remainingClue = updateClue(
      makeClue("c-2", "2026-06-15T10:02:00.000Z"),
      { visibility: "revealed", now: "2026-06-15T10:02:00.000Z" }
    );

    // KP hides c-1 -> get_room_clue_wall returns only c-2 for players.
    const afterHide = reconcileRoomCluesWithRemote({
      localClues: [remainingClue, revealedClue],
      remoteClues: [remainingClue],
      isKP: false,
    });
    expect(afterHide.clues.map((item) => item.id)).toEqual(["c-2"]);
    expect(afterHide.shouldPersistToRemote).toBe(false);

    // KP deletes c-2 -> get_room_clue_wall returns empty list for players.
    const afterDelete = reconcileRoomCluesWithRemote({
      localClues: [remainingClue],
      remoteClues: [],
      isKP: false,
    });
    expect(afterDelete.clues).toEqual([]);
    expect(afterDelete.shouldPersistToRemote).toBe(false);
  });

  it("keeps merge-and-persist behavior for keepers with unsynced local clues", () => {
    const localOnly = makeClue("c-local", "2026-06-15T10:05:00.000Z");
    const remoteClue = makeClue("c-remote", "2026-06-15T10:01:00.000Z");

    const reconciled = reconcileRoomCluesWithRemote({
      localClues: [localOnly],
      remoteClues: [remoteClue],
      isKP: true,
    });

    expect(reconciled.clues.map((item) => item.id)).toEqual([
      "c-local",
      "c-remote",
    ]);
    expect(reconciled.shouldPersistToRemote).toBe(true);
  });
});
