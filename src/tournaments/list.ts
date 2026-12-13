import type { TournamentSummary } from "../snapshots/build";
import { latestCompletedWeekStart } from "../lib/week";

export const PAGE_SIZE = 25;
export const MIN_DATE = "2023-01-01";

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });
const centralDay = (unix: number) => dayFmt.format(new Date(unix * 1000));
const validDate = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) ? s : "");

export interface ListView {
  q: string;
  region: string;
  /** YYYY-MM-DD bounds (Central), empty when unset; `from` is never before MIN_DATE. */
  from: string;
  to: string;
  /** Set when browsing a single Week (no search). */
  weekStart: string | null;
  page: number;
  totalPages: number;
  upcoming: TournamentSummary[];
  rows: TournamentSummary[];
}

export function selectTournaments(all: TournamentSummary[], params: URLSearchParams, now: number): ListView {
  const q = (params.get("q") ?? "").trim();
  const needle = q.toLowerCase();
  const region = (params.get("region") ?? "").trim();
  const rawFrom = validDate(params.get("from"));
  const from = rawFrom && rawFrom < MIN_DATE ? MIN_DATE : rawFrom;
  const to = validDate(params.get("to"));
  const matches = (t: TournamentSummary) => {
    if (needle && !t.name.toLowerCase().includes(needle)) return false;
    if (region && t.region !== region) return false;
    if (from || to) {
      const day = centralDay(t.startAt);
      if ((from && day < from) || (to && day > to)) return false;
    }
    return true;
  };
  const filtered = !!(needle || region || from || to);
  const weekStart = filtered ? null : (params.get("week") ?? latestCompletedWeekStart(now));
  const upcoming = all.filter((t) => t.startAt > now && matches(t)).sort((a, b) => a.startAt - b.startAt);
  const past = all
    .filter((t) => t.startAt <= now && matches(t) && (weekStart === null || t.weekStart === weekStart))
    .sort((a, b) => b.startAt - a.startAt);
  const totalPages = Math.max(1, Math.ceil(past.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(params.get("page"))) || 1), totalPages);
  return { q, region, from, to, weekStart, page, totalPages, upcoming, rows: past.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
}
