/**
 * 计算角色的伤害加值 (DB) 和体格 (Build)
 * 基于 CoC 7版规则书
 *
 * 公式: STR + SIZ
 * 2 – 64: -2 (Build -2)
 * 65 – 84: -1 (Build -1)
 * 85 – 124: 0 (Build 0)
 * 125 – 164: +1D4 (Build 1)
 * 165 – 204: +1D6 (Build 2)
 * 205 – 284: +2D6 (Build 3)
 * 285 及以上: 每增加+80，DB增加+1D6，Build增加+1
 */
export function calculateDBAndBuild(
  str: number,
  siz: number
): { db: string; build: number } {
  const safeStr = Number.isFinite(str) ? Math.max(0, str) : 0;
  const safeSiz = Number.isFinite(siz) ? Math.max(0, siz) : 0;
  const total = safeStr + safeSiz;

  if (total < 65) return { db: "-2", build: -2 };
  if (total < 85) return { db: "-1", build: -1 };
  if (total < 125) return { db: "0", build: 0 };
  if (total < 165) return { db: "+1D4", build: 1 };
  if (total < 205) return { db: "+1D6", build: 2 };

  const steps = Math.floor((total - 205) / 80);
  const diceCount = 2 + steps;

  return {
    db: `+${diceCount}D6`,
    build: 3 + steps,
  };
}
