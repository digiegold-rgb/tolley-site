import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ScoreGoalLadder } from "../../components/credit/ScoreGoalLadder";
import {
  SCORE_GOAL_TIERS,
  SCORE_LADDER_EXPLANATION,
  ladderRows,
  placeScoreOnLadder,
} from "./score-ladder";

const EXPLANATION =
  "After 680, the next goals are 720, then 740. Lenders price in steps, so each one gets you cheaper money.";

const TIER_COPY = [
  "680: You qualify for a HELOC, but not at the best rate.",
  "720: Better HELOC and auto loan rates. That's a good place to be when you buy the van.",
  "740+: The top pricing tier. Most lenders give their best rates from here up, so going higher barely changes anything.",
];

test("keeps the ladder copy verbatim", () => {
  assert.equal(SCORE_LADDER_EXPLANATION, EXPLANATION);
  assert.deepEqual(
    SCORE_GOAL_TIERS.map((tier) => tier.description),
    TIER_COPY
  );
  assert.deepEqual(
    SCORE_GOAL_TIERS.map((tier) => tier.score),
    [680, 720, 740]
  );
});

test("uses the HELOC goal current score ahead of a higher bureau score", () => {
  const placed = placeScoreOnLadder({
    goals: [
      { id: "goal_other", currentScore: 800 },
      { id: "goal_heloc", currentScore: 666 },
    ],
    latest: { transunion: 701, equifax: 0, experian: null },
    perBureau: {
      transunion: { value: 701 },
      equifax: { value: 0 },
      experian: { value: null },
    },
    bestScore: 701,
  });

  assert.equal(placed.score, 666);
  assert.equal(placed.source, "heloc-goal");
  assert.equal(placed.atTop, false);
  assert.equal(placed.next?.score, 680);
  assert.equal(placed.next?.pointsAway, 14);
  assert.deepEqual(
    placed.tiers.map((tier) => [tier.score, tier.reached, tier.pointsAway]),
    [
      [680, false, 14],
      [720, false, 54],
      [740, false, 74],
    ]
  );
  assert.deepEqual(
    ladderRows(placed).map((row) => (row.kind === "marker" ? "you" : row.tier.score)),
    [740, 720, 680, "you"]
  );
});

test("ignores a missing bureau stored as 0 and uses the best real bureau score", () => {
  const placed = placeScoreOnLadder({
    goals: [{ id: "goal_heloc", currentScore: null }],
    latest: { transunion: 640, equifax: 0, experian: null },
    perBureau: {
      transunion: { value: 651 },
      equifax: { value: 0 },
      experian: { value: null },
    },
    bestScore: 90,
  });

  assert.equal(placed.score, 651);
  assert.equal(placed.source, "latest-bureaus");
  assert.equal(placed.next?.pointsAway, 29);
});

test("a zero HELOC current score is not a score", () => {
  const placed = placeScoreOnLadder({
    goals: [{ id: "goal_heloc", currentScore: 0 }],
    latest: { transunion: 645, equifax: 0 },
    bestScore: 0,
  });
  assert.equal(placed.score, 645);
  assert.equal(placed.source, "latest-bureaus");
});

test("falls back to bestScore when no bureau reading is present", () => {
  const placed = placeScoreOnLadder({
    goals: [],
    latest: { transunion: null, equifax: null, experian: null },
    bestScore: 670,
  });
  assert.equal(placed.score, 670);
  assert.equal(placed.source, "latest-bureaus");
});

test("places the marker between the rungs it has cleared and the next one", () => {
  const between = placeScoreOnLadder({
    goals: [{ id: "goal_heloc", currentScore: 700 }],
  });
  assert.deepEqual(
    ladderRows(between).map((row) => (row.kind === "marker" ? "you" : row.tier.score)),
    [740, 720, "you", 680]
  );

  const onBetterRates = placeScoreOnLadder({
    goals: [{ id: "goal_heloc", currentScore: 720 }],
  });
  assert.equal(onBetterRates.next?.score, 740);
  assert.equal(onBetterRates.next?.pointsAway, 20);
  assert.deepEqual(
    ladderRows(onBetterRates).map((row) => (row.kind === "marker" ? "you" : row.tier.score)),
    [740, "you", 720, 680]
  );

  const top = placeScoreOnLadder({
    goals: [{ id: "goal_heloc", currentScore: 740 }],
  });
  assert.equal(top.atTop, true);
  assert.equal(top.next, null);
  assert.deepEqual(
    ladderRows(top).map((row) => (row.kind === "marker" ? "you" : row.tier.score)),
    ["you", 740, 720, 680]
  );
});

function visibleText(html: string): string {
  return html
    .replace(/&#x27;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

test("renders the verbatim ladder and where 666 sits", () => {
  const html = renderToStaticMarkup(
    React.createElement(ScoreGoalLadder, {
      goals: [{ id: "goal_heloc", currentScore: 666 }],
      latest: { transunion: 666, equifax: 0 },
      bestScore: 666,
    })
  );
  const text = visibleText(html);

  assert.ok(text.includes(EXPLANATION));
  for (const line of TIER_COPY) {
    assert.ok(text.includes(line), line);
  }
  assert.match(text, /666 — you are here/);
  assert.match(text, /\+14 pts to 680/);
  assert.match(text, /14 pts to go/);
  assert.match(text, /54 pts to go/);
  assert.match(text, /74 pts to go/);
  assert.ok(text.indexOf(TIER_COPY[2]) < text.indexOf(TIER_COPY[1]));
  assert.ok(text.indexOf(TIER_COPY[1]) < text.indexOf(TIER_COPY[0]));
  assert.ok(text.indexOf(TIER_COPY[0]) < text.indexOf("you are here"));
  assert.match(html, /flex-col/);
  assert.match(html, /sm:flex-row/);
  assert.doesNotMatch(text, /HELOC qualifies/);
  assert.doesNotMatch(text, /better HELOC and auto rates/);
});
