import { Character } from "../types";

export const STAT_ALIAS_MAP: Record<string, string> = {
  力量: "str",
  str: "str",
  体质: "con",
  con: "con",
  体型: "siz",
  siz: "siz",
  敏捷: "dex",
  dex: "dex",
  外貌: "app",
  app: "app",
  智力: "int",
  int: "int",
  意志: "pow",
  pow: "pow",
  教育: "edu",
  edu: "edu",
  幸运: "luck",
  luck: "luck",
  hp: "hp",
  HP: "hp",
  san: "san",
  SAN: "san",
  mp: "mp",
  MP: "mp",
  db: "db",
  DB: "db",
  伤害加值: "db",
  build: "build",
  Build: "build",
  体格: "build",
};

const NUMERIC_STAT_KEYS = new Set([
  "str",
  "con",
  "siz",
  "dex",
  "app",
  "int",
  "pow",
  "edu",
  "luck",
  "hp",
  "san",
  "mp",
  "build",
]);

const MAX_DICE_PER_TERM = 100;
const MAX_DIE_SIDES = 10000;
const MAX_TOTAL_DICE_ROLLS = 500;
const MAX_EXPRESSION_LENGTH = 256;

export function resolveStatAlias(stat: string) {
  return STAT_ALIAS_MAP[stat] || stat;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function resolveCharacterToken(match: string, char: Character | undefined) {
  const key = resolveStatAlias(match);
  if (!char) return "0";

  if (key === "db") {
    const rawDb = char.db ?? char.stats?.db;
    if (typeof rawDb === "string" && rawDb.trim()) {
      return `(${rawDb.trim().toLowerCase()})`;
    }
    if (typeof rawDb === "number" && Number.isFinite(rawDb)) {
      return String(rawDb);
    }
    return "0";
  }

  if (NUMERIC_STAT_KEYS.has(key)) {
    const direct = (char as unknown as Record<string, unknown>)[key];
    if (typeof direct === "number" && Number.isFinite(direct)) {
      return String(direct);
    }
    const nested = char.stats?.[key];
    if (typeof nested === "number" && Number.isFinite(nested)) {
      return String(nested);
    }
  }

  if (char.skills && Object.prototype.hasOwnProperty.call(char.skills, match)) {
    const skillVal = char.skills[match];
    if (typeof skillVal === "number" && Number.isFinite(skillVal)) {
      return String(skillVal);
    }
  }

  return "0";
}

type ArithmeticToken =
  | { type: "number"; value: number }
  | { type: "op"; value: "+" | "-" | "*" | "/" }
  | { type: "lparen" }
  | { type: "rparen" };

function tokenizeArithmetic(expr: string): ArithmeticToken[] | null {
  const tokens: ArithmeticToken[] = [];
  let index = 0;

  while (index < expr.length) {
    const ch = expr[index];
    if (ch === " " || ch === "\t") {
      index += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      index += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      index += 1;
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/") {
      tokens.push({ type: "op", value: ch });
      index += 1;
      continue;
    }
    if ((ch >= "0" && ch <= "9") || ch === ".") {
      let end = index;
      let dotCount = 0;
      while (end < expr.length) {
        const c = expr[end];
        if (c === ".") {
          dotCount += 1;
          if (dotCount > 1) return null;
          end += 1;
        } else if (c >= "0" && c <= "9") {
          end += 1;
        } else {
          break;
        }
      }
      const numText = expr.slice(index, end);
      if (numText === ".") return null;
      const value = Number(numText);
      if (!Number.isFinite(value)) return null;
      tokens.push({ type: "number", value });
      index = end;
      continue;
    }
    return null;
  }

  return tokens;
}

/**
 * CSP-safe recursive descent arithmetic evaluator (zero eval / new Function).
 * Grammar:
 *   Expr    := Term ( ('+' | '-') Term )*
 *   Term    := Unary ( ('*' | '/') Unary )*
 *   Unary   := ('+' | '-') Unary | Primary
 *   Primary := NUMBER | '(' Expr ')'
 */
function evaluateArithmeticTokens(tokens: ArithmeticToken[]): number | null {
  if (tokens.length === 0) return null;
  let pos = 0;

  const parsePrimary = (): number | null => {
    const tok = tokens[pos];
    if (!tok) return null;

    if (tok.type === "number") {
      pos += 1;
      return tok.value;
    }
    if (tok.type === "lparen") {
      pos += 1;
      const inner = parseExpr();
      if (inner === null) return null;
      const close = tokens[pos];
      if (!close || close.type !== "rparen") return null;
      pos += 1;
      return inner;
    }
    return null;
  };

  const parseUnary = (): number | null => {
    const tok = tokens[pos];
    if (tok && tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
      pos += 1;
      const operand = parseUnary();
      if (operand === null) return null;
      return tok.value === "-" ? -operand : operand;
    }
    return parsePrimary();
  };

  const parseTerm = (): number | null => {
    let left = parseUnary();
    if (left === null) return null;

    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (!tok || tok.type !== "op" || (tok.value !== "*" && tok.value !== "/")) {
        break;
      }
      pos += 1;
      const right = parseUnary();
      if (right === null) return null;
      if (tok.value === "/") {
        if (right === 0) return null;
        left /= right;
      } else {
        left *= right;
      }
      if (!Number.isFinite(left)) return null;
    }
    return left;
  };

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;

    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (!tok || tok.type !== "op" || (tok.value !== "+" && tok.value !== "-")) {
        break;
      }
      pos += 1;
      const right = parseTerm();
      if (right === null) return null;
      left = tok.value === "+" ? left + right : left - right;
      if (!Number.isFinite(left)) return null;
    }
    return left;
  };

  const result = parseExpr();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}

export function evaluateDiceExpression(
  expression: string,
  char: Character | undefined
): { total: number; details: string[] } {
  if (!expression || expression.length > MAX_EXPRESSION_LENGTH) {
    return { total: 0, details: ["表达式错误"] };
  }

  let evalString = expression.trim().toLowerCase();
  const detailsParts: string[] = [];

  // Replace exact skill names containing parentheses/symbols first (longest match first)
  if (char?.skills) {
    const complexSkills = Object.entries(char.skills)
      .filter(
        ([name, value]) =>
          /[^a-z\u4e00-\u9fa5]/i.test(name) &&
          typeof value === "number" &&
          Number.isFinite(value)
      )
      .sort((a, b) => b[0].length - a[0].length);

    for (const [skillName, skillValue] of complexSkills) {
      const pattern = new RegExp(escapeRegExp(skillName.toLowerCase()), "g");
      evalString = evalString.replace(pattern, String(skillValue));
    }
  }

  // Reject any unexpected characters early (e.g. `;`, `alert(1)` with unknown identifiers)
  if (/[^a-z0-9\u4e00-\u9fa5\s+\-*/().]/i.test(evalString)) {
    return { total: 0, details: ["表达式错误"] };
  }

  evalString = evalString.replace(/[a-z\u4e00-\u9fa5]+/g, (match) => {
    if (match === "d") return "d";
    return resolveCharacterToken(match, char);
  });

  let totalRollsUsed = 0;
  let diceError = false;

  evalString = evalString.replace(/(\d*)d(\d+)/g, (_, p1, p2) => {
    const count = p1 ? parseInt(p1, 10) : 1;
    const sides = parseInt(p2, 10);

    if (
      !Number.isInteger(count) ||
      !Number.isInteger(sides) ||
      count < 1 ||
      count > MAX_DICE_PER_TERM ||
      sides < 1 ||
      sides > MAX_DIE_SIDES ||
      totalRollsUsed + count > MAX_TOTAL_DICE_ROLLS
    ) {
      diceError = true;
      return "0";
    }

    totalRollsUsed += count;
    let total = 0;
    const rolls: number[] = [];

    for (let i = 0; i < count; i += 1) {
      const roll = Math.floor(Math.random() * sides) + 1;
      total += roll;
      rolls.push(roll);
    }

    detailsParts.push(`${count}d${sides}[${rolls.join(",")}]`);
    return String(total);
  });

  if (diceError) {
    return { total: 0, details: ["表达式错误"] };
  }

  const tokens = tokenizeArithmetic(evalString);
  if (!tokens) {
    return { total: 0, details: ["表达式错误"] };
  }

  const evaluated = evaluateArithmeticTokens(tokens);
  if (evaluated === null) {
    return { total: 0, details: ["表达式错误"] };
  }

  const rounded = Math.round(evaluated * 100) / 100;
  return { total: rounded, details: detailsParts };
}
