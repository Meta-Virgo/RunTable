import { supabase } from "../supabase";
import type { RoomScene, RoomSceneMarker } from "../types";

export const ROOM_SCENE_SELECT =
  "id, room_id, title, description, background_color, background_pattern, is_active, created_by_user_id, created_at, updated_at";

export const ROOM_SCENE_MARKER_SELECT =
  "id, room_id, scene_id, character_id, x, y, is_hidden, label, created_at, updated_at";

export async function fetchRoomScenes(roomId: string) {
  return supabase
    .from("room_scenes")
    .select(ROOM_SCENE_SELECT)
    .eq("room_id", roomId)
    .order("created_at", { ascending: true })
    .returns<RoomScene[]>();
}

export async function fetchRoomSceneMarkers(roomId: string) {
  return supabase
    .from("room_scene_markers")
    .select(ROOM_SCENE_MARKER_SELECT)
    .eq("room_id", roomId)
    .returns<RoomSceneMarker[]>();
}
