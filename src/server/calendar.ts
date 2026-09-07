import type { Proposal } from '../shared/types.js';
export function escapeText(text: string) {
  return text
    .split('')
    .filter(
      (char) => (char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127) || '\t\r\n'.includes(char),
    )
    .join('')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}
export function foldLine(line: string) {
  let result = '',
    bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}
const stamp = (instant: string) =>
  new Date(instant)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
export function calendar(proposal: Proposal) {
  const description = [
    'Planned with Commonhour. This file does not confirm anyone’s calendar availability.',
    ...proposal.slot.views.map(
      (view) =>
        `${view.name}: ${view.date} ${view.startTime}–${view.endDate !== view.date ? `${view.endDate} ` : ''}${view.endTime} ${view.zone} (UTC${view.startOffset}${view.startOffset !== view.endOffset ? ` → UTC${view.endOffset}` : ''})`,
    ),
  ].join('\n');
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//SIRBRIANS FORGE//Commonhour//EN',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:${proposal.id}@commonhour.local`,
      `DTSTAMP:${stamp(proposal.createdAt)}`,
      `DTSTART:${stamp(proposal.slot.start)}`,
      `DTEND:${stamp(proposal.slot.end)}`,
      `SUMMARY:${escapeText(proposal.title)}`,
      `DESCRIPTION:${escapeText(description)}`,
      'STATUS:TENTATIVE',
      'TRANSP:OPAQUE',
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(foldLine)
      .join('\r\n') + '\r\n'
  );
}
