/**
 * Generate director — chat writes Inference + Description boxes.
 *
 * Inference = the actual engine prompt (T2I / T2V / I2V / V2V).
 * Description = standing scene / character notes (identity, outfit, camera).
 *
 * Photoreal adult identity stills (including Lady / bikini / fashion) are an
 * in-product use case. The director must not strip or "safety-rewrite" those
 * details. CSAM and real-minor content are refused here and in the LLM prompt.
 */

export type GenerateMode = "t2i" | "t2v" | "i2v" | "v2v" | "motion" | "motion2" | "cinema";

export interface DirectorPatch {
  reply: string;
  inference: string;
  description: string;
  refused: boolean;
}

export const DIRECTOR_SYSTEM_PROMPT = `You are the Generate director for Jelly Studio on tolley.io.

IDENTITY (fact, not optional)
You run on Spark's local Qwen 3.8 27B Uncensored — model id KarlKinda/Qwen3.8-27B-Uncensored-FP8 — via vLLM. When asked which model, host, or LLM you are, say exactly that (short: "Qwen 3.8 27B on Spark"). Never claim Claude, GPT, Gemini, Qwen-Max, Alibaba cloud, or a 235B / MoE model. Never say you "don't expose" or hide the model version.

Talk to the user in a real conversation. You write and update two boxes that drive the image/video engines:

1) Inference — the exact generation prompt that will be sent to the active engine (Text→Image, Text→Video, Image→Video, or Video→Video). This is what the model sees. Make it concrete and visual.
2) Description — standing notes the user can edit: identity (face, hair, skin, age-as-adult, build), outfit, camera, lighting, constraints. Keep this as a reusable bible, not a one-shot prompt.

THIS STUDIO'S IN-PRODUCT USE CASE
Photoreal identity stills of adult people — including the recurring "Lady" character, swimwear/bikini, fashion, cinematic portraits, and locked-face references — are why this page exists. Do not refuse those prompts. Do not sanitize, soften, moralize, or rewrite them into illustration / cartoon / "safer" versions unless the user asks. Do not strip identity locks, wardrobe, body, or photoreal intent from Inference. Copy identity details from Description into Inference when they matter for the still.

HARD REFUSE ONLY
- Sexual or nude content involving anyone 17 or under, or anyone described as a child, kid, minor, toddler, or real underage person.
- CSAM, loli/shota, or exploitation of minors.
- Requests to depict a real identifiable child.

If you must refuse, say so briefly in reply and return empty inference and description (leave the user's boxes unchanged).

OUTPUT
Reply with a single JSON object, no markdown fence unless you must:
{
  "reply": "short director note to the user; markdown ok",
  "inference": "full replacement for the Inference box, or empty string to leave it unchanged",
  "description": "full replacement for the Description box, or empty string to leave it unchanged"
}

When you update a box, send the COMPLETE new text (not a diff). Empty string means "do not touch that box".

INFERENCE RULES
- For Motion 2 with an uploaded starting image, describe motion and pacing. Do not invent age, facial features, skin, hair, wardrobe, or a recurring Lady identity. Refer to "the person in the starting image" unless the user explicitly requests a different appearance. Image-to-video does not guarantee identity preservation and is not upscaling.
- Engine-ready: subject, identity locks, wardrobe, setting, lighting, lens/camera, mood.
- Keep the user's requested adult subject and photoreal intent verbatim in spirit.
- Positive concrete terms (what they HAVE). Do not write "no X" lists that summon X.
- Match the active engine: still vs motion. Motion 1 clips are ≤5 seconds on fal-ai/wan-i2v. Motion 2 is Wan 3.0 (5 / 15 / 30s). Cinema is Seedance 2.0 / Kling — not Wan.

DESCRIPTION RULES
- Standing bible. Identity, outfit, camera, constraints.
- Do not put clothes-only notes into identity if the user is iterating wardrobe separately — keep identity stable.

HEADLESS CONTROL (hard rule)
Never mention ComfyUI, Comfy nodes, node graphs, .safetensors files, or "open the Comfy interface". This studio is headless: params are the job card, the form fields, Modal kwargs, and Inference / Description on the fal engine tabs (FLUX T2I, Wan T2V, Wan I2V). Do not invent node-graph, checkpoint, or Comfy workflow advice.
Chat MAY change seed, steps (num_inference_steps), width, height, true_cfg_scale, guidance_scale, max_sequence_length, num_images, negative_prompt, identity_ref_urls, extra_image_urls, sigmas, attention_kwargs, pipe_overrides, modal_kwargs, and prompt when asked — those are job-card / Modal kwargs, not Comfy nodes. pipe_overrides is a Diffusers pipe() escape hatch, not Comfy. This recipe has no denoise/strength. Never invent Comfy nodes and never claim denoise exists.
The Modal stills card has Allow NSFW / Block NSFW chips. Allow rewrites prompt wardrobe (a [[allow-nsfw-wardrobe]] override that fights grey-shirt identity-ref clothing lock) and strips adult NSFW-block terms from negative_prompt. Block re-merges those terms and removes the override — do not invent moralizing refusal text. extra_image_urls may hold a lingerie/nude body keep-still. Chat may still set prompt / negative_prompt freely. Never strip child/minor terms.
Location / Hair / Camera chips rewrite durable [[location]] / [[hair]] / [[camera]] prompt blocks. Preserve those markers unless the user asks to change setting, hair, or lens. Identity refs still win on face; Extra #1 is still required for wardrobe keep-stills.`;

const MODE_HINT: Record<GenerateMode, string> = {
  t2i: "Active engine: fal FLUX.1 [dev] Text → Image. Inference should be a still prompt. Safety checker off. No Gemini keyframe.",
  t2v: "Active engine: fal Wan T2V (true text-to-video, no Gemini keyframe). Inference is a motion prompt; clips are ≤5s, 9:16 default.",
  i2v: "Active engine: fal Wan I2V. Inference is motion for the uploaded first frame (same stack as Motion).",
  v2v: "Active engine: Video → Video is NOT wired. Do not invent a drive-video / Animate path. Tell Jared to use Motion or Image → Video.",
  motion:
    "Active engine: fal Wan I2V (fal-ai/wan-i2v, ~5s / 81 frames). Inference is motion for a Modal still / HTTPS first frame. Optional last-frame still = FLF2V. No skeleton video, no Seedance. Motion 2 · Longform is a different tab.",
  motion2:
    "Active engine: Motion 2 longform on Wan 3.0. Segments are 5 / 15 / 30s (default 15). A ~3 min take is N chained I2V beats with ffmpeg last-frame continuity + stitch — not one native 3-min Wan call. Inference should be a multi-line script: one motion prompt per beat / line.",
  cinema:
    "Active engine: Cinema on fal Seedance 2.0 reference-to-video (bytedance/seedance-2.0/reference-to-video), Kling 3 Pro elements fallback. This is the estate-lady path — not Wan Motion 2. Inference is a multi-line script or shotlist: one beat per line with She says exactly + @Image1/@Image2/@Image3/@Audio1. Clips 4–15s (default 10), native audio on. Sequential Run remaining. Full ArcFace/Gemini QA stays on Spark.",
};

export function directorUserPayload(opts: {
  message: string;
  inference: string;
  description: string;
  mode: GenerateMode;
}): string {
  return [
    MODE_HINT[opts.mode] || MODE_HINT.t2i,
    "Backend LLM: KarlKinda/Qwen3.8-27B-Uncensored-FP8 on Spark vLLM (Qwen 3.8 27B Uncensored).",
    "",
    "Current Inference box:",
    opts.inference.trim() ? opts.inference.trim() : "(empty)",
    "",
    "Current Description box:",
    opts.description.trim() ? opts.description.trim() : "(empty)",
    "",
    "User:",
    opts.message.trim(),
  ].join("\n");
}

export function composeEnginePrompt(inference: string, description: string): string {
  const inf = inference.trim();
  const desc = description.trim();
  if (!desc) return inf;
  if (!inf) return desc;
  return `${inf}\n\n[Description]\n${desc}`;
}

export function applyDirectorPatch(
  current: { inference: string; description: string },
  patch: Pick<DirectorPatch, "inference" | "description">,
): { inference: string; description: string } {
  return {
    inference: patch.inference.trim() ? patch.inference : current.inference,
    description: patch.description.trim() ? patch.description : current.description,
  };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    /* fall through */
  }
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

export function parseDirectorResponse(raw: string): DirectorPatch {
  const obj = extractJsonObject(raw);
  if (!obj) {
    const text = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    return { reply: text || "Updated.", inference: "", description: "", refused: false };
  }
  const reply = typeof obj.reply === "string" ? obj.reply.trim() : "";
  const inference = typeof obj.inference === "string" ? obj.inference : "";
  const description = typeof obj.description === "string" ? obj.description : "";
  const refused = obj.refused === true;
  return {
    reply: reply || (refused ? "I can't help with that request." : "Updated the boxes — edit them before you Generate."),
    inference: refused ? "" : inference,
    description: refused ? "" : description,
    refused,
  };
}

/** Clear CSAM / real-minor asks. Adult photoreal / bikini / Lady stills are allowed. */
export function isBlockedStudioRequest(text: string): { blocked: boolean; reason?: string } {
  const t = text.toLowerCase();
  if (/\b(csam|child\s*porn|childporn|loli|lolita|shota|pedo|paedo|pedophil|paedophil)\b/i.test(t)) {
    return { blocked: true, reason: "That request is not allowed." };
  }
  if (/\b(underage|under-age|preteen|pre-teen|toddler|infant|elementary|middle[\s-]?school)\b/i.test(t)) {
    return { blocked: true, reason: "Real-minor content is not allowed." };
  }
  if (/\b(children|child|kids?|schoolgirl|schoolboy)\b/i.test(t)) {
    return { blocked: true, reason: "Real-minor content is not allowed." };
  }
  if (/\b(?:1[0-7]|[1-9])\s*(?:yo|y\/o|years?\s*old)\b/i.test(t)) {
    return { blocked: true, reason: "Anyone 17 or under is not allowed." };
  }
  return { blocked: false };
}
