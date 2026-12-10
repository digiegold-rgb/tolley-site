import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { acknowledgeMlsStop, assertMlsGridRunning, mlsControlView, MLS_STOP_TIMERS, MLS_STOP_UNITS, readMlsControl, stopMlsGrid } from '../lib/mls-grid-control';
import { fetchListings } from '../lib/mls-grid';
import { GET, POST } from '../app/api/svc/mls-grid-control/route';
import { digest } from '../lib/leads/service-auth';

async function main() {
  assert.equal(process.env.DATABASE_URL, 'postgresql://postgres@127.0.0.1:55476/tolley_seller_acquisition');
  const user = await prisma.user.create({ data: { email: randomUUID()+'@example.invalid' } });
  try {
    const sub = await prisma.leadSubscriber.create({ data: { userId: user.id, farmZips: [], farmCities: [], specialties: [] } });
    const token = randomBytes(32).toString('base64url');
    const wrongToken = randomBytes(32).toString('base64url');
    for (const [t, scope] of [[token, 'mls:control'], [wrongToken, 'research:write']]) {
      await prisma.$executeRaw`INSERT INTO "LeadServiceKey" (id,"subscriberId",label,"keyHash",scopes,"expiresAt") VALUES (${randomUUID()},${sub.id},'control fixture',${digest(t)},ARRAY[${scope}],now()+interval '1 hour')`;
    }
    const request = (credential: string, data?: unknown) => new Request('http://localhost/api/svc/mls-grid-control', { method: data ? 'POST' : 'GET', headers: { Authorization: 'Bearer '+credential, 'Content-Type': 'application/json' }, ...(data ? { body: JSON.stringify(data) } : {}) });
    assert.equal((await GET(request('bad'))).status, 401);
    assert.equal((await GET(request(wrongToken))).status, 403);
    assert.equal((await GET(request(token))).status, 200);
    const stopped = await stopMlsGrid('fixture');
    const units = Object.fromEntries([...MLS_STOP_UNITS, ...MLS_STOP_TIMERS].map(name => [name, { active: 'inactive', enabled: name.endsWith('.timer') ? 'disabled' : 'static' }]));
    const receipt = { revision: stopped.revision, localPaused: true, units };
    assert.equal((await POST(request(token, receipt))).status, 200);
    assert.equal(mlsControlView(await readMlsControl()).confirmed, true);
    assert.equal(mlsControlView(await readMlsControl(), Date.now()+21_000).confirmed, false);
    await acknowledgeMlsStop({ ...receipt, units: { ...units, [MLS_STOP_UNITS[0]]: { active: 'active', enabled: 'static' } } });
    assert.equal(mlsControlView(await readMlsControl()).confirmed, false);
    await stopMlsGrid('newer-stop');
    await acknowledgeMlsStop(receipt);
    assert.equal(mlsControlView(await readMlsControl()).confirmed, false, 'old acknowledgement cannot satisfy newer stop');
    assert.equal((await POST(request(token, { ...receipt, paused: false }))).status, 400, 'controller cannot unlock');
    await assert.rejects(assertMlsGridRunning, /locked/);
    const original = globalThis.fetch;
    let networkCalls = 0;
    globalThis.fetch = async () => { networkCalls++; throw Error('Unexpected provider call'); };
    try { await assert.rejects(fetchListings, /locked/); } finally { globalThis.fetch = original; }
    assert.equal(networkCalls, 0);

    // Exercise cancellation of an already-started request against a fake provider.
    await prisma.$executeRaw`UPDATE "MlsGridControl" SET paused=false WHERE id='mls-grid'`;
    process.env.MLS_GRID_TOKEN = 'fixture-only';
    let started = false;
    globalThis.fetch = async (_url, options) => {
      started = true;
      return new Promise((_resolve, reject) => options?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
    };
    try {
      const pending = fetchListings();
      const rejection = assert.rejects(pending, /aborted/);
      while (!started) await new Promise(resolve => setTimeout(resolve, 10));
      await stopMlsGrid('cancel-active');
      await rejection;
    } finally { globalThis.fetch = original; delete process.env.MLS_GRID_TOKEN; }
    console.log('PASS: scoped control auth, persistent stop, fresh acknowledgement, stale/offline/running-worker rejection, no unlock route, blocked provider calls and in-flight cancellation.');
  } finally {
    await stopMlsGrid('fixture-cleanup');
    await prisma.user.delete({ where: { id: user.id } });
  }
}
main().finally(() => prisma.$disconnect());
