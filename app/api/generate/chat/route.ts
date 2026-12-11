import { longformPlanClipSeconds, snapLongformPlanTarget } from "@/lib/generate-longform";
import { parseScenePlan } from "@/lib/generate-scene-plan";
import { scenePlannerRequest } from "@/lib/generate-scene-planner";
import { requireGenerateAdmin } from "@/lib/generate-auth";
import { NextRequest } from "next/server";
import {
  DIRECTOR_SYSTEM_PROMPT,
  directorUserPayload,
  isBlockedStudioRequest,
  parseDirectorResponse,
  type GenerateMode,
} from "@/lib/generate-director";
import {
  QwenVllmConfigError,
  QwenVllmHttpError,
  isQwenConfigured,
  qwenChatCompletion,
  qwenPublicStatus,
} from "@/lib/qwen-vllm";

const MAX_USER_CHARS = 4000;
export const maxDuration = 120;
const MAX_BOX_CHARS = 8000;
const MAX_HISTORY = 16;
const MODES = new Set<GenerateMode>(["t2i", "t2v", "i2v", "v2v", "motion", "motion2", "cinema"]);

const RATE = new Map<string, { count: number; reset: number }>();
const MAX_PER_MIN = 20;

function allow(ip: string): boolean {
  const now = Date.now();
  const e = RATE.get(ip);
  if (!e || now > e.reset) {
    RATE.set(ip, { count: 1, reset: now + 60_000 });
    return true;
  }
  if (e.count >= MAX_PER_MIN) return false;
  e.count++;
  return true;
}

/** GET /api/generate/chat — public status (no URL, no keys). */
export async function GET() {
  return Response.json(qwenPublicStatus());
}

/**
 * POST /api/generate/chat — director turn against Qwen 3.8 on Spark vLLM.
 *
 * Body: { message, history?, inference?, description?, mode? }
 * Returns: { reply, inference, description, refused, model }
 */
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  if (!allow(ip)) {
    return Response.json({ error: "Too many messages. Please wait a moment." }, { status: 429 });
  }

  let body: {
    scenePlan?: boolean;
    videoModel?: string;
    beatSeconds?: number;
    provider?: string;
    targetSeconds?: number;
    message?: unknown;
    history?: unknown;
    inference?: unknown;
    description?: unknown;
    mode?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message : "";
  if (!message.trim() || message.length > MAX_USER_CHARS) {
    return Response.json({ error: `Message required, max ${MAX_USER_CHARS} chars.` }, { status: 400 });
  }

  const inference = typeof body.inference === "string" ? body.inference.slice(0, MAX_BOX_CHARS) : "";
  const description = typeof body.description === "string" ? body.description.slice(0, MAX_BOX_CHARS) : "";
  const mode = MODES.has(body.mode as GenerateMode) ? (body.mode as GenerateMode) : "t2i";

  const safety = isBlockedStudioRequest(`${message}\n${inference}\n${description}`);
  if (safety.blocked) {
    return Response.json({
      reply: safety.reason,
      inference: "",
      description: "",
      refused: true,
    });
  }

  if (!isQwenConfigured()) {
    return Response.json(
      {
        error:
          "Qwen 3.8 is not pointed at Spark. Set QWEN_VLLM_BASE_URL (and QWEN_VLLM_MODEL) — see docs/generate-qwen-vllm.md",
        configured: false,
      },
      { status: 503 },
    );
  }

  const history = Array.isArray(body.history) ? body.history : [];
  const prior = history
    .slice(-MAX_HISTORY)
    .filter(
      (m): m is { role: "user" | "assistant"; content: string } =>
        !!m &&
        typeof m === "object" &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string",
    )
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_USER_CHARS) }));

  if (body.scenePlan) {
    const gate = await requireGenerateAdmin();
    if (!gate.ok) return gate.response;
    const rawTarget = Number(body.targetSeconds);
    if (!Number.isFinite(rawTarget) || rawTarget < 5 || rawTarget > 1200) return Response.json({error:"Target must be 5–1200 seconds."},{status:400});
    const ltx = body.provider === "spark" && body.videoModel === "ltx-2.5-distilled";
    const clipSeconds = longformPlanClipSeconds({ provider: body.provider, videoModel: body.videoModel, beatSeconds: body.beatSeconds }) || 5;
    const target = clipSeconds > 1 && (body.provider === "modal" || body.provider === "spark")
      ? snapLongformPlanTarget(rawTarget, clipSeconds)
      : Math.round(rawTarget);
    if (!Number.isInteger(target) || target < 5 || target > 1200) return Response.json({error:"Target must be 5–1200 seconds."},{status:400});
    if (Math.ceil(target/clipSeconds)>120) return Response.json({error:"Use at most 120 scenes per project."},{status:400});
    const modal = body.provider === "modal" || body.provider === "spark";
    const renderer = body.provider === "spark" ? "Spark" : "Modal";
    let stage = "request";
    try {
      const request = scenePlannerRequest({target,fixedSeconds:modal ? clipSeconds : undefined,renderer:`${renderer} ${ltx ? "LTX-2.5" : "Wan"}`,ltx,message,inference,history:prior});
      const result = await qwenChatCompletion(request.messages,{responseFormat:request.responseFormat});
      if (result.finishReason === "length") return Response.json({error:"The plan exceeded the planner’s response limit. Draft fewer scenes at a time. Your current scenes are unchanged."},{status:422});
      stage = "validation";
      const plan = parseScenePlan(JSON.parse(result.text.replace(/^```(?:json)?\s*|\s*```$/g,"")),target);
      if (modal && plan.scenes.some(scene => scene.seconds !== clipSeconds)) throw new Error(`${renderer} scenes must be ${clipSeconds} seconds.`);
      if (isBlockedStudioRequest(plan.scenes.map(s=>s.prompt).join("\n")).blocked) return Response.json({error:"The proposed plan cannot be used."},{status:400});
      return Response.json({scenePlan:plan,model:result.model,targetSeconds:target});
    } catch (error) {
      // Record failure class and settings only; never log the private brief or model output.
      console.warn("[generate-scene-planner]",{stage,target,clipSeconds,renderer,errorType:error instanceof Error ? error.name : "unknown",upstreamStatus:error instanceof QwenVllmHttpError ? error.status : undefined});
      if (error instanceof QwenVllmConfigError) return Response.json({error:"The scene planner is not configured. Your current scenes are unchanged."},{status:503});
      if (stage === "request") return Response.json({error:error instanceof Error && error.name === "TimeoutError" ? "The scene planner took too long to respond. Try a shorter plan. Your current scenes are unchanged." : "The planner’s model could not complete the request. Please try again. Your current scenes are unchanged."},{status:502});
      return Response.json({error:"The planner returned an incomplete scene plan. Your current scenes are unchanged; try drafting again."},{status:422});
    }
  }
  try {
    const result = await qwenChatCompletion([
      { role: "system", content: DIRECTOR_SYSTEM_PROMPT },
      ...prior,
      {
        role: "user",
        content: directorUserPayload({ message, inference, description, mode }),
      },
    ]);
    const patch = parseDirectorResponse(result.text);
    const nextSafety = isBlockedStudioRequest(`${patch.inference}\n${patch.description}`);
    if (nextSafety.blocked) {
      return Response.json({
        reply: nextSafety.reason,
        inference: "",
        description: "",
        refused: true,
        model: result.model,
      });
    }
    return Response.json({
      reply: patch.reply,
      inference: patch.inference,
      description: patch.description,
      refused: patch.refused,
      model: result.model,
    });
  } catch (err) {
    if (err instanceof QwenVllmConfigError) {
      return Response.json({ error: err.message, configured: false }, { status: 503 });
    }
    console.error("[generate-chat]", err);
    return Response.json({ error: "Qwen 3.8 on Spark is temporarily unavailable." }, { status: 502 });
  }
}
