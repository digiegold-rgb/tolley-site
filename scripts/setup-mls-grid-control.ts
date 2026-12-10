/** Add only the MLS control tables and a narrowly scoped Spark credential. */
import { PrismaClient } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const db = new PrismaClient();
const migration = '20261210170000_mls_grid_control';
const runtimeEnv = '/home/jelly/.config/tolley-mls/control.env';
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
async function main() {
  const rows = await db.$queryRaw<{table_name: string}[]>`SELECT table_name FROM information_schema.tables
    WHERE table_schema=current_schema() AND table_name IN ('MlsGridControl','MlsGridControlEvent')`;
  if (rows.length === 1) throw Error('Partial control schema; reconcile before proceeding');
  if (!process.argv.includes('--apply')) { console.log(JSON.stringify({tablesPresent: rows.length, newTables: 2-rows.length, defaultPaused: true})); return; }
  const existing = process.env.LEAD_SERVICE_TOKEN;
  if (!existing) throw Error('Existing scoped service credential required');
  const owner = await db.$queryRaw<{subscriberId:string}[]>`SELECT "subscriberId" FROM "LeadServiceKey"
    WHERE "keyHash"=${digest(existing)} AND "revokedAt" IS NULL AND "expiresAt">now()`;
  if (!owner[0]) throw Error('Existing service credential invalid');
  if (!rows.length) {
    const sql = readFileSync(`prisma/migrations/${migration}/migration.sql`, 'utf8');
    const snapshot = `/home/jelly/mls-grid/incident-2026-12-10/admin-control-migration.json`;
    writeFileSync(snapshot, JSON.stringify({at:new Date().toISOString(), tablesPresent:rows, sql}, null, 2), {mode:0o600, flag:'wx'});
    await db.$transaction(async tx => {
      await tx.$executeRawUnsafe("SET LOCAL lock_timeout='5s'");
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout='30s'");
      for (const statement of sql.split(';').map(s=>s.trim()).filter(Boolean)) await tx.$executeRawUnsafe(statement);
    });
  }
  if (existsSync(runtimeEnv)) {
    const token=readFileSync(runtimeEnv,'utf8').match(/^MLS_CONTROL_TOKEN=([A-Za-z0-9_-]+)$/m)?.[1];
    const keys=await db.$queryRaw<{id:string}[]>`SELECT id FROM "LeadServiceKey" WHERE "keyHash"=${digest(token||'')}
      AND scopes=ARRAY['mls:control']::text[] AND "revokedAt" IS NULL AND "expiresAt">now()`;
    if (!keys.length) throw Error('Existing control credential invalid; reconcile without overwriting');
  } else {
    const token=randomBytes(32).toString('base64url');
    await db.$executeRaw`INSERT INTO "LeadServiceKey" (id,"subscriberId",label,"keyHash",scopes,"expiresAt")
      VALUES (${randomUUID()},${owner[0].subscriberId},'Spark MLS emergency control',${digest(token)},ARRAY['mls:control'],now()+interval '1 year')`;
    writeFileSync(runtimeEnv, `MLS_CONTROL_TOKEN=${token}\n`, {mode:0o600,flag:'wx'});
  }
  console.log(JSON.stringify({schema:'ready',credential:'installed',paused:true,migration}));
}
main().catch(()=>{console.error('MLS control setup failed; no credentials printed. Inspect schema and private snapshot.');process.exitCode=1;}).finally(()=>db.$disconnect());
