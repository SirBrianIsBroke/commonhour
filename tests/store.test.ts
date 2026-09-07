import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProposalStore } from '../src/server/store.js';
import { planMeeting } from '../src/server/planner.js';
import { brief } from './fixtures.js';

describe('a durable, browser-owned notebook', () => {
  it('replays the same intent once, rejects key reuse, and leaves transactions usable', () => {
    const store = new ProposalStore();
    try {
      const input = brief(),
        start = planMeeting(input).slots[0].start,
        key = randomUUID();
      const first = store.save('a', input, start, key);
      expect(first.replayed).toBe(false);
      expect(store.save('a', input, start, key)).toEqual({ ...first, replayed: true });
      expect(() => store.save('a', { ...input, title: 'Another meeting' }, start, key)).toThrow(
        'retry key',
      );
      expect(store.save('a', input, start, randomUUID()).replayed).toBe(false);
      expect(store.list('a')).toHaveLength(2);
    } finally {
      store.close();
    }
  });
  it('isolates reads and idempotency keys by notebook owner', () => {
    const store = new ProposalStore();
    try {
      const input = brief(),
        start = planMeeting(input).slots[0].start,
        key = randomUUID();
      const first = store.save('a', input, start, key).proposal;
      expect(store.list('b')).toEqual([]);
      expect(() => store.get('b', first.id)).toThrow('not in this notebook');
      expect(store.save('b', input, start, key).replayed).toBe(false);
    } finally {
      store.close();
    }
  });
  it('recomputes the offered match before persisting, without trusting a client time', () => {
    const store = new ProposalStore();
    try {
      expect(() => store.save('a', brief(), '2026-09-07T02:00:00Z', randomUUID())).toThrow(
        'not a current suggested match',
      );
      expect(store.list('a')).toHaveLength(0);
    } finally {
      store.close();
    }
  });
  it('preserves both proposal and retry receipt after a database restart', () => {
    const folder = mkdtempSync(join(tmpdir(), 'commonhour-test-'));
    const path = join(folder, 'notebook.db');
    let store = new ProposalStore(path);
    try {
      const input = brief(),
        start = planMeeting(input).slots[0].start,
        key = randomUUID();
      const first = store.save('a', input, start, key).proposal;
      store.close();
      store = new ProposalStore(path);
      expect(store.get('a', first.id)).toEqual(first);
      expect(store.save('a', input, start, key)).toEqual({ proposal: first, replayed: true });
    } finally {
      store.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
  it('caps new proposals but permits replay and download at the limit', () => {
    const store = new ProposalStore();
    try {
      const input = brief(),
        start = planMeeting(input).slots[0].start,
        key = randomUUID();
      const first = store.save('a', input, start, key).proposal;
      for (let i = 1; i < 20; i++) store.save('a', input, start, randomUUID());
      expect(() => store.save('a', input, start, randomUUID())).toThrow('20 proposals');
      expect(store.save('a', input, start, key).replayed).toBe(true);
      expect(store.get('a', first.id)).toEqual(first);
    } finally {
      store.close();
    }
  });
});
