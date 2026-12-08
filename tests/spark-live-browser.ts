import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import { chromium, type BrowserContext } from "playwright";
import { enrollmentKey, MFA_COOKIE, signMfaProof } from "../lib/auth/mfa-proof";
import { buildWsToken } from "../lib/vater/workspace-token";

const base = "http://localhost:3059";
assert.equal(process.env.DATABASE_URL, "postgresql://postgres@127.0.0.1:55476/spark_live_20261208");
assert.equal(process.env.AUTH_SECRET, "navigation-test-only");
const db = new PrismaClient();

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const owner = await db.user.upsert({ where: { email: "navigation-owner@example.test" }, create: { email: "navigation-owner@example.test" }, update: {} });
    const other = await db.user.upsert({ where: { email: "spark-customer@example.test" }, create: { email: "spark-customer@example.test" }, update: {} });
    const ownerSub = await db.leadSubscriber.upsert({ where: { userId: owner.id }, create: { userId: owner.id, onboarded: true, farmZips: [], farmCities: [], specialties: [] }, update: {} });
    const otherSub = await db.leadSubscriber.upsert({ where: { userId: other.id }, create: { userId: other.id, onboarded: true, farmZips: [], farmCities: [], specialties: [] }, update: {} });
    const tab = await db.user.create({ data: { name: "Spark test Studio tab" } });
    await db.vaterWorkspace.create({ data: { ownerUserId: owner.id, userId: tab.id, name: "Other Studio workspace" } });
    async function session(context: BrowserContext, user: typeof owner, mfa = true, studio = false) {
      const enrollment = await db.userMfa.upsert({ where: { userId: user.id }, create: { userId: user.id, totpSecret: "isolated-spark-fixture", verified: true }, update: {} });
      const sid = randomUUID(), now = Math.floor(Date.now() / 1000);
      const token = await encode({ secret: process.env.AUTH_SECRET!, salt: "authjs.session-token", token: { sub: user.id, email: user.email, authSessionId: sid, authAt: now, sv: 0, svAt: now } });
      await context.addCookies([{ name: "authjs.session-token", value: token, url: base }, ...(mfa ? [{ name: MFA_COOKIE, value: signMfaProof(user.id, sid, enrollmentKey(enrollment)), url: base }] : []), ...(studio ? [{ name: "jelly_ws", value: buildWsToken(owner.id, tab.id), url: base }] : [])]);
    }
    const now = new Date().toISOString();
    const payload = { gpu: { utilPct: 42, tempC: 51, powerW: 110 }, mem: { usedPct: 38, freeGb: 74 }, llm: { up: true, model: "Fixture local AI", running: 1, waiting: 0 }, load1: 3.1, cores: 20, secret: "private-health-canary" };
    await db.dgxHealth.upsert({ where: { id: 1 }, create: { id: 1, payload }, update: { payload, updatedAt: new Date() } });
    await db.dossierJob.deleteMany({ where: { id: { startsWith: "spark-" } } });
    for (const [id, requestedBy, status, address] of [
      ["spark-running", owner.id, "running", "1200 Example Avenue"], ["spark-queued", owner.id, "queued", "44 Sample Lane"],
      ["spark-partial", "admin", "partial", "86 Test Road"], ["spark-complete", owner.id, "complete", "310 Demo Street"],
      ["spark-other", other.id, "running", "PRIVATE OTHER CUSTOMER"],
    ]) {
      const listing = await db.listing.upsert({ where: { mlsId: id }, create: { mlsId: id, address, city: "Kansas City", status: "Expired", photoUrls: [] }, update: {} });
      await db.dossierJob.upsert({ where: { id }, create: { id, listingId: listing.id, requestedBy, status, progress: status === "running" ? 55 : 0, currentPhase: "local_plugins", currentStep: "county-assessor", stepsCompleted: ["health-check"], stepsFailed: [], stepDetails: { "health-check": { status: "success", finishedAt: now }, "county-assessor": { status: "running", startedAt: now } } }, update: { status, updatedAt: new Date() } });
    }
    for (const [id, subscriberId, name] of [["spark-inquiry", ownerSub.id, "Example Inquirer"], ["spark-other-inquiry", otherSub.id, "PRIVATE OTHER INQUIRY"]]) {
      await db.lead.upsert({ where: { id }, create: { id, ownerSubscriberId: subscriberId, ownerName: name }, update: {} });
      await db.leadIntelligenceJob.upsert({ where: { id }, create: { id, subscriberId, leadId: id, inputHash: id, input: {}, status: "running", leaseUntil: new Date(0), attempts: 3 }, update: {} });
    }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    await session(context, owner, true, true);
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(120000);
    page.setDefaultTimeout(60000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base + "/leads/tools/spark", { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Spark Live", exact: false }).waitFor();
    await page.getByRole("heading", { name: "1200 Example Avenue", exact: true }).waitFor();
    const response = await context.request.get(base + "/api/leads/spark-live");
    assert.equal(response.status(), 200);
    assert.ok(response.headers()["cache-control"].includes("no-store"));
    const data = await response.json();
    assert.equal(data.jobs.length, 5);
    assert.equal(data.jobs.find((j: { id: string }) => j.id === "spark-inquiry").lane, "attention");
    assert.equal(JSON.stringify(data).includes("PRIVATE OTHER"), false);
    assert.equal(JSON.stringify(data).includes("private-health-canary"), false);
    await page.screenshot({ path: "/tmp/spark-live-desktop.png", fullPage: true });
    await page.getByRole("button", { name: /01 1 Waiting/ }).click();
    await page.getByRole("heading", { name: "44 Sample Lane", exact: true }).waitFor();
    await page.getByRole("button", { name: "Show all", exact: true }).click();
    await page.getByRole("button", { name: "Pause viewing", exact: true }).click();
    await page.getByText("Viewing paused", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Resume updates", exact: true }).click();
    await db.dossierJob.update({ where: { id: "spark-running" }, data: { status: "complete", progress: 100, currentPhase: "done", currentStep: null, stepsCompleted: ["health-check", "county-assessor"], stepDetails: { "county-assessor": { status: "success", finishedAt: new Date().toISOString() } } } });
    await page.getByText("Research finished; owner review is next", { exact: true }).first().waitFor();
    await db.dgxHealth.update({ where: { id: 1 }, data: { updatedAt: new Date(Date.now() - 600000) } });
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByText("Heartbeat stale", { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false);
    await page.screenshot({ path: "/tmp/spark-live-mobile.png", fullPage: true });
    await page.route("**/api/leads/spark-live", route => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "fixture failure" }) }));
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Activity updates" }).waitFor();
    assert.equal(await page.getByText("Updates interrupted", { exact: true }).count(), 1);
    await page.unroute("**/api/leads/spark-live");
    await page.route("**/api/leads/spark-live", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...data, jobs: [], sources: [] }) }));
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByText("Select a lead to see its recorded checks.", { exact: true }).waitFor();
    await page.unroute("**/api/leads/spark-live");
    await page.route("**/api/leads/spark-live", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) }));
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByRole("heading", { name: "1200 Example Avenue", exact: true }).waitFor();
    await page.unroute("**/api/leads/spark-live");
    await page.route("**/api/leads/spark-live", route => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByText("Owner sign-in and MFA are required.", { exact: false }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "1200 Example Avenue", exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    for (const [who, mfa] of [[other, true], [owner, false]] as const) {
      const denied = await browser.newContext(); await session(denied, who, mfa);
      assert.equal((await denied.request.get(base + "/api/leads/spark-live")).status(), 401);
      const p = await denied.newPage(); const r = await p.goto(base + "/leads/tools/spark");
      if (mfa) assert.equal(r?.status(), 404); else assert.equal(new URL(p.url()).pathname, "/login/mfa-challenge");
      await denied.close();
    }
    const anon = await browser.newContext();
    assert.equal((await anon.request.get(base + "/api/leads/spark-live")).status(), 401);
    await anon.close();
    console.log("PASS Spark owner/MFA access, Studio isolation, tenant isolation, real recorded updates, filters, pause, stale heartbeat, API failures, logout clearing, and mobile layout");
  } finally { await browser.close(); await db.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
