import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { assertTouchAllowed, event, transaction } from "./store";
import { PipelineError, touchHash } from "./policy";

export async function startApprovedCall(touchId: string, actor: string, dialOwner: (claim: string) => Promise<string>) {
  const claim = randomUUID();
  await transaction(async tx => {
    const t = await tx.pipelineTouch.findUnique({ where: { id: touchId }, include: { pipeline: true } });
    if (!t || t.channel !== "call" || t.status !== "approved" || !t.approvedBy || t.contentHash !== touchHash(t)) throw new PipelineError("An unchanged approved call script is required");
    await assertTouchAllowed(tx, t.pipeline, t);
    await tx.pipelineTouch.update({ where: { id: t.id }, data: { status: "calling_owner", claimToken: claim, claimedAt: new Date() } });
    await event(tx, t.pipeline, actor, "call_owner_leg_claimed", { touchId });
  });
  try {
    const providerRef = await dialOwner(claim);
    await prisma.pipelineTouch.update({ where: { id: touchId }, data: { providerRef } });
    return { ok: true, providerRef, message: "Answer your phone to connect the approved call. Follow the approved script." };
  } catch {
    await prisma.pipelineTouch.update({ where: { id: touchId }, data: { status: "delivery_unknown", failure: "Call initiation is uncertain. Reconcile with the provider; do not retry automatically." } });
    throw new PipelineError("Call initiation is uncertain; automatic retry is blocked", 502);
  }
}
export async function claimApprovedBridge(claim: string, providerRef: string) {
  return transaction(async tx => {
    const t = await tx.pipelineTouch.findUnique({ where: { claimToken: claim }, include: { pipeline: true } });
    if (!t || t.status !== "calling_owner" || t.channel !== "call" || t.providerRef !== providerRef || !t.approvedBy || t.contentHash !== touchHash(t) || !t.claimedAt || Date.now() - t.claimedAt.getTime() > 15 * 60000) throw new PipelineError("Call claim is invalid, expired, or already used", 403);
    await assertTouchAllowed(tx, t.pipeline, t);
    await tx.pipelineTouch.update({ where: { id: t.id }, data: { status: "dialing" } });
    await event(tx, t.pipeline, "system:approved-call", "call_bridge_authorized", { touchId: t.id, providerRef });
    return t.recipient;
  });
}
export async function recordCallOutcome(claim: string, providerRef: string, status: string, ownerLeg = false) {
  return transaction(async tx => {
    const t = await tx.pipelineTouch.findUnique({ where: { claimToken: claim }, include: { pipeline: true } });
    if (!t || t.providerRef !== providerRef || t.channel !== "call") throw new PipelineError("Unknown call", 403);
    if (!["calling_owner", "dialing"].includes(t.status)) return;
    // Parent-leg completion does not prove the contact answered. Child Dial result is authoritative.
    if (ownerLeg && t.status === "dialing") return;
    const connected = !ownerLeg && t.status === "dialing" && status === "completed";
    if (!["completed", "no-answer", "busy", "failed", "canceled"].includes(status)) return;
    await tx.pipelineTouch.update({ where: { id: t.id }, data: { status: connected ? "sent" : "call_not_connected", sentAt: connected ? new Date() : null, failure: connected ? null : `Call not connected: ${status}. A new reviewed draft is required to call again.` } });
    await event(tx, t.pipeline, "system:approved-call", "call_result_recorded", { touchId: t.id, providerRef, providerStatus: status, connected, humanConversationConfirmed: false });
  });
}
