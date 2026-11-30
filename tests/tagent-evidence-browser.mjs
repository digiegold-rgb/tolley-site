import { mkdir, writeFile, unlink, rmdir } from "node:fs/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const fixtureDir = new URL("../app/tagent-test-preview/", import.meta.url);
await mkdir(fixtureDir, { recursive: true });
await writeFile(
  new URL("page.tsx", fixtureDir),
  "'use client';\nimport {useEffect} from 'react';\nimport PropertyBriefing from '@/components/leads/PropertyBriefing';\nimport ResearchSettings from '@/components/leads/ResearchSettings';\nexport default function Page(){useEffect(()=>{document.documentElement.dataset.testReady=\"yes\";},[]);return <main><PropertyBriefing id=\"test\" kind=\"mls\" address=\"Test property\" result={{owners:[{name:'Example',phone:'5550100'}],financialData:{mortgageEstimate:100000}}}/><ResearchSettings initial={['MO:Jackson']}/></main>}\n",
  { flag: "wx" },
);
const browser = await chromium.launch({ headless: true });
try {
  const p = await browser.newPage();
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("PAGEERROR", e.message);
  });
  let sends = 0;
  await p.route("**/api/leads/research-evidence**", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { evidence: [] } });
    const body = route.request().postDataJSON();
    assert.equal(body.evidence.confirmed, true);
    return route.fulfill({
      json: {
        evidence: {
          ...body.evidence,
          id: "fixture",
          status: "verified record",
        },
      },
    });
  });
  await p.route("**/api/leads/research-settings", (route) =>
    route.fulfill({ status: 500, json: { error: "fixture failure" } }),
  );
  p.on("request", (r) => {
    if (/sms|send-email|sequence/.test(r.url())) sends++;
  });
  await p.goto("http://127.0.0.1:3047/tagent-test-preview", {
    waitUntil: "domcontentloaded",
    timeout: 120000,
  });
  await p.waitForFunction(
    () => document.documentElement.dataset.testReady === "yes",
    {},
    { timeout: 90000 },
  );
  await p
    .getByRole("button", { name: "Investor analysis", exact: true })
    .click();
  await p.waitForFunction(() =>
    [...document.querySelectorAll("button")].some(
      (b) =>
        b.textContent === "Investor analysis" &&
        b.getAttribute("aria-pressed") === "true",
    ),
  );
  await p.getByText("Compare financial assumptions", { exact: true }).click();
  for (const [label, value] of [
    ["Sale / resale value ($)", "300000"],
    ["Selling costs (%)", "6"],
    ["Repairs / concessions ($)", "10000"],
    ["Acquisition price ($)", "200000"],
    ["Holding / financing costs ($)", "5000"],
  ])
    await p.getByLabel(label, { exact: true }).fill(value);
  assert.ok((await p.locator("body").innerText()).includes("67,000"));
  await p.getByRole("button", { name: "Save territory" }).click();
  await p
    .getByText("Could not save. Your previous settings remain in use.")
    .waitFor();
  await p.getByText("Record verified evidence", { exact: true }).click();
  await p.getByLabel("Value", { exact: true }).fill("Example owner");
  await p.getByLabel("Specific source URL").fill("https://example.com/record");
  await p.getByLabel("Date checked").fill("2026-11-30");
  await p.getByLabel("I checked this fact").check();
  await p.getByRole("button", { name: "Save verification" }).click();
  await p.getByText("Verification saved.").waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  await p.screenshot({
    path: "/tmp/tagent-evidence-phone.png",
    fullPage: true,
  });
  assert.equal(sends, 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS views, scenario math, failed settings save, evidence confirmation, mobile layout, no outreach",
  );
  for (const path of [
    "/api/leads/research-evidence?kind=mls&id=test",
    "/api/leads/research-settings",
  ]) {
    const r = await p.request.fetch("http://127.0.0.1:3047" + path, {
      method: path.includes("settings") ? "POST" : "GET",
      data: { counties: ["MO:Jackson"] },
    });
    assert.ok([403, 404].includes(r.status()), `${path}: ${r.status()}`);
  }
  console.log("PASS anonymous API access rejected");
} finally {
  await browser.close();
  await unlink(new URL("page.tsx", fixtureDir));
  await rmdir(fixtureDir);
  await unlink(new URL("../.next/dev/types/app/tagent-test-preview/page.ts",import.meta.url)).catch(()=>{});
}
