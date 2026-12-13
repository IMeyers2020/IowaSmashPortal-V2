const TZ = "America/Chicago";
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" });

/** Monday (YYYY-MM-DD, Central) of the Week containing the given Unix-seconds instant. */
export function weekStartOf(unixSeconds: number): string {
  const parts = Object.fromEntries(fmt.formatToParts(new Date(unixSeconds * 1000)).map((p) => [p.type, p.value]));
  const daysSinceMonday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday);
  const d = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day - daysSinceMonday));
  return d.toISOString().slice(0, 10);
}

/** Monday of the most recent fully completed Week as of `unixSeconds`. */
export function latestCompletedWeekStart(unixSeconds: number): string {
  const d = new Date(weekStartOf(unixSeconds) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 7);
  return d.toISOString().slice(0, 10);
}

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** YYYY-MM-DD (Central) of a Unix-seconds instant. */
export const centralDay = (unixSeconds: number): string => dayFmt.format(new Date(unixSeconds * 1000));

/** A tournament is upcoming until its start day (Central) is over, so one happening today still counts. */
export const isUpcoming = (startAt: number, now: number): boolean => centralDay(startAt) >= centralDay(now);
