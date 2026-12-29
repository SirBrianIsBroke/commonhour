import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/server/app.js';
import { ProposalStore } from '../src/server/store.js';
import { brief } from './fixtures.js';
import type { Plan, Proposal } from '../src/shared/types.js';

describe('HTTP boundaries', () => {
  let store: ProposalStore, app: Awaited<ReturnType<typeof createApp>>;
  beforeEach(async () => {
    store = new ProposalStore();
    app = await createApp(store);
  });
  afterEach(async () => {
    await app.close();
    store.close();
  });
  async function notebook() {
    const response = await app.inject('/api/notebook');
    return String(response.headers['set-cookie']).split(';')[0];
  }
  it('creates an HttpOnly same-site notebook and disables API caching', async () => {
    const response = await app.inject('/api/notebook');
    expect(response.statusCode).toBe(200);
    expect(response.headers['set-cookie']).toContain('HttpOnly; SameSite=Strict');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.json()).toEqual({ proposals: [] });
  });
  it('saves, replays, and downloads an owned proposal but conceals it from other notebooks', async () => {
    const cookie = await notebook(),
      stranger = await notebook();
    const plan = (
      await app.inject({ method: 'POST', url: '/api/plan', payload: brief() })
    ).json<Plan>();
    const payload = { brief: brief(), start: plan.slots[0].start, commandId: randomUUID() };
    const saved = await app.inject({
      method: 'POST',
      url: '/api/proposals',
      headers: { cookie },
      payload,
    });
    expect(saved.statusCode).toBe(200);
    const { proposal } = saved.json<{ proposal: Proposal }>();
    const replay = await app.inject({
      method: 'POST',
      url: '/api/proposals',
      headers: { cookie },
      payload,
    });
    expect(replay.json().replayed).toBe(true);
    const url = `/api/proposals/${proposal.id}/calendar`;
    const download = await app.inject({ url, headers: { cookie } });
    expect(download.headers['content-type']).toContain('text/calendar');
    expect(download.headers['content-disposition']).toContain('attachment');
    expect(download.body).toContain(`UID:${proposal.id}`);
    expect((await app.inject({ url, headers: { cookie: stranger } })).statusCode).toBe(404);
    expect((await app.inject(url)).statusCode).toBe(401);
  });
  it('rejects saves without a notebook', async () => {
    expect(
      (await app.inject({ method: 'POST', url: '/api/proposals', payload: {} })).statusCode,
    ).toBe(401);
  });
  it('rejects cross-site writes, non-JSON content, invalid briefs, and oversized input', async () => {
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/plan',
          headers: { origin: 'https://other.example' },
          payload: brief(),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/plan',
          headers: { 'sec-fetch-site': 'cross-site' },
          payload: brief(),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: 'POST', url: '/api/plan', payload: 'plain text' })).statusCode,
    ).toBe(415);
    expect(
      (await app.inject({ method: 'POST', url: '/api/plan', payload: { ...brief(), days: 500 } }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/plan',
          payload: { padding: 'x'.repeat(21000) },
        })
      ).statusCode,
    ).toBe(413);
  });
  it('marks notebook cookies Secure when configured for HTTPS', async () => {
    await app.close();
    app = await createApp(store, 'https://commonhour.example');
    expect((await app.inject('/api/notebook')).headers['set-cookie']).toContain('; Secure');
  });
  it('bounds repeated planning requests', async () => {
    for (let i = 0; i < 30; i++)
      expect((await app.inject({ method: 'POST', url: '/api/plan', payload: {} })).statusCode).toBe(
        400,
      );
    expect((await app.inject({ method: 'POST', url: '/api/plan', payload: {} })).statusCode).toBe(
      429,
    );
  });
  it('protects notebook reads and ignores ambiguous cookies', async () => {
    const cookie = await notebook();
    const foreign = await app.inject({
      url: '/api/notebook',
      headers: { cookie, 'sec-fetch-site': 'same-site' },
    });
    expect(foreign.statusCode).toBe(403);
    expect(foreign.headers['set-cookie']).toBeUndefined();
    const response = await app.inject({
      method: 'POST',
      url: '/api/proposals',
      headers: { cookie: `${cookie}; ${cookie}` },
      payload: {},
    });
    expect(response.statusCode).toBe(401);
  });
});
