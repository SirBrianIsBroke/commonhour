import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from './server/app.js';
import { ProposalStore } from './server/store.js';
import { preset } from './shared/presets.js';
import type { Plan, Proposal } from './shared/types.js';
const store = new ProposalStore(),
  app = await createApp(store);
try {
  const page = await app.inject('/');
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /<title>Commonhour/);
  assert.match(String(page.headers['content-security-policy']), /script-src 'self'/);
  const asset = page.body.match(/src="([^"]+\.js)"/)?.[1];
  assert(asset);
  assert.equal((await app.inject(asset)).statusCode, 200);
  const notebook = await app.inject('/api/notebook');
  const cookie = String(notebook.headers['set-cookie']).split(';')[0];
  const brief = { ...preset(), date: '2026-09-07' };
  const planned = await app.inject({ method: 'POST', url: '/api/plan', payload: brief });
  assert.equal(planned.statusCode, 200);
  const plan = planned.json<Plan>();
  assert(plan.slots.length > 0);
  const payload = { brief, start: plan.slots[0].start, commandId: randomUUID() };
  const saved = await app.inject({
    method: 'POST',
    url: '/api/proposals',
    headers: { cookie },
    payload,
  });
  assert.equal(saved.statusCode, 200);
  const { proposal } = saved.json<{ proposal: Proposal }>();
  const download = await app.inject({
    url: `/api/proposals/${proposal.id}/calendar`,
    headers: { cookie },
  });
  assert.equal(download.statusCode, 200);
  assert.match(download.body, /BEGIN:VCALENDAR/);
  const replay = await app.inject({
    method: 'POST',
    url: '/api/proposals',
    headers: { cookie },
    payload,
  });
  assert.equal(replay.json().replayed, true);
  console.log('Built UI, asset, planning, cookie, save, replay, and calendar export: passed.');
} finally {
  await app.close();
  store.close();
}
