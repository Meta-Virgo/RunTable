import { describe, expect, it } from "vitest";
import type { Character } from "../../types";
import { getDotCommandHints } from "./chatCommandHints";

const sampleCharacter: Character = {
  id: "char-1",
  name: "林清",
  role: "调查员",
  type: "investigator",
  job: "记者",
  age: "26",
  sex: "女",
  str: 45,
  con: 55,
  siz: 50,
  dex: 60,
  app: 65,
  int: 75,
  pow: 70,
  edu: 80,
  luck: 55,
  hp: 10,
  san: 70,
  mp: 14,
  notes: "",
  backstory: "",
  skills: {
    侦查: 70,
    图书馆使用: 65,
    心理学: 50,
  },
};

describe("chat dot-command progressive disclosure hints", () => {
  it("stays completely hidden for normal RP text", () => {
    expect(getDotCommandHints("我推开沉重的木门", sampleCharacter)).toEqual([]);
    expect(getDotCommandHints("", sampleCharacter)).toEqual([]);
    expect(getDotCommandHints(".r 1d100\n第二行", sampleCharacter)).toEqual([]);
  });

  it("reveals base TRPG commands when typing '.' or full-width '。'", () => {
    const hints = getDotCommandHints(".", sampleCharacter);
    expect(hints.length).toBeGreaterThan(0);
    expect(hints.map((item) => item.label)).toContain(".r 1d100");
    expect(hints.map((item) => item.label)).toContain(".ra 技能名");
    expect(hints.map((item) => item.label)).toContain(".sc 1/1d6");

    const cnHints = getDotCommandHints("。s", sampleCharacter);
    expect(cnHints.length).toBeGreaterThan(0);
    expect(cnHints.every((item) => item.label.startsWith(".s"))).toBe(true);
  });

  it("suggests character skills sorted by value when typing '.ra '", () => {
    const hints = getDotCommandHints(".ra ", sampleCharacter);
    expect(hints.length).toBeGreaterThan(0);
    expect(hints[0].label).toBe(".ra 侦查");
    expect(hints[0].badge).toBe("70");

    const filtered = getDotCommandHints(".ra 图", sampleCharacter);
    expect(filtered.length).toBe(1);
    expect(filtered[0].insertText).toBe(".ra 图书馆使用");
  });

  it("handles missing character or empty skills safely without empty failure", () => {
    const noCharHints = getDotCommandHints(".ra ", null);
    expect(noCharHints.length).toBe(1);
    expect(noCharHints[0].label).toBe(".ra 50");

    const emptySkillsChar: Character = { ...sampleCharacter, skills: {} };
    const attrFallback = getDotCommandHints(".ra 幸", emptySkillsChar);
    expect(attrFallback.length).toBe(1);
    expect(attrFallback[0].label).toBe(".ra 幸运");
  });
});
