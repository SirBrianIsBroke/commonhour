import { describe, expect, it } from 'vitest';
import { calendar, escapeText, foldLine } from '../src/server/calendar.js';
import { ProposalStore } from '../src/server/store.js';
import { planMeeting } from '../src/server/planner.js';
import { randomUUID } from 'node:crypto';
import { brief } from './fixtures.js';

describe('portable calendar files', () => {
  it('escapes newlines and separators so user text cannot inject calendar properties', () => {
    expect(escapeText('Hello, team;\\\r\nATTENDEE:evil\u0000')).toBe(
      'Hello\\, team\\;\\\\\\nATTENDEE:evil',
    );
  });
  it('folds by UTF-8 octets without splitting emoji or losing text', () => {
    const original = `SUMMARY:${'mañana 🌎'.repeat(30)}`;
    const folded = foldLine(original);
    expect(folded.replace(/\r\n /g, '')).toBe(original);
    expect(folded.split('\r\n').every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(folded).not.toContain('�');
  });
  it('exports stable UID, UTC endpoints, CRLF, and tentative status without sending invites', () => {
    const store = new ProposalStore();
    try {
      const input = brief();
      const start = planMeeting(input).slots[0].start;
      const proposal = store.save('owner', input, start, randomUUID()).proposal;
      const output = calendar(proposal);
      expect(output).toBe(calendar(store.get('owner', proposal.id)));
      expect(output).toContain(`UID:${proposal.id}@commonhour.local\r\n`);
      expect(output).toContain('DTSTART:20260907T123000Z\r\nDTEND:20260907T133000Z');
      expect(output).toContain('STATUS:TENTATIVE');
      expect(output).not.toContain('METHOD:REQUEST');
      expect(output).not.toContain('ATTENDEE:');
      expect(output.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
      expect(output.endsWith('END:VCALENDAR\r\n')).toBe(true);
    } finally {
      store.close();
    }
  });
});
