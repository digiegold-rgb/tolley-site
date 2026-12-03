import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { chromium } from "playwright";
import { requireIsolatedServer } from "./helpers/owner-session.mjs";

const base=process.env.PROPERTY_TEST_URL || "http://localhost:3059";
requireIsolatedServer(base);
if(process.env.DATABASE_URL!=="postgresql://postgres@127.0.0.1:55473/postgres"
    || process.env.SELLER_TEST_LOCAL_NOTIFICATIONS!=="1") throw new Error("Use the isolated housing DB and a local server with notification credentials disabled");
const db=new PrismaClient();
const browser=await chromium.launch();
const email=randomUUID()+"@example.invalid";
try {
  const context=await browser.newContext({viewport:{width:390,height:860}});
  const page=await context.newPage();
  page.setDefaultTimeout(60000);
  let blockFirst=true;
  const submissions=[];
  await context.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==base)return route.abort();
    if(url.pathname==="/api/lead/action" && route.request().method()==="POST"){
      submissions.push(route.request().postDataJSON());
      if(blockFirst){blockFirst=false;return route.fulfill({status:503,contentType:"application/json",body:'{"error":"Synthetic test outage"}'});}
    }
    return route.continue();
  });
  await page.goto(base+"/housing/sell?area=independence&utm_source=office-guide&utm_medium=referral");
  await page.getByRole("heading",{name:"What could your home sell for?"}).waitFor();
  await page.screenshot({caret:"initial",path:"/tmp/housing-seller-mobile.png"});
  await page.setViewportSize({width:1360,height:900});
  await page.screenshot({caret:"initial",path:"/tmp/housing-seller-desktop.png"});
  await page.setViewportSize({width:390,height:860});
  const sheet=page.locator("#seller-net");
  await sheet.getByLabel("Possible sale price ($)",{exact:true}).fill("350000");
  await sheet.getByLabel("Mortgage and lien payoffs ($)",{exact:true}).fill("220000");
  await sheet.getByLabel("Listing brokerage fee (%)",{exact:true}).fill("2");
  assert.match(await sheet.locator('[aria-live="polite"]').innerText(),/\$123,000/);
  await sheet.getByRole("heading",{name:"Balance before unknown costs"}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const form=page.locator("#pricing-review");
  await form.getByLabel("Property street address and city").fill("42 Synthetic Lane, Example");
  await form.getByLabel("Your name",{exact:true}).fill("Synthetic seller");
  await form.getByRole("button",{name:"Request my pricing review"}).click();
  assert.match(await form.getByRole("alert").innerText(),/phone number or email/);
  assert.equal(submissions.length,0);
  await form.getByLabel("Email",{exact:true}).fill(email);
  await form.getByLabel("When are you thinking of selling?").selectOption("90_days");
  await form.getByLabel("Where are you with preparation?").selectOption("Considering repairs or updates");
  await form.getByLabel(/What should Jared know/).fill("Please discuss the kitchen repairs.");
  await form.getByLabel(/How did you find Jared/).fill("An office colleague");
  await form.getByRole("button",{name:"Request my pricing review"}).click();
  await form.getByRole("alert").filter({hasText:"not saved"}).waitFor();
  assert.equal(await form.getByText("Your pricing review request is saved.",{exact:true}).count(),0);
  const [res]=await Promise.all([page.waitForResponse(r=>r.url()===base+"/api/lead/action"),form.getByRole("button",{name:"Request my pricing review"}).click()]);
  const receipt=await res.json();assert.equal(res.status(),200,JSON.stringify(receipt));
  await form.getByText("Your pricing review request is saved.",{exact:true}).waitFor();
  assert.equal(submissions.length,2);
  assert.equal(submissions[0].requestId,submissions[1].requestId);
  assert.ok(submissions[1].sessionId);
  const action=await db.leadAction.findUniqueOrThrow({where:{receiptToken:receipt.receiptToken}});
  assert.equal(action.subsite,"homes");assert.equal(action.action,"request_realtor_consult");assert.equal(action.email,email);
  assert.equal(action.structured.intent,"seller");assert.equal(action.structured.timeline,"90_days");
  assert.equal(action.structured.situation,"Considering repairs or updates");assert.match(action.structured.notes,/Area viewed: .+/);
  assert.doesNotMatch(JSON.stringify(action.structured),/350000|220000/);
  assert.equal(action.attribution.campaignSource,"office-guide");assert.equal(action.attribution.reportedSource,"An office colleague");
  assert.ok(await db.hqCustomerLink.findUnique({where:{kind_sourceId:{kind:"action",sourceId:action.id}}}));
  const replay=await context.request.post(base+"/api/lead/action",{data:submissions[1]});
  assert.equal((await replay.json()).receiptToken,receipt.receiptToken);
  assert.equal(await db.leadNotification.count({where:{leadId:action.id}}),2);
  console.log("PASS seller browser mobile worksheet, unknown costs, private inputs, failed save, durable retry, seller intent, separate attribution, customer link and idempotent receipt");
} finally {
  await browser.close();
  const actions=await db.leadAction.findMany({where:{email},select:{id:true}});
  await db.leadNotification.deleteMany({where:{leadId:{in:actions.map(a=>a.id)}}});
  await db.hqCustomer.deleteMany({where:{email}});
  await db.leadAction.deleteMany({where:{email}});
  await db.$disconnect();
}
