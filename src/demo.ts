import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { preset } from './shared/presets.js';
import { planMeeting } from './server/planner.js';
const atlantic = planMeeting({ ...preset(), date: '2026-09-07' });
assert(atlantic.slots.length > 0);
const rejected = planMeeting(preset('clocks'));
assert.equal(rejected.issues[0].kind, 'fold');
const earlier = planMeeting({ ...preset('clocks'), ambiguity: 'earlier' });
const later = planMeeting({ ...preset('clocks'), ambiguity: 'later' });
assert(earlier.totalMatches > later.totalMatches);
assert.equal(earlier.days[0].minutes, 1500);
const proof = JSON.stringify(
  {
    atlantic: { matches: atlantic.totalMatches, best: atlantic.slots[0] },
    repeatedHour: {
      withoutChoice: rejected.issues[0].message,
      earlierMatches: earlier.totalMatches,
      laterMatches: later.totalMatches,
      actualDayHours: earlier.days[0].minutes / 60,
    },
  },
  null,
  2,
);
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/clock-proof.json', proof + '\n');
console.log(proof);
