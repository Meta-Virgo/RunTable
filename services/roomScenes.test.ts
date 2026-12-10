import { describe, expect, it, vi } from "vitest";
import {
  fetchRoomSceneMarkers,
  fetchRoomScenes,
  ROOM_SCENE_MARKER_SELECT,
  ROOM_SCENE_SELECT,
} from "./roomScenes";
import { supabase } from "../supabase";

vi.mock("../supabase", () => ({
  supabase: {
    from: vi.fn(),
  },
}));

describe("legacy room scene migration queries", () => {
  it("fetches legacy room scenes ordered by creation time", async () => {
    const returns = vi.fn();
    const order = vi.fn(() => ({ returns }));
    const eq = vi.fn(() => ({ order }));
    const select = vi.fn(() => ({ eq }));
    vi.mocked(supabase.from).mockReturnValue({ select } as any);

    await fetchRoomScenes("room-1");

    expect(supabase.from).toHaveBeenCalledWith("room_scenes");
    expect(select).toHaveBeenCalledWith(ROOM_SCENE_SELECT);
    expect(eq).toHaveBeenCalledWith("room_id", "room-1");
    expect(order).toHaveBeenCalledWith("created_at", { ascending: true });
    expect(returns).toHaveBeenCalled();
  });

  it("fetches legacy room scene markers for a room", async () => {
    const returns = vi.fn();
    const eq = vi.fn(() => ({ returns }));
    const select = vi.fn(() => ({ eq }));
    vi.mocked(supabase.from).mockReturnValue({ select } as any);

    await fetchRoomSceneMarkers("room-1");

    expect(supabase.from).toHaveBeenCalledWith("room_scene_markers");
    expect(select).toHaveBeenCalledWith(ROOM_SCENE_MARKER_SELECT);
    expect(eq).toHaveBeenCalledWith("room_id", "room-1");
    expect(returns).toHaveBeenCalled();
  });
});
