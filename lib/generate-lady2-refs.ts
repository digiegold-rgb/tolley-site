/**
 * Lady 2 cinema identity pack.
 *
 * The three stills are not in this repo. Server env points at a private
 * Spark ref or a private Blob pathname. The browser only ever sees the
 * owner-gated route. Public https URLs are rejected.
 */

import { parseSparkOutputRef } from "./generate-output";

export const LADY2_IDENTITY_SENTENCE =
  "Identity lock: estate-still face, mole only on her LEFT cheek, warm tan, no heavy freckles.";

export const LADY2_REF_SLOTS = [
  { slot: "estate-front", env: "GENERATE_LADY2_REF_ESTATE_FRONT", label: "estate front (@Image1 full body)" },
  { slot: "bust", env: "GENERATE_LADY2_REF_BUST", label: "bust (@Image2)" },
  { slot: "identity-front", env: "GENERATE_LADY2_REF_IDENTITY_FRONT", label: "identity front (@Image3)" },
] as const;

export type Lady2RefSlot = (typeof LADY2_REF_SLOTS)[number]["slot"];

export const LADY2_REF_HELP = [
  "Set GENERATE_LADY2_REF_ESTATE_FRONT, GENERATE_LADY2_REF_BUST, and GENERATE_LADY2_REF_IDENTITY_FRONT on the server.",
  "Each value is a private ref: spark:refs/… (Spark store GET /refs/… with GENERATE_SPARK_STORE_KEY) or blob:… (private Vercel Blob pathname).",
  "spark:generate-jobs/{id}/{index}.png also works for a still already in the Spark job store.",
  "Public https:// URLs are rejected. Do not commit the images under /public.",
  "See docs/generate-cinema.md.",
].join(" ");

export type Lady2RefLocation =
  | { kind: "spark-job"; jobId: string; index: number; ext: "png" | "mp4" }
  | { kind: "spark-ref"; relative: string }
  | { kind: "blob"; pathname: string };

export function lady2RefPath(slot: Lady2RefSlot): string {
  return `/api/generate/refs/lady2/${slot}`;
}

export function isLady2RefSlot(value: string): value is Lady2RefSlot {
  return LADY2_REF_SLOTS.some((row) => row.slot === value);
}

export function lady2SlotFromPath(value: string): Lady2RefSlot | null {
  let path = (value || "").trim();
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch {
      return null;
    }
  }
  const m = /^\/api\/generate\/refs\/lady2\/(estate-front|bust|identity-front)$/.exec(path);
  return m && isLady2RefSlot(m[1]) ? m[1] : null;
}

export function lady2PackImageUrls(): string[] {
  return LADY2_REF_SLOTS.map((row) => lady2RefPath(row.slot));
}

export function queueUsesLady2Refs(urls: string[]): boolean {
  const set = new Set(urls.map((u) => u.trim()));
  return LADY2_REF_SLOTS.every((row) => set.has(lady2RefPath(row.slot)));
}

function safeRefRelative(relative: string): boolean {
  if (!relative || relative.length > 180) return false;
  if (relative.split("/").some((part) => !part || part === "." || part === "..")) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(relative);
}

export function parseLady2RefLocation(raw: string): Lady2RefLocation | { error: string } {
  const value = (raw || "").trim();
  if (!value) return { error: "empty" };
  if (/^https?:\/\//i.test(value)) {
    return { error: "public or remote https URLs are not accepted" };
  }
  if (value.startsWith("blob:")) {
    const pathname = value.slice("blob:".length).replace(/^\/+/, "");
    if (!pathname || pathname.includes("..") || pathname.includes("://")) {
      return { error: "invalid blob pathname" };
    }
    return { kind: "blob", pathname };
  }
  if (value.startsWith("spark:")) {
    const rest = value.slice("spark:".length).replace(/^\/+/, "");
    const job = parseSparkOutputRef(`spark:${rest}`);
    if (job) return { kind: "spark-job", jobId: job.jobId, index: job.index, ext: job.ext };
    if (rest.startsWith("refs/")) {
      const relative = rest.slice("refs/".length);
      if (!safeRefRelative(relative)) return { error: "invalid spark refs path" };
      return { kind: "spark-ref", relative };
    }
    return { error: "spark ref must be spark:refs/… or spark:generate-jobs/{id}/{index}.png" };
  }
  return { error: "expected spark:… or blob:…" };
}

export function isLady2Location(value: Lady2RefLocation | { error: string }): value is Lady2RefLocation {
  return !("error" in value);
}

export type Lady2RefManifest = {
  configured: boolean;
  missing: string[];
  invalid: string[];
  image_urls: string[];
  still_url: string;
  identity: string;
  help: string;
};

export function lady2RefManifest(env: NodeJS.ProcessEnv = process.env): Lady2RefManifest {
  const missing: string[] = [];
  const invalid: string[] = [];
  for (const row of LADY2_REF_SLOTS) {
    const raw = (env[row.env] || "").trim();
    if (!raw) {
      missing.push(row.env);
      continue;
    }
    const parsed = parseLady2RefLocation(raw);
    if (!isLady2Location(parsed)) invalid.push(`${row.env} (${parsed.error})`);
  }
  const configured = missing.length === 0 && invalid.length === 0;
  return {
    configured,
    missing,
    invalid,
    image_urls: configured ? lady2PackImageUrls() : [],
    still_url: configured ? lady2RefPath("estate-front") : "",
    identity: LADY2_IDENTITY_SENTENCE,
    help: LADY2_REF_HELP,
  };
}

export function lady2RefLocation(
  slot: Lady2RefSlot,
  env: NodeJS.ProcessEnv = process.env,
): Lady2RefLocation | { error: string } {
  const row = LADY2_REF_SLOTS.find((item) => item.slot === slot);
  if (!row) return { error: "unknown slot" };
  const raw = (env[row.env] || "").trim();
  if (!raw) return { error: `${row.env} is not set` };
  return parseLady2RefLocation(raw);
}

export function withLady2Identity(prompt: string): string {
  if (prompt.includes("mole only on her LEFT cheek")) return prompt;
  const base = prompt.trim();
  return base ? `${base} ${LADY2_IDENTITY_SENTENCE}` : LADY2_IDENTITY_SENTENCE;
}

/** Script note skipped by plan (lines starting with #). */
export function withLady2IdentityNote(script: string): string {
  if (script.includes("mole only on her LEFT cheek")) return script;
  const note = `# ${LADY2_IDENTITY_SENTENCE}`;
  return script.trim() ? `${script.trim()}\n${note}` : note;
}

export function scriptHasLady2Identity(script: string): boolean {
  return script.includes("mole only on her LEFT cheek");
}
