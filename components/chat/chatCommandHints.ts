import type { Character } from "../../types";

export interface DotCommandHint {
  id: string;
  label: string;
  insertText: string;
  description: string;
  badge?: string;
}

const BASE_COMMAND_HINTS: DotCommandHint[] = [
  {
    id: "cmd-r",
    label: ".r 1d100",
    insertText: ".r 1d100 ",
    description: "公开投骰（支持 1d100 / 3d6+db 等表达式）",
    badge: "骰点",
  },
  {
    id: "cmd-rh",
    label: ".rh 1d100",
    insertText: ".rh 1d100 ",
    description: "暗骰（仅自己与守秘人可见结果）",
    badge: "暗骰",
  },
  {
    id: "cmd-ra",
    label: ".ra 技能名",
    insertText: ".ra ",
    description: "进行属性或技能检定（自动读取角色卡数值）",
    badge: "检定",
  },
  {
    id: "cmd-sc",
    label: ".sc 1/1d6",
    insertText: ".sc 1/1d6",
    description: "理智检定（格式：成功损失/失败损失）",
    badge: "理智",
  },
  {
    id: "cmd-st",
    label: ".st hp-1",
    insertText: ".st ",
    description: "快速修改角色属性（如 .st hp-2 san-3）",
    badge: "状态",
  },
  {
    id: "cmd-help",
    label: ".help",
    insertText: ".help",
    description: "查看全部跑团点命令说明",
    badge: "帮助",
  },
];

const CORE_ATTRIBUTE_HINTS: Array<{
  key: keyof Pick<
    Character,
    "str" | "con" | "siz" | "dex" | "app" | "int" | "pow" | "edu" | "luck"
  >;
  name: string;
}> = [
  { key: "luck", name: "幸运" },
  { key: "int", name: "灵感" },
  { key: "pow", name: "意志" },
  { key: "str", name: "力量" },
  { key: "dex", name: "敏捷" },
  { key: "con", name: "体质" },
  { key: "edu", name: "教育" },
  { key: "app", name: "外貌" },
  { key: "siz", name: "体型" },
];

export function getDotCommandHints(
  rawInput: string,
  character?: Character | null,
  limit = 6
): DotCommandHint[] {
  if (!rawInput.startsWith(".") && !rawInput.startsWith("。")) {
    return [];
  }

  // Only show hints for single-line command input
  if (rawInput.includes("\n")) {
    return [];
  }

  const body = rawInput.slice(1);
  const trimmed = body.trimStart();

  // Mode 1: `.ra <skillQuery>` -> suggest character skills & attributes
  const raMatch = trimmed.match(/^ra(?:\s+(.*))?$/i);
  if (raMatch && (trimmed.length > 2 || /\s$/.test(body))) {
    const query = (raMatch[1] || "").trim().toLowerCase();
    if (!character) {
      return [
        {
          id: "ra-manual",
          label: ".ra 50",
          insertText: ".ra 50",
          description: "未选中调查员，可直接指定目标值进行检定",
          badge: "检定",
        },
      ];
    }

    const skillCandidates: DotCommandHint[] = Object.entries(
      character.skills || {}
    )
      .filter(([name, value]) => Boolean(name.trim()) && Number.isFinite(value))
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({
        id: `skill-${name}`,
        label: `.ra ${name}`,
        insertText: `.ra ${name}`,
        description: `技能检定（目标 ${value}）`,
        badge: `${value}`,
      }));

    const attrCandidates: DotCommandHint[] = CORE_ATTRIBUTE_HINTS.map(
      ({ key, name }) => ({
        id: `attr-${key}`,
        label: `.ra ${name}`,
        insertText: `.ra ${name}`,
        description: `属性检定（目标 ${character[key]}）`,
        badge: `${character[key]}`,
      })
    );

    const combined = [...skillCandidates, ...attrCandidates];
    const filtered = query
      ? combined.filter((item) => item.label.toLowerCase().includes(query))
      : combined;

    return filtered.slice(0, limit);
  }

  // Mode 2: base command prefix match
  const token = trimmed.split(/\s+/)[0]?.toLowerCase() || "";
  if (trimmed.includes(" ") && token !== "ra") {
    return [];
  }

  return BASE_COMMAND_HINTS.filter((item) => {
    const cmdName = item.label.slice(1).split(/\s+/)[0].toLowerCase();
    return !token || cmdName.startsWith(token);
  }).slice(0, limit);
}
