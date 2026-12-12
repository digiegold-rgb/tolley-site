import { ControlNote } from "./control-note";

const ROWS = [
  ["720p · 15s", "about 12 min"],
  ["720p · 20s", "about 9 min, with Qwen off"],
  ["1080p · 10s", "about 11 min"],
  ["2K · 5s", "about 10 min"],
  ["2K · 10s", "about 23 min"],
] as const;

/** Today's Spark times. Only the options that rendered, with the notes Jared asked to keep. */
export function LtxTestResults() {
  return (
    <details className="gen-advanced gen-ltx-results">
      <summary>Test results</summary>
      <ControlNote>Opens today’s Spark times for the options that rendered.</ControlNote>
      <div className="gen-ltx-results-grid" role="table" aria-label="LTX Spark test times">
        {ROWS.map(([option, time]) => (
          <div key={option} className="gen-ltx-results-row" role="row">
            <span role="cell">{option}</span>
            <span role="cell">{time}</span>
          </div>
        ))}
      </div>
      <p className="gen-hint">2K is the sharpest by far, about twice as sharp as 1080p. 1080p at 15 and 20 seconds was no sharper than 720p, and 1080p at 20 seconds drifts after about 15 seconds. Native 4K drifted and is not offered. Big jobs pause the chat AI (Qwen) while they render.</p>
    </details>
  );
}
