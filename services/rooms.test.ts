import { describe, expect, it, vi } from "vitest";
import { createRoom, fetchCurrentRoomMembership, joinRoom, kickRoomMember } from "./rooms";
import { supabase } from "../supabase";

vi.mock("../supabase", () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}));

describe("rooms service", () => {
  it.each([
    { legacy: false, success: true },
    { legacy: true, success: true },
    { legacy: false, success: false },
    { legacy: true, success: false },
  ])("建房统计仅在写入成功时发送一次，兼容旧表结构 $legacy / $success", async ({legacy, success}) => {
    const events: unknown[] = [];
    const hostname = "trpgtool.monocanto.com";
    vi.stubGlobal("window", {
      location: {hostname},
      umami: {track: (callback: (ctx: object) => object) =>
        events.push(callback({website:"site", url:"/private", title:"private", id:"user"}))},
    });
    const result = success ? {data:{id:"room"}, error:null} : {data:null, error:{code:"403"}};
    const single = vi.fn().mockResolvedValue(result);
    if (legacy) single.mockResolvedValueOnce({data:null, error:{code:"42703"}});
    vi.mocked(supabase.from).mockReturnValue({insert:()=>({select:()=>({single})})} as any);
    try {
      expect(await createRoom({title:"私密标题",description:"私密正文",kpId:"user",hasPassword:true,type:"text"})).toEqual(result);
      expect(single).toHaveBeenCalledTimes(legacy ? 2 : 1);
      expect(events).toEqual(success ? [{website:"site",hostname,url:"/",name:"room_created"}] : []);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("fetches the current user's room membership for restore flows", async () => {
    const membership = {
      room_id: "room-1",
      user_id: "user-1",
      character_id: "char-1",
      role: "player",
      status: "active",
    };
    const maybeSingle = vi.fn(async () => ({ data: membership, error: null }));
    const eqUser = vi.fn(() => ({ maybeSingle }));
    const eqRoom = vi.fn(() => ({ eq: eqUser }));
    const select = vi.fn(() => ({ eq: eqRoom }));
    vi.mocked(supabase.from).mockReturnValue({ select } as any);

    await expect(
      fetchCurrentRoomMembership("room-1", "user-1")
    ).resolves.toEqual({ data: membership, error: null });

    expect(supabase.from).toHaveBeenCalledWith("room_members");
    expect(select).toHaveBeenCalledWith(
      "room_id, user_id, character_id, role, status"
    );
    expect(eqRoom).toHaveBeenCalledWith("room_id", "room-1");
    expect(eqUser).toHaveBeenCalledWith("user_id", "user-1");
  });

  it("kicks a room member through the membership transition rpc", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ error: null } as any);

    await expect(kickRoomMember("room-1", "player-1")).resolves.toBeUndefined();

    expect(supabase.rpc).toHaveBeenCalledWith("kick_room_member", {
      p_room_id: "room-1",
      p_user_id: "player-1",
    });
  });

  it("accepts a friend invitation through the invitation rpc", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: {}, error: null } as any);

    await joinRoom({
      roomId: "room-1",
      characterId: "char-1",
      invitationId: "invite-1",
    });

    expect(supabase.rpc).toHaveBeenCalledWith("accept_room_invitation", {
      p_invitation_id: "invite-1",
      p_character_id: "char-1",
    });
  });

  it("accepts a link invitation through the link rpc", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: {}, error: null } as any);

    await joinRoom({
      roomId: "room-1",
      characterId: "char-1",
      inviteToken: "token-1",
    });

    expect(supabase.rpc).toHaveBeenCalledWith("accept_room_invite_link", {
      p_token: "token-1",
      p_character_id: "char-1",
    });
  });

  it("surfaces membership transition errors when a kick fails", async () => {
    const error = new Error("Only keepers can kick room members");
    vi.mocked(supabase.rpc).mockResolvedValue({ error } as any);

    await expect(kickRoomMember("room-1", "player-1")).rejects.toThrow(error);
  });
});
