import type { TournamentSummary } from "../snapshots/build";
import { latestCompletedWeekStart } from "../lib/week";

export const PAGE_SIZE = 25;

export interface ListView {
  q: string;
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
  const matches = (t: TournamentSummary) => !needle || t.name.toLowerCase().includes(needle);
  const weekStart = needle ? null : (params.get("week") ?? latestCompletedWeekStart(now));
  const upcoming = all.filter((t) => t.startAt > now && matches(t)).sort((a, b) => a.startAt - b.startAt);
  const past = all
    .filter((t) => t.startAt <= now && matches(t) && (weekStart === null || t.weekStart === weekStart))
    .sort((a, b) => b.startAt - a.startAt);
  const totalPages = Math.max(1, Math.ceil(past.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(params.get("page"))) || 1), totalPages);
  return { q, weekStart, page, totalPages, upcoming, rows: past.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
}
