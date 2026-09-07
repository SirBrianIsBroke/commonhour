import { Temporal } from '@js-temporal/polyfill';
import { z } from 'zod';
import type {
  Ambiguity,
  Brief,
  Day,
  Issue,
  LocalView,
  Person,
  Plan,
  Slot,
  Window,
} from '../shared/types.js';

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const date = z
  .string()
  .regex(/^20\d\d-\d{2}-\d{2}$/)
  .refine((value) => {
    try {
      Temporal.PlainDate.from(value);
      return true;
    } catch {
      return false;
    }
  });
const timezone = z
  .string()
  .min(1)
  .max(80)
  .refine((value) => {
    if (/^[+-]/.test(value)) return false;
    try {
      Temporal.Now.instant().toZonedDateTimeISO(value);
      return true;
    } catch {
      return false;
    }
  });
const personSchema = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9-]{1,40}$/),
    name: z.string().trim().min(1).max(40),
    zone: timezone,
    start: clock,
    end: clock,
    weekdays: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length),
    breakEnabled: z.boolean(),
    breakStart: clock,
    breakEnd: clock,
  })
  .strict()
  .refine((p) => p.start !== p.end, 'Working hours must have distinct endpoints.')
  .refine(
    (p) => !p.breakEnabled || p.breakStart < p.breakEnd,
    'A daily break must end later on the same local day.',
  );
export const briefSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    date,
    anchorZone: timezone,
    days: z.number().int().min(1).max(7),
    duration: z.union([
      z.literal(15),
      z.literal(30),
      z.literal(45),
      z.literal(60),
      z.literal(90),
      z.literal(120),
    ]),
    ambiguity: z.enum(['reject', 'earlier', 'later']),
    people: z
      .array(personSchema)
      .min(2)
      .max(6)
      .refine((people) => new Set(people.map((p) => p.id)).size === people.length),
  })
  .strict();
const minute = 60000;
export function wallTime(day: Temporal.PlainDate, time: string, zone: string, policy: Ambiguity) {
  const plain = day.toPlainDateTime(time);
  const fields = {
    timeZone: zone,
    year: plain.year,
    month: plain.month,
    day: plain.day,
    hour: plain.hour,
    minute: plain.minute,
  };
  const earlier = Temporal.ZonedDateTime.from(fields, { disambiguation: 'earlier' });
  const later = Temporal.ZonedDateTime.from(fields, { disambiguation: 'later' });
  if (!earlier.toPlainDateTime().equals(plain) || !later.toPlainDateTime().equals(plain))
    throw {
      kind: 'gap',
      message: `${day} at ${time} does not exist in ${zone}. Change that boundary; it will not be shifted silently.`,
    };
  if (earlier.epochMilliseconds !== later.epochMilliseconds && policy === 'reject')
    throw {
      kind: 'fold',
      message: `${day} at ${time} happens twice in ${zone}. Choose the earlier or later occurrence below.`,
    };
  return (policy === 'later' ? later : earlier).epochMilliseconds;
}
export function subtract(windows: Window[], blockers: Window[]) {
  let result = windows;
  for (const block of blockers)
    result = result.flatMap((win) => {
      if (block.end <= win.start || block.start >= win.end) return [win];
      return [
        { start: win.start, end: Math.min(win.end, block.start) },
        { start: Math.max(win.start, block.end), end: win.end },
      ].filter((part) => part.end > part.start);
    });
  return result;
}
function hoursFor(person: Person, begin: number, end: number, policy: Ambiguity, issues: Issue[]) {
  const windows: Window[] = [],
    breaks: Window[] = [];
  let day = Temporal.Instant.fromEpochMilliseconds(begin)
    .toZonedDateTimeISO(person.zone)
    .toPlainDate()
    .subtract({ days: 1 });
  const last = Temporal.Instant.fromEpochMilliseconds(end)
    .toZonedDateTimeISO(person.zone)
    .toPlainDate();
  while (Temporal.PlainDate.compare(day, last) <= 0) {
    const localDayStart = day.toZonedDateTime(person.zone).epochMilliseconds;
    const localDayEnd = day.add({ days: 1 }).toZonedDateTime(person.zone).epochMilliseconds;
    if (person.weekdays.includes(day.dayOfWeek)) {
      try {
        const stopDay = person.end < person.start ? day.add({ days: 1 }) : day;
        const win = {
          start: wallTime(day, person.start, person.zone, policy),
          end: wallTime(stopDay, person.end, person.zone, policy),
        };
        if (win.end > begin && win.start < end)
          windows.push({ start: Math.max(begin, win.start), end: Math.min(end, win.end) });
      } catch (error) {
        const possibleEnd =
          person.end < person.start
            ? day.add({ days: 2 }).toZonedDateTime(person.zone).epochMilliseconds
            : localDayEnd;
        if (possibleEnd > begin && localDayStart < end)
          issues.push({ person: person.name, ...(error as Pick<Issue, 'kind' | 'message'>) });
      }
    }
    if (person.breakEnabled && localDayEnd > begin && localDayStart < end) {
      try {
        breaks.push({
          start: wallTime(day, person.breakStart, person.zone, policy),
          end: wallTime(day, person.breakEnd, person.zone, policy),
        });
      } catch (error) {
        issues.push({ person: person.name, ...(error as Pick<Issue, 'kind' | 'message'>) });
      }
    }
    day = day.add({ days: 1 });
  }
  return { windows: subtract(windows, breaks), breaks };
}
export function localView(person: Person, start: number, end: number): LocalView {
  const a = Temporal.Instant.fromEpochMilliseconds(start).toZonedDateTimeISO(person.zone),
    b = Temporal.Instant.fromEpochMilliseconds(end).toZonedDateTimeISO(person.zone);
  return {
    personId: person.id,
    name: person.name,
    zone: person.zone,
    date: a.toPlainDate().toString(),
    endDate: b.toPlainDate().toString(),
    startTime: a.toPlainTime().toString({ smallestUnit: 'minute' }),
    endTime: b.toPlainTime().toString({ smallestUnit: 'minute' }),
    startOffset: a.offset,
    endOffset: b.offset,
  };
}
export function planMeeting(input: Brief): Plan {
  const brief = briefSchema.parse(input),
    first = Temporal.PlainDate.from(brief.date);
  const begin = first.toZonedDateTime(brief.anchorZone).epochMilliseconds,
    end = first.add({ days: brief.days }).toZonedDateTime(brief.anchorZone).epochMilliseconds;
  const issues: Issue[] = [],
    warnings: string[] = [];
  const availability = brief.people.map((p) => hoursFor(p, begin, end, brief.ambiguity, issues));
  for (const zone of new Set(brief.people.map((p) => p.zone).concat(brief.anchorZone))) {
    const a = Temporal.Instant.fromEpochMilliseconds(begin).toZonedDateTimeISO(zone),
      b = Temporal.Instant.fromEpochMilliseconds(end - 1).toZonedDateTimeISO(zone);
    if (a.offset !== b.offset)
      warnings.push(
        `${zone}: the UTC offset changes from ${a.offset} to ${b.offset} in this search. Each occurrence is calculated separately.`,
      );
  }
  const days: Day[] = Array.from({ length: brief.days }, (_, index) => {
    const date = first.add({ days: index }),
      a = date.toZonedDateTime(brief.anchorZone),
      b = date.add({ days: 1 }).toZonedDateTime(brief.anchorZone),
      start = a.epochMilliseconds,
      stop = b.epochMilliseconds;
    const ticks: Day['ticks'] = [];
    let tick = a;
    while (tick.epochMilliseconds < stop) {
      ticks.push({
        at: ((tick.epochMilliseconds - start) / (stop - start)) * 100,
        label: tick.toPlainTime().toString({ smallestUnit: 'minute' }),
        offset: tick.offset,
      });
      tick = tick.add({ hours: 1 });
    }
    const clip = (wins: Window[]) =>
      wins
        .map((w) => ({ start: Math.max(w.start, start), end: Math.min(w.end, stop) }))
        .filter((w) => w.end > w.start)
        .map((w) => ({
          start: ((w.start - start) / (stop - start)) * 100,
          end: ((w.end - start) / (stop - start)) * 100,
        }));
    return {
      date: date.toString(),
      start: a.toInstant().toString(),
      end: b.toInstant().toString(),
      minutes: (stop - start) / minute,
      ticks,
      rows: brief.people.map((p, i) => ({
        id: p.id,
        windows: clip(availability[i].windows),
        breaks: clip(availability[i].breaks),
      })),
    };
  });
  const candidates: { start: number; end: number; buffer: number; date: string }[] = [];
  if (!issues.length)
    for (let at = begin; at + brief.duration * minute <= end; at += 15 * minute) {
      const stop = at + brief.duration * minute;
      const fits = availability.map((row) =>
        row.windows.find((win) => win.start <= at && win.end >= stop),
      );
      if (fits.every(Boolean))
        candidates.push({
          start: at,
          end: stop,
          buffer: Math.min(
            ...fits.map((win) => Math.min(at - win!.start, win!.end - stop) / minute),
          ),
          date: Temporal.Instant.fromEpochMilliseconds(at)
            .toZonedDateTimeISO(brief.anchorZone)
            .toPlainDate()
            .toString(),
        });
    }
  candidates.sort((a, b) => b.buffer - a.buffer || a.start - b.start);
  const chosen: typeof candidates = [];
  for (const slot of candidates) {
    if (
      chosen.filter((s) => s.date === slot.date).length >= 3 ||
      chosen.some((s) => s.date === slot.date && s.start < slot.end && slot.start < s.end)
    )
      continue;
    chosen.push(slot);
  }
  const slots: Slot[] = chosen.map((slot) => ({
    start: Temporal.Instant.fromEpochMilliseconds(slot.start).toString(),
    end: Temporal.Instant.fromEpochMilliseconds(slot.end).toString(),
    date: slot.date,
    bufferMinutes: slot.buffer,
    views: brief.people.map((p) => localView(p, slot.start, slot.end)),
  }));
  const unavailable = brief.people
    .filter((_, i) => !availability[i].windows.length)
    .map((p) => p.name);
  const noMatchReason = issues.length
    ? 'A local clock boundary needs your decision before we can suggest times.'
    : candidates.length
      ? ''
      : unavailable.length
        ? `${unavailable.join(', ')} ${unavailable.length === 1 ? 'has' : 'have'} no working window in this search. Check local weekdays or extend the date range.`
        : `No ${brief.duration}-minute window fits everyone’s working hours and protected breaks. Try another date, a shorter meeting, or agree on different hours.`;
  return {
    brief,
    slots,
    totalMatches: candidates.length,
    days,
    issues,
    warnings,
    noMatchReason,
    computedAt: new Date().toISOString(),
  };
}
