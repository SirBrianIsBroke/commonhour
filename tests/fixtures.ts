import type { Brief } from '../src/shared/types.js';
export function brief(): Brief {
  return {
    title: 'A good time to meet',
    date: '2026-09-07',
    anchorZone: 'UTC',
    days: 1,
    duration: 60,
    ambiguity: 'reject',
    people: ['Alex', 'Jamie'].map((name, index) => ({
      id: `p${index}`,
      name,
      zone: 'UTC',
      start: '09:00',
      end: '17:00',
      weekdays: [1, 2, 3, 4, 5],
      breakEnabled: false,
      breakStart: '12:00',
      breakEnd: '13:00',
    })),
  };
}
