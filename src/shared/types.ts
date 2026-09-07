export type Ambiguity = 'reject' | 'earlier' | 'later';
export type Person = {
  id: string;
  name: string;
  zone: string;
  start: string;
  end: string;
  weekdays: number[];
  breakEnabled: boolean;
  breakStart: string;
  breakEnd: string;
};
export type Brief = {
  title: string;
  date: string;
  anchorZone: string;
  days: number;
  duration: number;
  ambiguity: Ambiguity;
  people: Person[];
};
export type Window = { start: number; end: number };
export type LocalView = {
  personId: string;
  name: string;
  zone: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  startOffset: string;
  endOffset: string;
};
export type Slot = {
  start: string;
  end: string;
  date: string;
  bufferMinutes: number;
  views: LocalView[];
};
export type Day = {
  date: string;
  start: string;
  end: string;
  minutes: number;
  ticks: { at: number; label: string; offset: string }[];
  rows: { id: string; windows: Window[]; breaks: Window[] }[];
};
export type Issue = { person: string; message: string; kind: 'gap' | 'fold' };
export type Plan = {
  brief: Brief;
  slots: Slot[];
  totalMatches: number;
  days: Day[];
  issues: Issue[];
  warnings: string[];
  noMatchReason: string;
  computedAt: string;
};
export type Proposal = { id: string; title: string; brief: Brief; slot: Slot; createdAt: string };
export const zones = [
  ['America/New_York', 'New York'],
  ['Europe/London', 'London'],
  ['Europe/Lisbon', 'Lisbon'],
  ['Europe/Berlin', 'Berlin'],
  ['America/Los_Angeles', 'Los Angeles'],
  ['America/Bogota', 'Bogotá'],
  ['America/Chicago', 'Chicago'],
  ['Asia/Tokyo', 'Tokyo'],
  ['Asia/Kolkata', 'Kolkata'],
  ['Asia/Kathmandu', 'Kathmandu'],
  ['Australia/Sydney', 'Sydney'],
  ['Australia/Lord_Howe', 'Lord Howe'],
  ['Pacific/Auckland', 'Auckland'],
  ['Pacific/Honolulu', 'Honolulu'],
  ['UTC', 'UTC'],
] as const;
