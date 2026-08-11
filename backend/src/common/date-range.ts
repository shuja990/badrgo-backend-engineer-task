/**
 * Turns inclusive `from`/`to` date strings into a half-open timestamp range.
 *
 * A date-only bound like "2026-08-11" means the whole of that day, so the upper
 * bound becomes the start of the following day and the comparison is `< end`.
 * Using `<= 2026-08-11T00:00:00` instead would silently exclude every
 * transaction made during the day the user actually asked for.
 */
export interface TimestampRange {
  start?: Date;
  end?: Date;
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function toTimestampRange(from?: string, to?: string): TimestampRange {
  const range: TimestampRange = {};

  if (from) {
    range.start = new Date(from);
  }

  if (to) {
    const end = new Date(to);
    if (DATE_ONLY_PATTERN.test(to)) {
      end.setUTCDate(end.getUTCDate() + 1);
    }
    range.end = end;
  }

  return range;
}
