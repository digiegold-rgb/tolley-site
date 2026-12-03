import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { owner, body, failure, response } from "@/lib/foreclosure/http";
import { automationStatus, runAutomation } from "@/lib/foreclosure/automation";
import { previewPropstream, commitPropstream } from "@/lib/foreclosure/imports";
import { startRegistry, uploadRegistryPart, activateRegistry } from "@/lib/foreclosure/registry";
import { PipelineError } from "@/lib/foreclosure/policy";
export const runtime = "nodejs";
export const maxDuration = 120;
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("settings"), paused: z.boolean(), notifications: z.enum(["hq", "telegram"]) }).strict(),
  z.object({ action: z.literal("run") }).strict(),
  z.object({ action: z.literal("propstream_preview"), text: z.string().min(1).max(1800000), fileName: z.string().min(1).max(200) }).strict(),
  z.object({ action: z.literal("propstream_commit"), id: z.string(), rows: z.array(z.number().int().min(2)).min(1).max(2000) }).strict(),
  z.object({ action: z.literal("registry_start"), metadata: z.unknown() }).strict(),
  z.object({ action: z.literal("registry_part"), part: z.unknown() }).strict(),
  z.object({ action: z.literal("registry_activate"), id: z.string(), completeFile: z.literal(true) }).strict(),
]);
export async function GET() { try { await owner(); return response(await automationStatus()); } catch (e) { return failure(e); } }
export async function POST(request: Request) {
  try {
    const actor = await owner(request), c = action.parse(await body(request, 2000000));
    switch (c.action) {
      case "settings": {
        if (c.notifications === "telegram" && (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID)) throw new PipelineError("Owner Telegram is not configured");
        return response(await prisma.pipelineAutomationSettings.upsert({ where: { id: "owner" }, create: { id: "owner", paused: c.paused, notifications: c.notifications }, update: { paused: c.paused, notifications: c.notifications } }));
      }
      case "run": return response(await runAutomation());
      case "propstream_preview": return response(await previewPropstream(c.text, c.fileName, actor));
      case "propstream_commit": return response(await commitPropstream(c.id, actor, c.rows));
      case "registry_start": return response(await startRegistry(c.metadata, actor));
      case "registry_part": return response(await uploadRegistryPart(c.part, actor));
      case "registry_activate": return response(await activateRegistry(c.id, actor, c.completeFile));
    }
  } catch (e) { return failure(e); }
}
