import { recordLeadCustomer } from "@/lib/customer-history/store";
import { normalizeAttribution } from "@/lib/discovery-attribution";
import { NextResponse, after } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSubsite } from "@/lib/subsites";
import { validateActionFields } from "@/lib/agent-manifest";
import { enqueueLeadNotifications, deliverLeadNotifications } from "@/lib/lead-notification-outbox";
import { rateLimitByIp } from "@/lib/rate-limit";
import crypto from "node:crypto";
import { enroll } from "@/lib/acquisition/store";
import { preferencesSchema, validAcquisitionEmail } from "@/lib/acquisition/policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/lead/action
 *
 * Transactional submission. Body:
 *   {
 *     subsite: string,
 *     action: string,                           // verb declared in manifest
 *     contact: { email?, name?, phone? },       // at least one required
 *     fields: Record<string, unknown>           // structured per manifest
 *   }
 *
 * Returns:
 *   { receiptToken, statusUrl, status: "new" }
 *
 * Public, unauthenticated. Validates fields against the manifest's action spec.
 */
export async function POST(req: Request) {
  // Public + fires Discord webhook + SMTP email per hit — throttle hard.
  const limited = await rateLimitByIp(req, "lead:action", 5, 600);
  if (limited) return limited;

  let body: {
    requestId?: string;
    sessionId?: string;
    attribution?: unknown;
    subsite?: string;
    action?: string;
    contact?: { email?: string; name?: string; phone?: string };
    fields?: Record<string, unknown>;
  } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const subsite = (body.subsite || "").trim();
  const action = (body.action || "").trim();
  const contact = body.contact ?? {};
  const fields = body.fields ?? {};

  const m = getSubsite(subsite);
  if (!m) return NextResponse.json({ error: "Unknown subsite" }, { status: 404 });

  const verb = m.actions.find((a) => a.verb === action);
  if (!verb) {
    return NextResponse.json(
      {
        error: `Subsite '${subsite}' has no action '${action}'`,
        availableActions: m.actions.map((a) => a.verb),
      },
      { status: 400 },
    );
  }

  if (!contact.email && !contact.phone) {
    return NextResponse.json(
      { error: "contact.email or contact.phone required" },
      { status: 400 },
    );
  }
  if (contact.email && !contact.email.includes("@")) {
    return NextResponse.json({ error: "Invalid contact.email" }, { status: 400 });
  }

  const fieldError = validateActionFields(verb, fields);
  if (fieldError) {
    return NextResponse.json(
      { error: fieldError, expected: verb.fields },
      { status: 400 },
    );
  }

  const acquisition = process.env.HOUSING_ACQUISITION_ENABLED === "1" && ((subsite === "housing" && action === "ask_about_my_home") || (subsite === "homes" && action === "request_realtor_consult"));
  if (acquisition && contact.email && !validAcquisitionEmail(contact.email.trim())) return NextResponse.json({ error: "Enter one valid email address." }, { status: 400 });
  const preferences = acquisition ? preferencesSchema.safeParse(fields.acquisition ?? {}) : null;
  if (preferences && !preferences.success) return NextResponse.json({ error: "Check your contact and property preferences." }, { status: 400 });

  const normalizedContact = {
    email: contact.email?.trim().toLowerCase() || null,
    phone: contact.phone?.trim() || null, name: contact.name?.trim() || null,
  };
  const requestKey = typeof body.requestId === "string" && /^[a-zA-Z0-9-]{16,80}$/.test(body.requestId)
    ? crypto.createHash("sha256").update(JSON.stringify([body.requestId, subsite, action, normalizedContact, fields])).digest("hex")
    : null;
  const row = await prisma.$transaction(async tx => {
    if (requestKey) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${requestKey}))`;
    const create = { receiptToken: crypto.randomBytes(16).toString("base64url"), subsite, action,
      ...normalizedContact, requestKey, attribution: normalizeAttribution(body.attribution), structured: fields as Prisma.InputJsonValue };
    const lead = requestKey
      ? await tx.leadAction.upsert({ where: { requestKey }, create, update: {} })
      : await tx.leadAction.create({ data: create });
    await recordLeadCustomer(tx, "action", lead, { sessionId: body.sessionId || (body.attribution as { sessionId?: unknown } | undefined)?.sessionId });
    await enqueueLeadNotifications(tx, "action", lead.id, {
      subsite, action, ...normalizedContact, fields, receiptToken: lead.receiptToken,
    });
    if (acquisition && preferences?.success) await enroll(tx, lead, preferences.data);
    return lead;
  });
  after(() => deliverLeadNotifications(row.id));

  return NextResponse.json({
    receiptToken: row.receiptToken,
    status: row.status,
    statusUrl: `https://www.tolley.io/api/lead/${row.receiptToken}`,
    createdAt: row.createdAt.toISOString(),
    next: "Poll the statusUrl for updates. Status progresses: new → acknowledged → contacted → quoted → won|lost.",
  });
}
