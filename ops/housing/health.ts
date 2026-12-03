import { qualificationReport } from "../../lib/housing-intelligence/outcomes";
import { PrismaClient } from "@prisma/client";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const db = new PrismaClient();
async function read(relative: string) {
  try { return JSON.parse(await readFile(join(homedir(), relative), "utf8")); } catch { return null; }
}
function unit(name: string) {
  try {
    const lines = execFileSync("systemctl", ["--user","show",name,"-p","Result","-p","ExecMainExitTimestamp","-p","ActiveState","-p","UnitFileState"], { encoding:"utf8", timeout:5000 }).trim().split("\n");
    return Object.fromEntries(lines.map(line => { const i=line.indexOf("="); return [line.slice(0,i),line.slice(i+1)]; }));
  } catch { return null; }
}
function briefReceipts() {
  try {
    const query = "SELECT edition,channel,observed,status,evidence FROM attempts WHERE rowid IN (SELECT max(rowid) FROM attempts GROUP BY edition,channel) ORDER BY observed DESC LIMIT 16";
    const receiptPath = join(homedir(), ".local/state/tolley-housing-briefs/receipts.sqlite3");
    return JSON.parse(execFileSync("sqlite3", ["-readonly","-json",receiptPath,query], { encoding:"utf8", timeout:5000, stdio:["ignore","pipe","ignore"] }) || "[]");
  } catch { return null; }
}
async function weeklyFailure() {
  const rotation = await read("housing-hub/state/weekly-city-rotation.json");
  if (!rotation || typeof rotation !== "object") return null;
  const failed = Object.entries(rotation).flatMap(([city,unknownRow]) => {
    const row = unknownRow as { status?: string; attemptDate?: string };
    if (row?.status !== "failed" || !/^[a-z0-9-]+$/.test(city) || !/^\d{4}-\d{2}-\d{2}$/.test(row.attemptDate ?? "")) return [];
    return [{ city, day: row.attemptDate! }];
  }).sort((a,b) => b.day.localeCompare(a.day));
  if (!failed.length) return null;
  const recent = failed.filter(r=>r.day===failed[0].day).slice(0,8);
  return Promise.all(recent.map(async r=>{
    let reason = "Collector or publisher failed; see scheduled-run.log";
    try {
      const log = await readFile(join(homedir(),"housing-hub/out",r.day,r.city,"scheduled-run.log"),"utf8");
      if (log.includes("Redfin access blocked")) reason = "Redfin source access blocked";
    } catch { /* The rotation ledger survives log retention. */ }
    return { ...r,reason };
  }));
}
async function main() {
  const observedAt = new Date();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(observedAt);
  const [sync, daily] = await Promise.all([read("mls-grid/state/latest-run.json"), read(`housing-hub/state/briefing-published-${day}.json`)]);
  const evaluation = JSON.parse(JSON.stringify(await qualificationReport(db)));
  const snapshot = {
    evaluation, latestFailedCityAttempts: await weeklyFailure(),
    replica: { state: typeof sync?.state === "string" ? sync.state.slice(0,50) : null,
      finishedAt: typeof sync?.finishedAt === "string" ? sync.finishedAt : null,
      listings: Number.isSafeInteger(sync?.listings) ? sync.listings : null },
    daily: { day, youtubeReceipt: daily?.status === "published" && /^https:\/\/youtu\.be\/[\w-]{11}$/.test(daily?.url ?? ""),
      hubReceipt: daily?.status === "published" && daily?.hubPublished === true },
    areaBriefReceipts: briefReceipts(),
    publishingTimers: Object.fromEntries(["housing-hub.timer","housing-area-briefs.timer"].map(name => [name,unit(name)])),
    services: Object.fromEntries(["mls-grid-sync.service","housing-hub.service","listings-video.service"].map(name => [name,unit(name)])),
  };
  const evaluationId = "evaluation:"+evaluation.modelVersion+":"+day;
  await db.housingSparkHealth.upsert({ where:{id:evaluationId}, update:{}, create:{id:evaluationId,observedAt,snapshot:evaluation} });
  await db.housingSparkHealth.upsert({ where: { id: "gx10" }, update: { observedAt,snapshot }, create: { id: "gx10",observedAt,snapshot } });
}
main().catch(() => { console.error("Unable to save housing service health."); process.exitCode=1; }).finally(() => db.$disconnect());
