import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { acknowledgeMlsStop, assertMlsGridRunning, mlsControlView, MLS_STOP_TIMERS, MLS_STOP_UNITS, readMlsControl, stopMlsGrid, startMlsGrid } from '../lib/mls-grid-control';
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
    const units = Object.fromEntries([...MLS_STOP_UNITS, ...MLS_STOP_TIMERS].map(name => [name, { active: 'inactive' as const, enabled: name.endsWith('.timer') ? 'disabled' : 'static' }]));
    const receipt = { revision: stopped.revision, localPaused: true, units, protocol: 2, phase: 'stopped' as const };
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

    // Start requires fresh stopped acknowledgement, correct revision and a new command.
    let current = await readMlsControl();
    await assert.rejects(() => startMlsGrid('fixture', current.revision), /confirmed stop/);
    await acknowledgeMlsStop({ ...receipt, revision: current.revision });
    await assert.rejects(() => startMlsGrid('fixture', current.revision - 1), /confirmed stop/);
    const starting = await startMlsGrid('fixture', current.revision);
    assert.equal(starting.paused, false);
    assert.equal(starting.startAuthorizedRevision, starting.revision);
    await stopMlsGrid('delayed-controller', 'Spark safety hold', current.revision);
    assert.equal((await readMlsControl()).paused, false, 'delayed failure cannot cancel a newer authorized start');
    assert.equal(mlsControlView(starting).status, 'starting');
    await assert.rejects(() => startMlsGrid('fixture', current.revision), /confirmed stop/);
    // An old stopped heartbeat must not cancel the newer start.
    await POST(request(token, { ...receipt, revision: current.revision }));
    assert.equal((await readMlsControl()).paused, false);
    await assert.rejects(fetchListings, /Legacy MLS sync remains disabled/);
    const runningUnits = { ...units,
      'mls-grid-sync.timer': { active: 'active' as const, enabled: 'enabled' },
      'investor-research.timer': { active: 'active' as const, enabled: 'enabled' },
    };
    await acknowledgeMlsStop({ revision: starting.revision, localPaused: false, units: runningUnits, protocol: 2, phase: 'running' });
    assert.equal(mlsControlView(await readMlsControl()).status, 'running');
    // A temporary pause preserves the owner's command without claiming Running.
    assert.equal((await POST(request(token, { revision: starting.revision, localPaused: false, units, protocol: 2, phase: 'waiting' }))).status, 200);
    const waiting = await readMlsControl();
    assert.equal(waiting.paused, false);
    assert.equal(waiting.startAuthorizedRevision, starting.revision);
    assert.equal(mlsControlView(waiting).status, 'waiting');
    assert.equal(mlsControlView(waiting).confirmed, false);
    assert.equal(mlsControlView(waiting).canStart, false);
    await acknowledgeMlsStop({ revision: starting.revision, localPaused: false, units: runningUnits, protocol: 2, phase: 'running' });
    assert.equal(mlsControlView(await readMlsControl()).status, 'running');
    assert.equal(mlsControlView(await readMlsControl(), Date.now()+21_000).status, 'waiting');
    // A current start failure re-latches the website stop.
    await POST(request(token, { ...receipt, revision: starting.revision }));
    assert.equal((await readMlsControl()).paused, true);
    console.log('PASS: scoped control auth, persistent stop, fresh acknowledgement, stale/offline/running-worker rejection, confirmed starts, stale command rejection, legacy requests blocked and failed starts re-locked.');
  } finally {
    await stopMlsGrid('fixture-cleanup');
    await prisma.user.delete({ where: { id: user.id } });
  }
}
main().finally(() => prisma.$disconnect());
