import assert from "node:assert/strict";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { chromium } from "playwright";
import { createOwnerSession, requireIsolatedServer } from "./helpers/owner-session.mjs";

const base=process.env.PROPERTY_TEST_URL || "http://localhost:3059";
requireIsolatedServer(base);
const hq="/hq?tab=housing";
const guide="/research/your-kc-homes-agent-guide-2026-12.html";
const pdf="/research/your-kc-homes-agent-guide-2026-12.pdf";
const db=new PrismaClient();
const browser=await chromium.launch();
let owner,consumer;
async function context(options={}) {
  const ctx=await browser.newContext(options);
  await ctx.route("**/*",route=>new URL(route.request().url()).origin===base ? route.continue() : route.abort());
  ctx.setDefaultTimeout(60000);
  return ctx;
}
async function assertGated(ctx) {
  const page=await ctx.newPage();
  await page.goto(base+hq);
  const signIn=page.getByRole("link",{name:"Sign in securely"});
  await signIn.waitFor();
  assert.equal(new URL(await signIn.getAttribute("href"),base).searchParams.get("callbackUrl"),hq);
  assert.equal(await page.getByRole("button",{name:"Housing",exact:true}).count(),0);
  assert.equal(await page.getByRole("heading",{name:"Your private workspace"}).count(),0);
  for (const path of ["/api/hq/housing-access","/api/hq/foreclosure"])
    assert.equal((await ctx.request.get(base+path)).status(),401,path);
  await page.close();
}
try {
  const anonymous=await context();
  await assertGated(anonymous);
  const publicGuide=await anonymous.request.get(base+guide);
  assert.equal(publicGuide.status(),200);
  assert.match(publicGuide.headers()["content-type"],/text\/html/i);
  const publicPdf=await anonymous.request.get(base+pdf);
  assert.equal(publicPdf.status(),200);
  assert.match(publicPdf.headers()["content-type"],/application\/pdf/i);
  assert.equal((await publicPdf.body()).subarray(0,5).toString(),"%PDF-");
  await anonymous.close();

  const email=randomUUID()+"@example.invalid",password=randomBytes(24).toString("hex"),salt=randomBytes(16).toString("hex");
  consumer=await db.user.create({data:{email,emailVerified:new Date(),credentialAuth:{create:{passwordHash:salt+":"+scryptSync(password,salt,64).toString("hex")}}}});
  const client=await context();
  const {csrfToken}=await (await client.request.get(base+"/api/auth/csrf")).json();
  await client.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken,email,password,callbackUrl:base},maxRedirects:0});
  assert.equal((await (await client.request.get(base+"/api/auth/session")).json()).user.email,email);
  await assertGated(client);
  await client.close();

  owner=await createOwnerSession(db,base);
  const ctx=await context({permissions:["clipboard-read","clipboard-write"],viewport:{width:1360,height:900}});
  await ctx.addCookies(owner.cookie.split("; ").map(pair=>{
    const i=pair.indexOf("=");
    return {name:pair.slice(0,i),value:pair.slice(i+1),url:base};
  }));
  const page=await ctx.newPage();
  const tab=page.getByRole("button",{name:"Housing",exact:true});
  const panel=page.getByRole("region",{name:"Housing",exact:true});
  await page.goto(base+"/hq");
  await tab.click();
  await page.waitForURL(base+hq);
  await panel.getByRole("heading",{name:"Your private workspace",exact:true}).waitFor();
  assert.equal(await tab.getAttribute("aria-current"),"true");
  await page.reload();
  await panel.getByRole("heading",{name:"Housing",exact:true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("tab"),"housing");
  for (const path of ["/hq/housing-intelligence","/hq/housing-workspaces","/hq/foreclosure","/leads/tools/mls","/housing/search","/housing/compare","/housing/agents","/housing",guide,pdf])
    assert.ok(await panel.locator(`a[href="${path}"]`).count()>0,path);
  await panel.getByRole("button",{name:"Copy client setup link"}).click();
  await panel.getByRole("status").waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"https://www.tolley.io/housing/agents");
  await page.evaluate(()=>Object.defineProperty(navigator.clipboard,"writeText",{value:()=>Promise.reject(new Error("Test clipboard unavailable"))}));
  await panel.getByRole("button",{name:"Copy client setup link"}).click();
  assert.equal(await panel.getByLabel("Client setup link").inputValue(),"https://www.tolley.io/housing/agents");
  await page.reload();
  await panel.waitFor();
  for (const width of [1360,390]) {
    await page.setViewportSize({width,height:900});
    const bounds=await panel.boundingBox();
    assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=width+1,"Housing panel fits width "+width);
    await page.screenshot({path:`/tmp/hq-housing-guide-${width}.png`,fullPage:true});
    const docs=page.locator("details").filter({has:page.locator("summary").filter({hasText:"Docs"})});
    await docs.locator("summary").click();
    await docs.locator(`a[href="${guide}"]`).waitFor();
    await docs.locator(`a[href="${pdf}"]`).waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await docs.getAttribute("open"),null);
    await docs.locator("summary").click();
    const [opened]=await Promise.all([page.waitForEvent("popup"),docs.locator(`a[href="${guide}"]`).click()]);
    await opened.waitForLoadState("domcontentloaded");
    assert.equal(new URL(opened.url()).pathname,guide);
    await opened.close();
    assert.equal(await docs.getAttribute("open"),null);
  }
  await panel.locator('a[href="/hq/housing-intelligence"]').click();
  const overview=page.getByRole("link",{name:"Housing overview",exact:true});
  await overview.waitFor();
  assert.equal(await overview.getAttribute("href"),hq);
  await overview.click();
  await panel.waitFor();
  await page.getByRole("button",{name:"Business",exact:true}).click();
  await page.waitForURL(base+"/hq");
  assert.equal(await panel.count(),0);
  console.log("PASS HQ Housing tab, direct and reload navigation, copy action, desktop/mobile Docs, public HTML/PDF, verified-client and signed-out access denial, real owner MFA");
} finally {
  await browser.close();
  if(owner)await owner.cleanup();
  if(consumer)await db.user.delete({where:{id:consumer.id}});
  await db.$disconnect();
}
