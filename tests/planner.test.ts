import { describe, expect, it } from 'vitest';
import { Temporal } from '@js-temporal/polyfill';
import { briefSchema, localView, planMeeting, subtract, wallTime } from '../src/server/planner.js';
import { preset } from '../src/shared/presets.js';
import { brief } from './fixtures.js';

describe('working time, not just time-zone labels', () => {
  it('ranks by the smallest buffer, with the earlier instant breaking ties', () => {
    const result = planMeeting(brief());
    expect(result.totalMatches).toBe(29);
    expect(result.slots[0]).toMatchObject({ start: '2026-09-07T12:30:00Z', bufferMinutes: 210 });
    expect(result.slots).toHaveLength(3);
    expect(result.slots[1].start).toBe('2026-09-07T11:30:00Z');
  });
  it('never offers overlapping suggestions on the same anchor day', () => {
    const slots = planMeeting(brief()).slots;
    for (const a of slots)
      for (const b of slots) if (a !== b) expect(a.end <= b.start || b.end <= a.start).toBe(true);
  });
  it('subtracts breaks and requires the entire meeting to fit one interval', () => {
    const input = brief();
    input.people.forEach((p) => {
      p.start = '11:30';
      p.end = '13:30';
      p.breakEnabled = true;
    });
    expect(planMeeting(input).slots).toHaveLength(0);
    input.duration = 30;
    expect(planMeeting(input).slots.map((s) => s.start)).toEqual([
      '2026-09-07T11:30:00Z',
      '2026-09-07T13:00:00Z',
    ]);
  });
  it('treats touching interval boundaries as valid, without zero-length pieces', () => {
    expect(subtract([{ start: 0, end: 10 }], [{ start: 10, end: 20 }])).toEqual([
      { start: 0, end: 10 },
    ]);
    expect(
      subtract(
        [{ start: 0, end: 10 }],
        [
          { start: 3, end: 5 },
          { start: 4, end: 8 },
        ],
      ),
    ).toEqual([
      { start: 0, end: 3 },
      { start: 8, end: 10 },
    ]);
  });
  it('uses each person’s local weekday, including the previous calendar date', () => {
    const input = brief();
    input.people.forEach((p) => {
      p.zone = 'America/Los_Angeles';
      p.weekdays = [7];
      p.start = '17:00';
      p.end = '20:00';
    });
    const result = planMeeting(input);
    expect(result.slots.length).toBeGreaterThan(0);
    expect(result.slots[0].views[0].date).toBe('2026-09-06');
  });
  it('carries an overnight shift into the next day without adding a new working day', () => {
    const input = brief();
    input.date = '2026-09-08';
    input.people.forEach((p) => {
      p.weekdays = [1];
      p.start = '22:00';
      p.end = '02:00';
    });
    const result = planMeeting(input);
    expect(result.totalMatches).toBe(5);
    expect(result.slots[0].start).toBe('2026-09-08T00:30:00Z');
  });
  it('reports an invalid overnight boundary from the preceding shift date', () => {
    const input = brief();
    input.date = '2026-03-08';
    input.anchorZone = 'America/New_York';
    input.people.forEach((p) => {
      p.zone = input.anchorZone;
      p.weekdays = [6];
      p.start = '22:00';
      p.end = '02:30';
    });
    const result = planMeeting(input);
    expect(result.issues[0].kind).toBe('gap');
    expect(result.slots).toHaveLength(0);
  });
  it('does not invent a compromise outside anyone’s working hours', () => {
    const input = preset('dateline');
    input.date = '2026-09-07';
    const result = planMeeting(input);
    expect(result.totalMatches).toBe(0);
    expect(result.noMatchReason).toBeTruthy();
  });
  it('supports quarter-hour offsets and reports different dates across the date line', () => {
    const person = brief().people[0];
    person.zone = 'Asia/Kathmandu';
    const view = localView(
      person,
      Date.parse('2026-09-07T20:00:00Z'),
      Date.parse('2026-09-07T21:00:00Z'),
    );
    expect(view).toMatchObject({ startTime: '01:45', date: '2026-09-08', startOffset: '+05:45' });
  });
  it('keeps a real 60-minute duration even when the local clock repeats', () => {
    const person = brief().people[0];
    person.zone = 'America/New_York';
    const view = localView(
      person,
      Date.parse('2026-11-01T05:30:00Z'),
      Date.parse('2026-11-01T06:30:00Z'),
    );
    expect(view).toMatchObject({
      startTime: '01:30',
      endTime: '01:30',
      startOffset: '-04:00',
      endOffset: '-05:00',
    });
  });
  it('rejects nonexistent local times even when an ambiguity preference is set', () => {
    for (const policy of ['reject', 'earlier', 'later'] as const) {
      expect(() =>
        wallTime(Temporal.PlainDate.from('2026-03-08'), '02:30', 'America/New_York', policy),
      ).toThrow();
    }
  });
  it('requires an explicit choice when a wall-clock boundary occurs twice', () => {
    const input = preset('clocks');
    expect(planMeeting(input).issues[0].kind).toBe('fold');
    const earlier = planMeeting({ ...input, ambiguity: 'earlier' });
    const later = planMeeting({ ...input, ambiguity: 'later' });
    expect(earlier.issues).toEqual([]);
    expect(later.issues).toEqual([]);
    expect(earlier.totalMatches).toBeGreaterThan(later.totalMatches);
    expect(earlier.warnings[0]).toContain('UTC offset changes');
  });
  it.each([
    ['2026-03-08', 'America/New_York', 1380],
    ['2026-11-01', 'America/New_York', 1500],
    ['2026-10-04', 'Australia/Lord_Howe', 1410],
    ['2026-04-05', 'Australia/Lord_Howe', 1470],
  ])('draws the real duration of %s in %s', (date, zone, minutes) => {
    const input = brief();
    input.date = date;
    input.anchorZone = zone;
    const result = planMeeting(input);
    expect(result.days[0].minutes).toBe(minutes);
    expect(result.days[0].ticks.every((tick) => tick.at >= 0 && tick.at < 100)).toBe(true);
  });
  it('distinguishes both 01:00 ticks on a repeated-hour day', () => {
    const result = planMeeting(preset('clocks'));
    expect(
      result.days[0].ticks.filter((tick) => tick.label === '01:00').map((tick) => tick.offset),
    ).toEqual(['-04:00', '-05:00']);
  });
  it('keeps all returned intervals inside the requested range and local hours', () => {
    const input = preset();
    input.date = '2026-09-07';
    input.days = 7;
    const result = planMeeting(input);
    expect(result.slots.length).toBeGreaterThan(0);
    for (const slot of result.slots) {
      expect(Date.parse(slot.end) - Date.parse(slot.start)).toBe(input.duration * 60000);
      for (const view of slot.views) {
        const person = input.people.find((p) => p.id === view.personId)!;
        expect(view.startTime >= person.start && view.endTime <= person.end).toBe(true);
        expect(view.endTime <= person.breakStart || view.startTime >= person.breakEnd).toBe(true);
      }
    }
  });
  it('rejects malformed dates, fixed offsets, duplicate IDs, and unbounded searches', () => {
    const input = brief();
    for (const patch of [
      { date: '2026-02-30' },
      { anchorZone: '+05:45' },
      { days: 8 },
      { duration: 0 },
      { people: [input.people[0]] },
      { people: [input.people[0], input.people[0]] },
      { extra: true },
    ])
      expect(briefSchema.safeParse({ ...input, ...patch }).success).toBe(false);
    expect(
      briefSchema.safeParse({
        ...input,
        people: input.people.map((p) => ({ ...p, start: '25:00' })),
      }).success,
    ).toBe(false);
  });
});
