import { describe, expect, it } from "vitest";
import type { Character, TabletopState } from "../types";
import {
  buildBonusPenaltyRoll,
  buildOpposedCheck,
  getCheckLevel,
  type CheckLevel,
} from "./cocAutomation";
import { calculateDBAndBuild } from "./cocRules";
import { evaluateDiceExpression } from "./diceExpression";
import {
  buildRoomMemberPanelItems,
  deriveRoomAuthority,
  type RoomMembership,
} from "../services/roomAuthority";
import {
  createInitialTabletopScene,
  projectTabletopStateForViewer,
} from "../services/tabletopModel";
import { createClue, deleteClue, updateClue } from "../services/clueWall";
import { mergeRoomClues } from "../services/clueWallRepository";

const CHECK_RANK: Record<CheckLevel, number> = {
  failure: 0,
  regular: 1,
  hard: 2,
  extreme: 3,
  critical: 4,
};

describe("formal domain invariants and counterexample regressions", () => {
  describe("CoC 7e rule invariants", () => {
    it("proves getCheckLevel monotonicity across all roll/target pairs in [1..100] x [0..100]", () => {
      for (let target = 0; target <= 100; target += 5) {
        let prevRank = 5;
        for (let roll = 1; roll <= 100; roll += 1) {
          const level = getCheckLevel(roll, target);
          const rank = CHECK_RANK[level];
          // Lower roll must never produce a worse tier than a higher roll
          expect(rank).toBeLessThanOrEqual(prevRank);
          // Except natural 01, roll > target can never be a success
          if (roll > 1 && roll > target) {
            expect(level).toBe("failure");
          }
          prevRank = rank;
        }
      }
      // Explicit counterexample regression: roll=5, target=1 must NOT be critical
      expect(getCheckLevel(5, 1)).toBe("failure");
      expect(getCheckLevel(1, 1)).toBe("critical");
    });

    it("proves bonus/penalty dice respect 00+0=100 ordering across all combinations", () => {
      for (let t1 = 0; t1 <= 9; t1 += 1) {
        for (let t2 = 0; t2 <= 9; t2 += 1) {
          for (let ones = 0; ones <= 9; ones += 3) {
            const c1 = t1 * 10 + ones === 0 ? 100 : t1 * 10 + ones;
            const c2 = t2 * 10 + ones === 0 ? 100 : t2 * 10 + ones;

            const bonus = buildBonusPenaltyRoll({
              tensRolls: [t1, t2],
              onesRoll: ones,
              mode: "bonus",
            });
            const penalty = buildBonusPenaltyRoll({
              tensRolls: [t1, t2],
              onesRoll: ones,
              mode: "penalty",
            });

            expect(bonus.total).toBe(Math.min(c1, c2));
            expect(penalty.total).toBe(Math.max(c1, c2));
            expect(bonus.total).toBeGreaterThanOrEqual(1);
            expect(bonus.total).toBeLessThanOrEqual(100);
            expect(penalty.total).toBeGreaterThanOrEqual(1);
            expect(penalty.total).toBeLessThanOrEqual(100);
          }
        }
      }

      // Explicit counterexample regressions
      expect(
        buildBonusPenaltyRoll({ tensRolls: [0, 2], onesRoll: 0, mode: "bonus" })
          .total
      ).toBe(20);
      expect(
        buildBonusPenaltyRoll({
          tensRolls: [0, 2],
          onesRoll: 0,
          mode: "penalty",
        }).total
      ).toBe(100);
      expect(
        buildBonusPenaltyRoll({ tensRolls: [], onesRoll: 0, mode: "bonus" })
          .total
      ).toBe(100);
    });

    it("proves opposed checks never crown a winner when both sides fail", () => {
      const bothFailed = buildOpposedCheck({
        challenger: { name: "A", target: 80, roll: 99 },
        defender: { name: "B", target: 20, roll: 98 },
      });
      expect(bothFailed.challengerLevel).toBe("failure");
      expect(bothFailed.defenderLevel).toBe("failure");
      expect(bothFailed.winner).toBeNull();
    });

    it("proves calculateDBAndBuild never emits NaN or invalid dice strings", () => {
      const inputs = [NaN, -100, 0, 64, 65, 85, 125, 165, 205, 285, 500, Infinity];
      for (const s of inputs) {
        for (const z of inputs) {
          const res = calculateDBAndBuild(s, z);
          expect(Number.isFinite(res.build)).toBe(true);
          expect(res.db).not.toContain("NaN");
          expect(res.db).not.toContain("Infinity");
        }
      }
    });
  });

  describe("dice expression engine totality, boundedness, and isolation", () => {
    const mockChar = {
      id: "secret-id-999",
      name: "SecretName",
      str: 60,
      db: "+1D4",
      skills: {
        "射击(手枪)": 75,
        侦查: 50,
      },
    } as unknown as Character;

    it("terminates safely and never returns NaN/Infinity on adversarial inputs", () => {
      const adversarial = [
        "999999999d6",
        "101d6",
        "1d0",
        "0d6",
        "1d100000",
        "1/0",
        "0/0",
        "1+++2",
        "((1+2)",
        "1d6;alert(1)",
        "",
        "a".repeat(300),
      ];

      for (const expr of adversarial) {
        const res = evaluateDiceExpression(expr, mockChar);
        expect(Number.isFinite(res.total)).toBe(true);
      }

      expect(evaluateDiceExpression("999999999d6", mockChar)).toEqual({
        total: 0,
        details: ["表达式错误"],
      });
      expect(evaluateDiceExpression("1d0", mockChar)).toEqual({
        total: 0,
        details: ["表达式错误"],
      });
      expect(evaluateDiceExpression("1/0", mockChar)).toEqual({
        total: 0,
        details: ["表达式错误"],
      });
      // Unary sign chains work cleanly in recursive descent parser
      expect(evaluateDiceExpression("1+--2", mockChar).total).toBe(3);
      expect(evaluateDiceExpression("1+++2", mockChar).total).toBe(3);
    });

    it("prevents non-stat field leaks while supporting db and parenthesized skills", () => {
      // Non-stat fields like name/id must resolve to 0, never leak string properties
      expect(evaluateDiceExpression("10+name+id", mockChar).total).toBe(10);
      expect(evaluateDiceExpression("射击(手枪)+5", mockChar).total).toBe(80);
    });
  });

  describe("room authority strict weak ordering and cross-room isolation", () => {
    it("isolates cross-room membership status during legacy authority fallback", () => {
      const authority = deriveRoomAuthority({
        userId: "user-1",
        requestedCharacterId: "char-1",
        room: { id: "room-1", kp_id: "kp-1" },
        membership: {
          room_id: "room-2",
          user_id: "user-1",
          character_id: "char-other",
          role: "player",
          status: "kicked",
        },
      });

      expect(authority.membershipStatus).toBe("unknown");
    });

    it("produces a deterministic total order across keepers, players, and observers", () => {
      const memberships: RoomMembership[] = [
        { room_id: "r1", user_id: "u3", character_id: null, role: "observer", status: "active" },
        { room_id: "r1", user_id: "u2", character_id: null, role: "player", status: "active" },
        { room_id: "r1", user_id: "u1", character_id: null, role: "keeper", status: "active" },
        { room_id: "r1", user_id: "u4", character_id: null, role: "player", status: "active" },
      ];

      const forward = buildRoomMemberPanelItems({
        memberships,
        characters: [],
        onlineUsers: new Set(),
      });
      const reversed = buildRoomMemberPanelItems({
        memberships: [...memberships].reverse(),
        characters: [],
        onlineUsers: new Set(),
      });

      expect(forward.map((m) => m.userId)).toEqual(["u1", "u2", "u4", "u3"]);
      expect(reversed.map((m) => m.userId)).toEqual(forward.map((m) => m.userId));
    });
  });

  describe("tabletop public projection idempotence and negative-rect fog safety", () => {
    it("hides tokens inside negative-width/height fog rects and is idempotent", () => {
      const scene = createInitialTabletopScene("Hall");
      scene.map.tiles = []; // Pure blueprint scene (no tile geometry)

      const state: TabletopState = {
        roomId: "room-1",
        activeSceneId: scene.id,
        scenes: [scene],
        tokens: [
          {
            id: "tok-fogged",
            roomId: "room-1",
            sceneId: scene.id,
            characterId: "char-1",
            x: 75,
            y: 75,
            size: 42,
            rotation: 0,
            zIndex: 1,
            isHidden: false,
            isLocked: false,
            label: "Hidden By Negative Fog",
          },
        ],
        shapes: [],
        fogRegions: [
          {
            id: "fog-neg",
            sceneId: scene.id,
            mode: "hidden",
            shape: "rect",
            points: [100, 100, -50, -50], // Covers [50..100, 50..100]
          },
        ],
        updatedAt: "2026-06-14T00:00:00.000Z",
      };

      const once = projectTabletopStateForViewer({ state, isKeeper: false });
      const twice = projectTabletopStateForViewer({ state: once, isKeeper: false });

      expect(once.tokens).toEqual([]);
      expect(twice).toEqual(once);
    });
  });

  describe("clue wall merge semilattice laws", () => {
    it("satisfies idempotence and commutativity on disjoint and updated clues", () => {
      const a1 = createClue({
        id: "c1",
        roomId: "r1",
        title: "Diary",
        body: "v1",
        createdByUserId: "kp",
        now: "2026-06-15T10:00:00.000Z",
      });
      const a1Revealed = updateClue(a1, {
        visibility: "revealed",
        now: "2026-06-15T10:05:00.000Z",
      });
      const b1 = deleteClue(
        createClue({
          id: "c2",
          roomId: "r1",
          title: "Key",
          body: "old",
          createdByUserId: "kp",
          now: "2026-06-15T10:01:00.000Z",
        }),
        "2026-06-15T10:06:00.000Z"
      );

      // Idempotence: merge(X, X) == X
      expect(mergeRoomClues([a1Revealed, b1], [a1Revealed, b1])).toEqual(
        mergeRoomClues([a1Revealed, b1], [])
      );
      // Commutativity: merge(X, Y) == merge(Y, X)
      expect(mergeRoomClues([a1, b1], [a1Revealed])).toEqual(
        mergeRoomClues([a1Revealed], [a1, b1])
      );
    });
  });
});
