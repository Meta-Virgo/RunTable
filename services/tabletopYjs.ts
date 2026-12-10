import * as Y from "yjs";
import type {
  FogRegion,
  TabletopScene,
  TabletopShape,
  TabletopState,
  TabletopToken,
} from "../types";
import { createEmptyTabletopState, normalizeTabletopState } from "./tabletopModel";

const LEGACY_STATE_KEY = "state";
const META_MAP_KEY = "tabletop_meta";
const SCENES_MAP_KEY = "tabletop_scenes";
const TOKENS_MAP_KEY = "tabletop_tokens";
const FOG_MAP_KEY = "tabletop_fog";
const SHAPES_MAP_KEY = "tabletop_shapes";
const BYTE_CHUNK = 0x8000;

function encodeBinary(binary: string) {
  if (typeof btoa === "function") return btoa(binary);
  return Buffer.from(binary, "binary").toString("base64");
}

function decodeBinary(base64: string) {
  if (typeof atob === "function") return atob(base64);
  return Buffer.from(base64, "base64").toString("binary");
}

export function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += BYTE_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(index, index + BYTE_CHUNK));
  }
  return encodeBinary(binary);
}

export function base64ToBytes(base64: string) {
  const binary = decodeBinary(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function getLegacyTabletopMap(doc: Y.Doc) {
  return doc.getMap<TabletopState>(LEGACY_STATE_KEY);
}

function getStructuredMaps(doc: Y.Doc) {
  return {
    meta: doc.getMap<any>(META_MAP_KEY),
    scenes: doc.getMap<TabletopScene>(SCENES_MAP_KEY),
    tokens: doc.getMap<TabletopToken>(TOKENS_MAP_KEY),
    fogRegions: doc.getMap<FogRegion>(FOG_MAP_KEY),
    shapes: doc.getMap<TabletopShape>(SHAPES_MAP_KEY),
  };
}

function hasStructuredTabletopData(doc: Y.Doc) {
  const maps = getStructuredMaps(doc);
  return (
    maps.meta.size > 0 ||
    maps.scenes.size > 0 ||
    maps.tokens.size > 0 ||
    maps.fogRegions.size > 0 ||
    maps.shapes.size > 0
  );
}

function stableJson(value: unknown) {
  return JSON.stringify(value);
}

function syncEntityMap<T extends { id: string }>(
  target: Y.Map<T>,
  items: T[]
) {
  const nextIds = new Set<string>();
  for (const item of items) {
    nextIds.add(item.id);
    const existing = target.get(item.id);
    if (!existing || stableJson(existing) !== stableJson(item)) {
      target.set(item.id, item);
    }
  }
  for (const existingId of Array.from(target.keys())) {
    if (!nextIds.has(existingId)) {
      target.delete(existingId);
    }
  }
}

function orderByIds<T extends { id: string }>(
  map: Y.Map<T>,
  preferredOrder?: string[]
): T[] {
  const entries = new Map<string, T>();
  map.forEach((value, key) => {
    if (value && typeof value === "object") {
      entries.set(key, value);
    }
  });

  const ordered: T[] = [];
  const seen = new Set<string>();

  if (Array.isArray(preferredOrder)) {
    for (const id of preferredOrder) {
      const value = entries.get(id);
      if (value && !seen.has(id)) {
        ordered.push(value);
        seen.add(id);
      }
    }
  }

  for (const [id, value] of entries.entries()) {
    if (!seen.has(id)) {
      ordered.push(value);
      seen.add(id);
    }
  }

  return ordered;
}

export function createTabletopDoc(initialState?: TabletopState) {
  const doc = new Y.Doc();
  if (initialState) setTabletopDocState(doc, initialState, "bootstrap");
  return doc;
}

export function getTabletopDocMap(doc: Y.Doc) {
  return getLegacyTabletopMap(doc);
}

export function getTabletopDocState(doc: Y.Doc, roomId: string): TabletopState {
  if (hasStructuredTabletopData(doc)) {
    const maps = getStructuredMaps(doc);
    const sceneOrder = maps.meta.get("sceneOrder") as string[] | undefined;
    const tokenOrder = maps.meta.get("tokenOrder") as string[] | undefined;
    const fogOrder = maps.meta.get("fogOrder") as string[] | undefined;
    const shapeOrder = maps.meta.get("shapeOrder") as string[] | undefined;

    const assembled: TabletopState = {
      roomId: String(maps.meta.get("roomId") || roomId),
      activeSceneId: (maps.meta.get("activeSceneId") as string | null) ?? null,
      scenes: orderByIds(maps.scenes, sceneOrder),
      tokens: orderByIds(maps.tokens, tokenOrder),
      fogRegions: orderByIds(maps.fogRegions, fogOrder),
      shapes: orderByIds(maps.shapes, shapeOrder),
      updatedAt: String(
        maps.meta.get("updatedAt") || new Date(0).toISOString()
      ),
    };
    return normalizeTabletopState(assembled);
  }

  // Backwards-compatible fallback for legacy single-key snapshots
  const legacyState = getLegacyTabletopMap(doc).get(LEGACY_STATE_KEY);
  return normalizeTabletopState(legacyState || createEmptyTabletopState(roomId));
}

export function setTabletopDocState(
  doc: Y.Doc,
  state: TabletopState,
  origin: string = "local"
) {
  const normalized = normalizeTabletopState(state);
  const maps = getStructuredMaps(doc);

  doc.transact(() => {
    if (maps.meta.get("roomId") !== normalized.roomId) {
      maps.meta.set("roomId", normalized.roomId);
    }
    if (maps.meta.get("activeSceneId") !== normalized.activeSceneId) {
      maps.meta.set("activeSceneId", normalized.activeSceneId);
    }
    if (maps.meta.get("updatedAt") !== normalized.updatedAt) {
      maps.meta.set("updatedAt", normalized.updatedAt);
    }

    const nextSceneOrder = normalized.scenes.map((scene) => scene.id);
    if (stableJson(maps.meta.get("sceneOrder")) !== stableJson(nextSceneOrder)) {
      maps.meta.set("sceneOrder", nextSceneOrder);
    }

    const nextTokenOrder = normalized.tokens.map((token) => token.id);
    if (stableJson(maps.meta.get("tokenOrder")) !== stableJson(nextTokenOrder)) {
      maps.meta.set("tokenOrder", nextTokenOrder);
    }

    const nextFogOrder = normalized.fogRegions.map((region) => region.id);
    if (stableJson(maps.meta.get("fogOrder")) !== stableJson(nextFogOrder)) {
      maps.meta.set("fogOrder", nextFogOrder);
    }

    const nextShapeOrder = normalized.shapes.map((shape) => shape.id);
    if (stableJson(maps.meta.get("shapeOrder")) !== stableJson(nextShapeOrder)) {
      maps.meta.set("shapeOrder", nextShapeOrder);
    }

    syncEntityMap(maps.scenes, normalized.scenes);
    syncEntityMap(maps.tokens, normalized.tokens);
    syncEntityMap(maps.fogRegions, normalized.fogRegions);
    syncEntityMap(maps.shapes, normalized.shapes);
  }, origin);
}

export function upsertTabletopDocToken(
  doc: Y.Doc,
  token: TabletopToken,
  origin: string = "local"
) {
  const maps = getStructuredMaps(doc);
  doc.transact(() => {
    maps.tokens.set(token.id, token);
    const currentOrder = (maps.meta.get("tokenOrder") as string[] | undefined) || [];
    if (!currentOrder.includes(token.id)) {
      maps.meta.set("tokenOrder", [...currentOrder, token.id]);
    }
    maps.meta.set("updatedAt", token.updatedAt || new Date().toISOString());
  }, origin);
}

export function removeTabletopDocToken(
  doc: Y.Doc,
  tokenId: string,
  origin: string = "local"
) {
  if (!tokenId) return;
  const maps = getStructuredMaps(doc);
  doc.transact(() => {
    maps.tokens.delete(tokenId);
    const currentOrder = (maps.meta.get("tokenOrder") as string[] | undefined) || [];
    if (currentOrder.includes(tokenId)) {
      maps.meta.set(
        "tokenOrder",
        currentOrder.filter((id) => id !== tokenId)
      );
    }
    maps.meta.set("updatedAt", new Date().toISOString());
  }, origin);
}

export function upsertTabletopDocShape(
  doc: Y.Doc,
  shape: TabletopShape,
  origin: string = "local"
) {
  const maps = getStructuredMaps(doc);
  doc.transact(() => {
    maps.shapes.set(shape.id, shape);
    const currentOrder = (maps.meta.get("shapeOrder") as string[] | undefined) || [];
    if (!currentOrder.includes(shape.id)) {
      maps.meta.set("shapeOrder", [...currentOrder, shape.id]);
    }
    maps.meta.set("updatedAt", shape.updatedAt || new Date().toISOString());
  }, origin);
}

export function removeTabletopDocShape(
  doc: Y.Doc,
  shapeId: string,
  origin: string = "local"
) {
  if (!shapeId) return;
  const maps = getStructuredMaps(doc);
  doc.transact(() => {
    maps.shapes.delete(shapeId);
    const currentOrder = (maps.meta.get("shapeOrder") as string[] | undefined) || [];
    if (currentOrder.includes(shapeId)) {
      maps.meta.set(
        "shapeOrder",
        currentOrder.filter((id) => id !== shapeId)
      );
    }
    maps.meta.set("updatedAt", new Date().toISOString());
  }, origin);
}

export function upsertTabletopDocFogRegion(
  doc: Y.Doc,
  region: FogRegion,
  origin: string = "local"
) {
  const maps = getStructuredMaps(doc);
  doc.transact(() => {
    maps.fogRegions.set(region.id, region);
    const currentOrder = (maps.meta.get("fogOrder") as string[] | undefined) || [];
    if (!currentOrder.includes(region.id)) {
      maps.meta.set("fogOrder", [...currentOrder, region.id]);
    }
    maps.meta.set("updatedAt", new Date().toISOString());
  }, origin);
}

export function removeTabletopDocFogRegion(
  doc: Y.Doc,
  regionId: string,
  origin: string = "local"
) {
  if (!regionId) return;
  const maps = getStructuredMaps(doc);
  doc.transact(() => {
    maps.fogRegions.delete(regionId);
    const currentOrder = (maps.meta.get("fogOrder") as string[] | undefined) || [];
    if (currentOrder.includes(regionId)) {
      maps.meta.set(
        "fogOrder",
        currentOrder.filter((id) => id !== regionId)
      );
    }
    maps.meta.set("updatedAt", new Date().toISOString());
  }, origin);
}

export function encodeTabletopDoc(doc: Y.Doc) {
  return bytesToBase64(Y.encodeStateAsUpdate(doc));
}

export function applyTabletopUpdateBase64(doc: Y.Doc, updateBase64: string) {
  Y.applyUpdate(doc, base64ToBytes(updateBase64), "remote");
}

export function encodeTabletopUpdate(update: Uint8Array) {
  return bytesToBase64(update);
}

export function decodeTabletopUpdate(updateBase64: string) {
  return base64ToBytes(updateBase64);
}

export function restoreTabletopDoc(input: {
  roomId: string;
  snapshotBase64?: string | null;
  state?: TabletopState | null;
}) {
  if (input.snapshotBase64) {
    const doc = createTabletopDoc();
    Y.applyUpdate(doc, base64ToBytes(input.snapshotBase64), "bootstrap");
    // Promote legacy single-key doc into structured entity maps in memory without altering state
    if (!hasStructuredTabletopData(doc)) {
      const legacy = getLegacyTabletopMap(doc).get(LEGACY_STATE_KEY);
      if (legacy) {
        setTabletopDocState(doc, legacy, "bootstrap");
      }
    }
    return doc;
  }
  return createTabletopDoc(input.state || createEmptyTabletopState(input.roomId));
}
