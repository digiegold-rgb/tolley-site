import {
  SCORE_LADDER_EXPLANATION,
  ladderRows,
  placeScoreOnLadder,
  type LadderScoreInput,
  type LadderTierState,
} from "@/lib/credit/score-ladder";

function tierMark(score: number): string {
  return score >= 740 ? "740+" : String(score);
}

function tierStatus(tier: LadderTierState, hasScore: boolean): string {
  if (!hasScore || tier.pointsAway == null) return "Goal";
  if (tier.reached) return "Reached";
  return `${tier.pointsAway} pts to go`;
}

export function ScoreGoalLadder(input: LadderScoreInput) {
  const placement = placeScoreOnLadder(input);
  const rows = ladderRows(placement);
  const hasScore = placement.score != null;

  return (
    <section
      aria-labelledby="score-goal-ladder-heading"
      className="rounded-2xl border border-[#00d4ff]/20 bg-[#0d1117] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h3
            id="score-goal-ladder-heading"
            className="text-[0.65rem] font-medium tracking-[0.3em] text-white/45 uppercase"
          >
            Score goal ladder
          </h3>
          <p className="mt-1 text-4xl font-black leading-none text-[#00d4ff]">
            {hasScore ? placement.score : "—"}
          </p>
          <p className="mt-1 text-xs text-white/40">
            {placement.source === "heloc-goal"
              ? "HELOC goal score"
              : placement.source === "latest-bureaus"
                ? "Best latest bureau score"
                : "No current score yet"}
          </p>
        </div>
        {placement.atTop ? (
          <span className="rounded-full bg-green-500/15 px-3 py-1 text-sm font-bold text-green-400">
            Top tier
          </span>
        ) : placement.next && placement.next.pointsAway != null ? (
          <span className="rounded-full bg-amber-500/15 px-3 py-1 text-sm font-bold text-amber-400">
            +{placement.next.pointsAway} pts to {tierMark(placement.next.score)}
          </span>
        ) : null}
      </div>

      <p className="mt-4 text-sm leading-relaxed text-white/60">
        {SCORE_LADDER_EXPLANATION}
      </p>

      <div className="relative mt-5">
        <span
          aria-hidden="true"
          className="absolute top-3 bottom-3 left-[11px] w-px bg-white/10"
        />
        <ol className="space-y-3">
        {rows.map((row) => {
          if (row.kind === "marker") {
            return (
              <li key="current-score" className="relative flex gap-3">
                <span
                  aria-hidden="true"
                  className="relative z-10 mt-0.5 h-6 w-6 shrink-0 rounded-full border-2 border-[#00d4ff] bg-[#0d1117] shadow-[0_0_12px_rgba(0,212,255,0.45)]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#00d4ff]">
                    {placement.score} — you are here
                  </p>
                  {placement.next ? (
                    <p className="mt-0.5 text-xs text-white/40">
                      Next rung is {tierMark(placement.next.score)}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs text-green-400/80">
                      At or above the top rung
                    </p>
                  )}
                </div>
              </li>
            );
          }

          const { tier } = row;
          return (
            <li key={tier.score} className="relative flex gap-3">
              <span
                aria-hidden="true"
                className={`relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[0.6rem] font-bold ${
                  tier.reached
                    ? "border-green-400/70 bg-green-500/20 text-green-300"
                    : "border-white/15 bg-[#0d1117] text-white/35"
                }`}
              >
                {tier.reached ? "✓" : ""}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <p
                  className={`min-w-0 text-sm leading-snug ${
                    tier.reached ? "text-white/80" : "text-white/70"
                  }`}
                >
                  {tier.description}
                </p>
                <p
                  className={`shrink-0 text-xs font-medium ${
                    tier.reached ? "text-green-400/80" : "text-white/40"
                  }`}
                >
                  {tierStatus(tier, hasScore)}
                </p>
              </div>
            </li>
          );
        })}
        </ol>
      </div>
    </section>
  );
}
