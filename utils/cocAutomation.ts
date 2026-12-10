export type CheckLevel =
  | "critical"
  | "extreme"
  | "hard"
  | "regular"
  | "failure";

export function getCheckLevel(roll: number, target: number): CheckLevel {
  if (!Number.isFinite(roll) || !Number.isFinite(target) || roll < 1) {
    return "failure";
  }
  if (roll === 1 || (roll <= 5 && roll <= target)) return "critical";
  if (roll <= Math.floor(target / 5)) return "extreme";
  if (roll <= Math.floor(target / 2)) return "hard";
  if (roll <= target) return "regular";
  return "failure";
}

export function buildGrowthCheck(input: {
  skill: string;
  currentValue: number;
  roll: number;
}) {
  const improved = input.roll > input.currentValue;
  return {
    ...input,
    improved,
    message: `${input.skill} growth check rolled ${input.roll}; ${
      improved ? "eligible for improvement" : "no improvement"
    }.`,
  };
}

export function buildSanChange(input: {
  characterName: string;
  currentSan: number;
  delta: number;
}) {
  const newSan = Math.max(0, input.currentSan + input.delta);
  return {
    ...input,
    newSan,
    message: `${input.characterName} SAN ${input.currentSan} -> ${newSan}.`,
  };
}

function toPercentileOutcome(tens: number, ones: number) {
  const normalizedTens = Math.min(9, Math.max(0, Math.floor(tens)));
  const normalizedOnes = Math.min(9, Math.max(0, Math.floor(ones)));
  const combined = normalizedTens * 10 + normalizedOnes;
  return combined === 0 ? 100 : combined;
}

export function buildBonusPenaltyRoll(input: {
  tensRolls: number[];
  onesRoll: number;
  mode: "bonus" | "penalty";
}) {
  const validTens = input.tensRolls.filter((value) => Number.isFinite(value));
  const candidates = (validTens.length > 0 ? validTens : [0]).map((tens) => ({
    tens: Math.min(9, Math.max(0, Math.floor(tens))),
    total: toPercentileOutcome(tens, input.onesRoll),
  }));

  // Compare actual percentile totals (so 00 + 0 = 100 is treated as worst, not 0!)
  let chosen = candidates[0];
  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (
      input.mode === "bonus"
        ? candidate.total < chosen.total
        : candidate.total > chosen.total
    ) {
      chosen = candidate;
    }
  }

  return {
    ...input,
    selectedTens: chosen.tens,
    total: chosen.total,
  };
}

export function buildOpposedCheck(input: {
  challenger: { name: string; target: number; roll: number };
  defender: { name: string; target: number; roll: number };
}) {
  const challengerLevel = getCheckLevel(
    input.challenger.roll,
    input.challenger.target
  );
  const defenderLevel = getCheckLevel(input.defender.roll, input.defender.target);
  const rank: Record<CheckLevel, number> = {
    critical: 4,
    extreme: 3,
    hard: 2,
    regular: 1,
    failure: 0,
  };
  const challengerRank = rank[challengerLevel];
  const defenderRank = rank[defenderLevel];

  let winner: string | null;
  if (challengerRank === 0 && defenderRank === 0) {
    // Both failed: neither side wins the opposed roll
    winner = null;
  } else if (challengerRank > defenderRank) {
    winner = input.challenger.name;
  } else if (defenderRank > challengerRank) {
    winner = input.defender.name;
  } else if (input.challenger.target > input.defender.target) {
    winner = input.challenger.name;
  } else if (input.defender.target > input.challenger.target) {
    winner = input.defender.name;
  } else if (input.challenger.roll < input.defender.roll) {
    winner = input.challenger.name;
  } else if (input.defender.roll < input.challenger.roll) {
    winner = input.defender.name;
  } else {
    winner = null;
  }

  return {
    challengerLevel,
    defenderLevel,
    winner,
  };
}
