import type { Brief, Person } from './types.js';
const person = (
  id: string,
  name: string,
  zone: string,
  start = '09:00',
  end = '17:00',
): Person => ({
  id,
  name,
  zone,
  start,
  end,
  weekdays: [1, 2, 3, 4, 5],
  breakEnabled: true,
  breakStart: '12:00',
  breakEnd: '13:00',
});
export function preset(kind = 'atlantic'): Brief {
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const base: Brief = {
    title: 'A little studio catch-up',
    date: tomorrow.toISOString().slice(0, 10),
    anchorZone: 'America/New_York',
    days: 3,
    duration: 45,
    ambiguity: 'reject',
    people: [
      person('p1', 'Alex', 'America/New_York'),
      person('p2', 'Jamie', 'Europe/London', '09:00', '18:00'),
      person('p3', 'Rafa', 'Europe/Lisbon', '10:00', '18:00'),
    ],
  };
  if (kind === 'dateline')
    return {
      ...base,
      title: 'The date-line relay',
      people: [
        person('p1', 'Alex', 'America/New_York'),
        person('p2', 'Haru', 'Asia/Tokyo'),
        person('p3', 'Sam', 'Australia/Sydney'),
      ],
    };
  if (kind === 'clocks')
    return {
      ...base,
      title: 'When the clocks go back',
      date: '2026-11-01',
      days: 1,
      people: [
        {
          ...person('p1', 'Alex', 'America/New_York', '01:30', '03:30'),
          weekdays: [7],
          breakEnabled: false,
        },
        {
          ...person('p2', 'Jamie', 'Europe/London', '05:00', '10:00'),
          weekdays: [7],
          breakEnabled: false,
        },
      ],
    };
  return base;
}
