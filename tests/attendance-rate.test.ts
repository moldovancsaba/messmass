// tests/attendance-rate.test.ts
// WHAT: Only events with both numbers go into the rate.

import { per100Attendees } from '@/lib/attendanceRate';
import { readDriveSummary } from '@/lib/hashtagReport/measured';

const matches = [
  { attendance: 1000, seen: 50 },
  { attendance: 9000, seen: 0 },
  { seen: 400 },
] as Array<{ attendance?: number; seen: number }>;

test('events missing either number are left out', () => {
  expect(per100Attendees(matches, (m) => m.seen)).toEqual({ per100: 5, people: 50, attendance: 1000, events: 1 });
  expect(per100Attendees(matches.slice(1), (m) => m.seen)).toBeNull();
});

test('each event keeps the people seen in its photos', () => {
  expect(readDriveSummary({ events: [{ _id: 'e1', count: 2, people: 7 }] }).peopleByEvent.get('e1')).toBe(7);
});
