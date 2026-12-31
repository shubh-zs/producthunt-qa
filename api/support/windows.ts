/**
 * Product Hunt's "day" runs midnight → midnight America/Los_Angeles.
 * Deterministic tests query FROZEN past windows: live data drifts (new launches
 * shift offsets) and today's vote counts are hidden for the first hours.
 */

export type IsoDate = `${number}-${number}-${number}`;

/** Calendar date in America/Los_Angeles for an instant (the Product Hunt "day"). */
export function pacificDateOf(instant: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant) as IsoDate;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10) as IsoDate;
}

/** UTC offset (minutes) of America/Los_Angeles at a given instant: -480 (PST) or -420 (PDT). */
function losAngelesOffsetMinutes(utcMs: number): number {
  const tzName =
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', timeZoneName: 'shortOffset' })
      .formatToParts(new Date(utcMs))
      .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-8';
  const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(tzName);
  if (!match) return 0;
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

/** The UTC instant of 00:00 Pacific on the given calendar date. */
export function pacificMidnight(date: IsoDate): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const probe = Date.UTC(y, m - 1, d, 12); // midday avoids DST-transition ambiguity
  return new Date(Date.UTC(y, m - 1, d) - losAngelesOffsetMinutes(probe) * 60_000);
}

export interface Window {
  postedAfter: string;
  postedBefore: string;
}

/** One Product Hunt launch day as a [postedAfter, postedBefore) window. */
export function pacificDay(date: IsoDate): Window {
  const start = pacificMidnight(date);
  return { postedAfter: start.toISOString(), postedBefore: pacificMidnight(addDays(date, 1)).toISOString() };
}

/**
 * Same day, but with postedBefore pulled back 1 s. Needed because the API treats
 * BOTH bounds as inclusive (F-16): without this, launches stamped exactly at the
 * next day's 00:00 PT leak into this day's results.
 */
export function pacificDayExclusive(date: IsoDate): Window {
  const { postedAfter, postedBefore } = pacificDay(date);
  return { postedAfter, postedBefore: new Date(Date.parse(postedBefore) - 1000).toISOString() };
}

/** The same instant written with an explicit Pacific offset, e.g. 2026-12-16T00:00:00-08:00. */
export function toPacificOffset(iso: string): string {
  const ms = Date.parse(iso);
  const offset = losAngelesOffsetMinutes(ms);
  const local = new Date(ms + offset * 60_000).toISOString().slice(0, 19);
  const sign = offset <= 0 ? '-' : '+';
  const abs = Math.abs(offset);
  return `${local}${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

/** Minutes between `now` and the closest Pacific midnight (either side). */
export function minutesFromPacificMidnight(now: Date = new Date()): number {
  const today = pacificDateOf(now);
  const start = pacificMidnight(today).getTime();
  const end = pacificMidnight(addDays(today, 1)).getTime();
  return Math.min(now.getTime() - start, end - now.getTime()) / 60_000;
}

/**
 * Frozen reference day for deterministic assertions. Chosen because it is well in
 * the past (counts settled) and large enough to page through; the smoke test
 * re-asserts the size precondition so a thin window can never yield a vacuous pass.
 */
export const FROZEN_DAY: IsoDate = (process.env.PH_FROZEN_DAY?.trim() || '2026-12-16') as IsoDate; // overridable in CI
export const MIN_WINDOW_POSTS = 25;
