// All times are UK time (Europe/London), including the GMT/BST change.
export const UK_TZ = "Europe/London";

/** Add months to a YYYY-MM month string. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** Latest accepted start month: the close date's month plus the offset. */
export function latestStartMonth(closeDate: string, offsetMonths: number): string {
  return addMonths(closeDate.slice(0, 7), offsetMonths);
}

/** Compare YYYY-MM strings. */
export function monthIsAfter(a: string, b: string): boolean {
  return a > b;
}

export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Offset of Europe/London from UTC, in minutes, at a given instant. */
function londonOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: UK_TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** Convert a UK wall-clock date and time to an absolute instant. */
export function ukLocalToInstant(date: string, time: string): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  // Two passes handle instants either side of a clock change.
  let guess = new Date(naive - londonOffsetMinutes(new Date(naive)) * 60000);
  guess = new Date(naive - londonOffsetMinutes(guess) * 60000);
  return guess;
}

export function formatUkDateTime(at: Date): string {
  return at.toLocaleString("en-GB", {
    timeZone: UK_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatUkDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
