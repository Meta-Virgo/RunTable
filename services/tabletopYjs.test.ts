import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createEmptyTabletopState } from "./tabletopModel";
import {
  applyTabletopUpdateBase64,
  createTabletopDoc,
  encodeTabletopDoc,
  encodeTabletopUpdate,
  getTabletopDocState,
  removeTabletopDocToken,
  restoreTabletopDoc,
  setTabletopDocState,
  upsertTabletopDocToken,
} from "./tabletopYjs";

const scene = {
  id: "scene-1",
  title: "Scene",
  description: null,
  map: {
    config: {
      seed: "seed",
      width: 10,
      height: 8,
      gridSize: 48,
      roomCount: 2,
      corridorDensity: 0.2,
      theme: "stone" as const,
    },
    tiles: [],
  },
  createdAt: "2026-06-14T00:00:00.000Z",
  updatedAt: "2026-06-14T00:00:00.000Z",
};

describe("tabletop yjs helpers", () => {
  it("encodes and applies full document snapshots to an empty document", () => {
    const state = {
      ...createEmptyTabletopState("room-1"),
      updatedAt: "2026-06-14T00:00:00.000Z",
    };
    const source = createTabletopDoc(state);
    const snapshot = encodeTabletopDoc(source);
    const target = createTabletopDoc();

    applyTabletopUpdateBase64(target, snapshot);

    expect(getTabletopDocState(target, "room-1")).toEqual(state);
  });

  it("encodes incremental Yjs updates", () => {
    const source = createTabletopDoc();
    const updates: string[] = [];
    source.on("update", (update: Uint8Array) => {
      updates.push(encodeTabletopUpdate(update));
    });

    setTabletopDocState(source, {
      ...createEmptyTabletopState("room-1"),
      scenes: [scene],
      activeSceneId: "scene-1",
    });

    const target = createTabletopDoc();
    for (const update of updates) {
      applyTabletopUpdateBase64(target, update);
    }
    expect(getTabletopDocState(target, "room-1").activeSceneId).toBe("scene-1");
    expect(updates.length).toBeGreaterThan(0);
  });

  it("supports explicit state replacement for redacted public snapshots", () => {
    const target = createTabletopDoc(createEmptyTabletopState("room-1"));
    setTabletopDocState(target, {
      ...createEmptyTabletopState("room-1"),
      scenes: [scene],
      activeSceneId: "scene-1",
    });

    expect(getTabletopDocState(target, "room-1").activeSceneId).toBe("scene-1");
  });

  it("merges concurrent entity edits across shapes, fog regions, and tokens without overwriting", () => {
    const baseState = {
      ...createEmptyTabletopState("room-1"),
      scenes: [scene],
      activeSceneId: "scene-1",
    };
    const seedDoc = createTabletopDoc(baseState);
    const seedSnapshot = encodeTabletopDoc(seedDoc);

    const keeperDoc = restoreTabletopDoc({
      roomId: "room-1",
      snapshotBase64: seedSnapshot,
    });
    const peerDoc = restoreTabletopDoc({
      roomId: "room-1",
      snapshotBase64: seedSnapshot,
    });

    const keeperUpdates: string[] = [];
    const peerUpdates: string[] = [];
    keeperDoc.on("update", (u: Uint8Array) =>
      keeperUpdates.push(encodeTabletopUpdate(u))
    );
    peerDoc.on("update", (u: Uint8Array) =>
      peerUpdates.push(encodeTabletopUpdate(u))
    );

    // Keeper adds a fog region while peer moves/upserts a token concurrently
    setTabletopDocState(keeperDoc, {
      ...getTabletopDocState(keeperDoc, "room-1"),
      fogRegions: [
        {
          id: "fog-1",
          sceneId: "scene-1",
          mode: "hidden",
          shape: "rect",
          points: [10, 20, 100, 80],
        },
      ],
    });
    upsertTabletopDocToken(peerDoc, {
      id: "token-1",
      roomId: "room-1",
      sceneId: "scene-1",
      characterId: "char-1",
      x: 120,
      y: 240,
      size: 42,
      rotation: 0,
      zIndex: 1,
      isHidden: false,
      isLocked: false,
      label: "Lin",
      updatedAt: "2026-06-14T00:01:05.000Z",
    });

    expect(keeperUpdates.length).toBeGreaterThan(0);
    expect(peerUpdates.length).toBeGreaterThan(0);

    for (const u of peerUpdates) applyTabletopUpdateBase64(keeperDoc, u);
    for (const u of keeperUpdates) applyTabletopUpdateBase64(peerDoc, u);

    const keeperMerged = getTabletopDocState(keeperDoc, "room-1");
    const peerMerged = getTabletopDocState(peerDoc, "room-1");

    expect(keeperMerged.fogRegions.map((f) => f.id)).toEqual(["fog-1"]);
    expect(keeperMerged.tokens.map((t) => t.id)).toEqual(["token-1"]);
    expect(peerMerged.fogRegions.map((f) => f.id)).toEqual(["fog-1"]);
    expect(peerMerged.tokens.map((t) => t.id)).toEqual(["token-1"]);

    // Verify origin tagging and token removal
    const origins: unknown[] = [];
    keeperDoc.on("update", (_u: Uint8Array, origin: unknown) =>
      origins.push(origin)
    );
    removeTabletopDocToken(keeperDoc, "token-1", "remote");
    expect(origins).toEqual(["remote"]);
    expect(getTabletopDocState(keeperDoc, "room-1").tokens).toEqual([]);
  });

  it("reads legacy single-key snapshots transparently for backwards compatibility", () => {
    const legacyDoc = new Y.Doc();
    legacyDoc.getMap("state").set("state", {
      ...createEmptyTabletopState("room-legacy"),
      scenes: [scene],
      activeSceneId: "scene-1",
    });
    const legacySnapshot = encodeTabletopDoc(legacyDoc);
    const restored = restoreTabletopDoc({
      roomId: "room-legacy",
      snapshotBase64: legacySnapshot,
    });

    const restoredState = getTabletopDocState(restored, "room-legacy");
    expect(restoredState.scenes.length).toBe(1);
    expect(restoredState.activeSceneId).toBe("scene-1");
  });
});
