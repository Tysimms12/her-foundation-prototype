import { addDays, dayKeyOf, timestampOf, weekdayOf, hhmmToMinutes, minutesToHHMM, partsInZone } from '../../src/domain/time';

const NY = 'America/New_York';
const iso = (s: string) => Date.parse(s);

describe('HER day boundary', () => {
  it('keeps the early morning in the previous day (overnight shift)', () => {
    const boundary = 4 * 60;
    // 02:30 local on Jan 12 belongs to the day that began on Jan 11.
    expect(dayKeyOf(timestampOf('2027-01-12', 2 * 60 + 30, NY), NY, boundary)).toBe('2027-01-11');
    expect(dayKeyOf(timestampOf('2027-01-12', 4 * 60, NY), NY, boundary)).toBe('2027-01-12');
    expect(dayKeyOf(timestampOf('2027-01-12', 23 * 60 + 59, NY), NY, boundary)).toBe('2027-01-12');
  });

  it('is configurable, including an afternoon boundary for a night worker', () => {
    const boundary = 14 * 60;
    expect(dayKeyOf(timestampOf('2027-01-12', 13 * 60 + 59, NY), NY, boundary)).toBe('2027-01-11');
    expect(dayKeyOf(timestampOf('2027-01-12', 14 * 60, NY), NY, boundary)).toBe('2027-01-12');
  });

  it('a midnight boundary behaves like a calendar day', () => {
    expect(dayKeyOf(timestampOf('2027-01-12', 0, NY), NY, 0)).toBe('2027-01-12');
    expect(dayKeyOf(timestampOf('2027-01-12', 23 * 60 + 59, NY), NY, 0)).toBe('2027-01-12');
  });

  it('holds across the March 14, 2027 clock change (US spring forward)', () => {
    const boundary = 4 * 60;
    // 01:59 EST is the last minute before the clocks jump to 03:00 EDT.
    const beforeJump = iso('2027-03-14T06:59:00Z');
    const afterJump = iso('2027-03-14T07:00:00Z');
    expect(partsInZone(beforeJump, NY).hour).toBe(1);
    expect(partsInZone(afterJump, NY).hour).toBe(3);
    expect(dayKeyOf(beforeJump, NY, boundary)).toBe('2027-03-13');
    expect(dayKeyOf(afterJump, NY, boundary)).toBe('2027-03-13'); // 03:00 is still before 04:00
    expect(dayKeyOf(iso('2027-03-14T08:00:00Z'), NY, boundary)).toBe('2027-03-14'); // 04:00 EDT
  });

  it('holds across the November 7, 2027 clock change (US fall back), both 01:30s', () => {
    const boundary = 4 * 60;
    const firstOneThirty = iso('2027-11-07T05:30:00Z'); // 01:30 EDT
    const secondOneThirty = iso('2027-11-07T06:30:00Z'); // 01:30 EST
    expect(partsInZone(firstOneThirty, NY).hour).toBe(1);
    expect(partsInZone(secondOneThirty, NY).hour).toBe(1);
    expect(dayKeyOf(firstOneThirty, NY, boundary)).toBe('2027-11-06');
    expect(dayKeyOf(secondOneThirty, NY, boundary)).toBe('2027-11-06');
    expect(dayKeyOf(iso('2027-11-07T09:00:00Z'), NY, boundary)).toBe('2027-11-07'); // 04:00 EST
  });

  it('an event that runs through midnight belongs to the day it starts in', () => {
    const start = timestampOf('2027-01-12', 19 * 60, NY);
    const end = timestampOf('2027-01-13', 7 * 60, NY);
    expect(dayKeyOf(start, NY, 4 * 60)).toBe('2027-01-12');
    expect(dayKeyOf(end, NY, 4 * 60)).toBe('2027-01-13');
    expect(end).toBeGreaterThan(start);
  });

  it('timestampOf round-trips wall-clock time in another zone', () => {
    const ts = timestampOf('2027-06-01', 8 * 60 + 15, 'Asia/Tokyo');
    expect(partsInZone(ts, 'Asia/Tokyo')).toMatchObject({ year: 2027, month: 6, day: 1, hour: 8, minute: 15 });
  });
});

describe('day arithmetic', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
  it('knows weekdays', () => {
    expect(weekdayOf('2027-01-31')).toBe(0); // Sunday
    expect(weekdayOf('2027-01-18')).toBe(1);
  });
  it('parses and formats time inputs', () => {
    expect(hhmmToMinutes('04:00')).toBe(240);
    expect(hhmmToMinutes('24:00')).toBeNull();
    expect(hhmmToMinutes('nope')).toBeNull();
    expect(minutesToHHMM(75)).toBe('01:15');
  });
});
