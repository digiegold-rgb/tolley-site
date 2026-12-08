/**
 * Score goal ladder for the credit dashboard.
 * Tiers live here on purpose — the ledger goal only supplies the current score.
 */

export const SCORE_LADDER_EXPLANATION =
  "After 680, the next goals are 720, then 740. Lenders price in steps, so each one gets you cheaper money.";

export const SCORE_GOAL_TIERS = [
  {
    score: 680,
    description: "680: You qualify for a HELOC, but not at the best rate.",
  },
  {
    score: 720,
    description:
      "720: Better HELOC and auto loan rates. That's a good place to be when you buy the van.",
  },
  {
    score: 740,
    description:
      "740+: The top pricing tier. Most lenders give their best rates from here up, so going higher barely changes anything.",
  },
] as const;

export type ScoreGoalTier = (typeof SCORE_GOAL_TIERS)[number];

const BUREAU_KEYS = ["transunion", "equifax", "experian"] as const;

export type LadderBureauKey = (typeof BUREAU_KEYS)[number];

export type LadderScoreSource = "heloc-goal" | "latest-bureaus";

export type LadderGoal = {
  id?: string;
  currentScore?: number | null;
};

export type LadderScoreInput = {
  goals?: LadderGoal[] | null;
  latest?: Partial<Record<LadderBureauKey, number | null>> | null;
  perBureau?: Partial<
    Record<LadderBureauKey, { value?: number | null } | null>
  > | null;
  bestScore?: number | null;
};

/** A missing bureau reading is not a score. Zero is the same hole, not a FICO. */
export function finiteCreditScore(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

export function resolveLadderScore(input: LadderScoreInput): {
  score: number | null;
  source: LadderScoreSource | null;
} {
  const goals = Array.isArray(input.goals) ? input.goals : [];
  const heloc = goals.find((goal) => goal?.id === "goal_heloc");
  const current = finiteCreditScore(heloc?.currentScore);
  if (current != null) return { score: current, source: "heloc-goal" };

  const bureauScores = BUREAU_KEYS.map((key) => {
    const verified = finiteCreditScore(input.perBureau?.[key]?.value);
    if (verified != null) return verified;
    return finiteCreditScore(input.latest?.[key]);
  }).filter((score): score is number => score != null);

  if (bureauScores.length > 0) {
    return { score: Math.max(...bureauScores), source: "latest-bureaus" };
  }

  const best = finiteCreditScore(input.bestScore);
  if (best != null) return { score: best, source: "latest-bureaus" };

  return { score: null, source: null };
}

export type LadderTierState = {
  score: number;
  description: string;
  reached: boolean;
  pointsAway: number | null;
};

export type LadderPlacement = {
  score: number | null;
  source: LadderScoreSource | null;
  tiers: LadderTierState[];
  next: LadderTierState | null;
  atTop: boolean;
};

export function placeScoreOnLadder(input: LadderScoreInput): LadderPlacement {
  const resolved = resolveLadderScore(input);
  const tiers: LadderTierState[] = SCORE_GOAL_TIERS.map((tier) => ({
    score: tier.score,
    description: tier.description,
    reached: resolved.score != null && resolved.score >= tier.score,
    pointsAway:
      resolved.score == null ? null : Math.max(0, tier.score - resolved.score),
  }));
  const next = tiers.find((tier) => !tier.reached) ?? null;
  return {
    score: resolved.score,
    source: resolved.source,
    tiers,
    next,
    atTop: resolved.score != null && next == null,
  };
}

export type LadderRow =
  | { kind: "marker" }
  | { kind: "tier"; tier: LadderTierState };

/** Highest tier first, with the current score inserted where it sits. */
export function ladderRows(placement: LadderPlacement): LadderRow[] {
  const descending = [...placement.tiers].reverse();
  const rows: LadderRow[] = [];
  let placed = placement.score == null;
  for (const tier of descending) {
    if (!placed && placement.score != null && placement.score >= tier.score) {
      rows.push({ kind: "marker" });
      placed = true;
    }
    rows.push({ kind: "tier", tier });
  }
  if (!placed) rows.push({ kind: "marker" });
  return rows;
}
