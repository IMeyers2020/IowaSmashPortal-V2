import type { RawEvent, RawTournament } from "../ingest/raw";
import type { OverrideMap } from "../overrides/model";
import { latestCompletedWeekStart, weekStartOf } from "../lib/week";
import { REGIONS } from "../regions/config";
import { configRegionResolver, deriveRegion } from "../regions/derive";
import { rankPlayers } from "../stats/rankings";
import { eventUpsets, isEventFinal, rankUpsets, type Upset } from "../stats/upsets";
import { computePlayers, type PlayerStats, type RegionResolver } from "../stats/players";

export const SCHEMA_VERSION = 1;

export interface StandingRow {
  placement: number;
  playerId: number | null;
  gamerTag: string;
  seed: number | null;
  /** Seed minus placement; positive means the player finished better than seeded. */
  delta: number | null;
  /** True when this attendee has a Player page (an Iowa Player); otherwise show without a link. */
  iowaPlayer: boolean;
}
export interface PlayerIndexEntry {
  id: number;
  slug: string;
  gamerTag: string;
  region: string | null;
}
export interface PlayerSnapshot extends PlayerIndexEntry {
  main: string | null;
  secondary: string | null;
  startggUrl: string;
  setsWon: number;
  setsPlayed: number;
  winRate: number | null;
  tournaments: number;
  bestPlacement: number;
  firstYear: number;
  history: Array<{ tournamentId: number; tournamentSlug: string; tournamentName: string; startAt: number; placement: number; seed: number | null }>;
}
export const playerSlug = (tag: string) =>
  tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "player";

export interface TournamentSummary {
  id: number;
  slug: string;
  name: string;
  startAt: number;
  weekStart: string;
  city: string | null;
  /** Region slug, or null for online/unmappable events. */
  region: string | null;
  entrants: number;
}
export interface TournamentSnapshot extends Omit<TournamentSummary, "weekStart" | "entrants"> {
  venue: string | null;
  startggUrl: string;
  standings: StandingRow[];
  /** Top 5 Upsets of the tournament (any event size). */
  upsets: TournamentUpset[];
}
export interface TournamentUpset extends Upset {
  eventName: string;
}
export interface WeekUpset extends TournamentUpset {
  tournamentId: number;
  tournamentSlug: string;
  tournamentName: string;
  region: string | null;
}
export interface WeekWinner {
  tournamentId: number;
  tournamentSlug: string;
  tournamentName: string;
  region: string | null;
  eventName: string;
  entrants: number;
  playerId: number | null;
  gamerTag: string;
}
export interface WeekSnapshot {
  schemaVersion: number;
  weekStart: string;
  inProgress: boolean;
  /** Qualifying tournaments only (at least one event with MIN_WEEKLY_ENTRANTS+ entrants). */
  tournaments: Array<{ id: number; slug: string; name: string; region: string | null; startAt: number }>;
  /** Empty while the Week is in progress. */
  winners: WeekWinner[];
  /** Ranked; per Region (and statewide) only the top 5 are kept so the client can filter by Region and still show 5. */
  upsets: WeekUpset[];
}

export const MIN_WEEKLY_ENTRANTS = 8;
export const TOP_UPSETS = 5;

const cosmeticSlug = (slug: string) => slug.replace(/^tournament\//, "");

function primaryEvent(t: RawTournament): RawEvent | undefined {
  return [...t.events].sort((a, b) => b.numEntrants - a.numEntrants)[0];
}

/** Pure: raw StartGG data in, Snapshot files (path -> JSON text) out. */
/**
 * Extension point for Game Snapshots (e.g. the Daily Player Game pool). Receives the Override-merged
 * players, so it is re-run on every rebuild, including after a main or Region Override changes.
 */
export type SnapshotExtension = (ctx: { players: PlayerStats[]; overrides: OverrideMap; generatedAt: string }) => Record<string, string>;

export function buildSnapshots(raws: RawTournament[], opts: { generatedAt: string; resolver?: RegionResolver; overrides?: OverrideMap; extensions?: SnapshotExtension[] }): Record<string, string> {
  const files: Record<string, string> = {};
  const iowa = raws.filter((t) => t.addrState === "IA").sort((a, b) => b.startAt - a.startAt || b.id - a.id);
  const summaries: TournamentSummary[] = [];
  const overrides = opts.overrides ?? {};
  const knownRegions = new Set(REGIONS.map((r) => r.slug));
  const regionOverrides: Record<number, string> = {};
  for (const [id, o] of Object.entries(overrides)) if (o.region && knownRegions.has(o.region)) regionOverrides[+id] = o.region;
  const players = computePlayers(raws, { resolver: opts.resolver ?? configRegionResolver(REGIONS), regionOverrides });
  const iowaIds = new Set(players.map((p) => p.id));
  const tournamentById = new Map(iowa.map((t) => [t.id, t]));

  for (const t of iowa) {
    const event = primaryEvent(t);
    const region = deriveRegion(t, REGIONS);
    summaries.push({
      id: t.id,
      slug: cosmeticSlug(t.slug),
      name: t.name,
      startAt: t.startAt,
      weekStart: weekStartOf(t.startAt),
      city: t.city,
      region,
      entrants: event?.numEntrants ?? 0,
    });
    const snapshot: TournamentSnapshot = {
      id: t.id,
      slug: cosmeticSlug(t.slug),
      name: t.name,
      startAt: t.startAt,
      city: t.city,
      region,
      venue: t.venueName,
      startggUrl: `https://www.start.gg/${t.slug}`,
      upsets: rankUpsets(t.events.flatMap((e) => eventUpsets(e).map((u) => ({ ...u, eventName: e.name })))).slice(0, TOP_UPSETS),
      standings: (event?.standings ?? [])
        .map((s) => ({
          placement: s.placement,
          playerId: s.playerId,
          gamerTag: s.gamerTag,
          seed: s.seed,
          delta: s.seed == null ? null : s.seed - s.placement,
          iowaPlayer: s.playerId != null && iowaIds.has(s.playerId),
        }))
        .sort((a, b) => a.placement - b.placement),
    };
    files[`tournaments/${t.id}.json`] = JSON.stringify(snapshot);
  }

  for (const p of players) files[`players/${p.id}.json`] = JSON.stringify(playerSnapshot(p, tournamentById, overrides[p.id]));
  const playerIndex: PlayerIndexEntry[] = players
    .map((p) => ({ id: p.id, slug: playerSlug(p.gamerTag), gamerTag: p.gamerTag, region: p.region }))
    .sort((a, b) => a.gamerTag.localeCompare(b.gamerTag) || a.id - b.id);
  files["players/index.json"] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, players: playerIndex });
  files["tournaments/index.json"] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, tournaments: summaries });
  files["regions/index.json"] = JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    regions: REGIONS.map((r) => ({ slug: r.slug, name: r.name })),
  });
  addRankings(files, raws, { ...opts, regionOverrides });
  Object.assign(files, buildWeeks(iowa, summaries, opts.generatedAt));
  for (const ext of opts.extensions ?? []) Object.assign(files, ext({ players, overrides, generatedAt: opts.generatedAt }));
  files["manifest.json"] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, dataUpdatedAt: opts.generatedAt });
  return files;
}

/** Override merge point: Main/Secondary win over StartGG (which has no character data yet); Region is merged in computePlayers. */
function playerSnapshot(p: PlayerStats, tournaments: Map<number, RawTournament>, override?: { main?: string; secondary?: string }): PlayerSnapshot {
  return {
    id: p.id,
    slug: playerSlug(p.gamerTag),
    gamerTag: p.gamerTag,
    region: p.region,
    main: override?.main ?? null,
    secondary: override?.secondary ?? null,
    startggUrl: `https://www.start.gg/user/${p.id}`,
    setsWon: p.setsWon,
    setsPlayed: p.setsPlayed,
    winRate: p.winRate,
    tournaments: p.tournaments,
    bestPlacement: p.bestPlacement,
    firstYear: p.firstYear,
    history: p.history.map((h) => {
      const t = tournaments.get(h.tournamentId)!;
      return { tournamentId: h.tournamentId, tournamentSlug: cosmeticSlug(t.slug), tournamentName: t.name, startAt: h.startAt, placement: h.placement, seed: h.seed };
    }),
  };
}

export const PERIODS = ["this-year", "last-year", "all-time"] as const;
export type RankingPeriod = (typeof PERIODS)[number];
export interface RankingsSnapshot {
  schemaVersion: number;
  scope: string;
  period: RankingPeriod;
  /** Calendar year for this-year/last-year; null for all-time. */
  year: number | null;
  /** ISO start time of the newest Iowa tournament covered. */
  asOf: string;
  entries: Array<{ rank: number; id: number; slug: string; gamerTag: string; region: string | null; winRate: number; setsWon: number; setsPlayed: number }>;
}

/** rankings/<scope>/<period>.json for statewide and every Region. Region lists hold only players assigned to that Region. */
function addRankings(files: Record<string, string>, raws: RawTournament[], opts: { generatedAt: string; resolver?: RegionResolver; regionOverrides?: Record<number, string> }) {
  const thisYear = +new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric" }).format(new Date(opts.generatedAt));
  const resolver = opts.resolver ?? configRegionResolver(REGIONS);
  // Stamp with the newest data covered, not the build time, so unchanged rankings keep an identical hash.
  // Tournaments that have not started yet are ignored so the stamp is never in the future.
  const builtAt = Math.floor(new Date(opts.generatedAt).getTime() / 1000);
  const latest = Math.max(0, ...raws.filter((t) => t.addrState === "IA" && t.startAt <= builtAt).map((t) => t.startAt));
  const asOf = latest ? new Date(latest * 1000).toISOString() : opts.generatedAt;
  const periods: Record<RankingPeriod, { year: number | null; setYears?: { from: number; to: number } }> = {
    "this-year": { year: thisYear, setYears: { from: thisYear, to: thisYear } },
    "last-year": { year: thisYear - 1, setYears: { from: thisYear - 1, to: thisYear - 1 } },
    "all-time": { year: null },
  };
  for (const period of PERIODS) {
    const { year, setYears } = periods[period];
    const ranked = rankPlayers(computePlayers(raws, { resolver, setYears, regionOverrides: opts.regionOverrides }));
    for (const scope of ["statewide", ...REGIONS.map((r) => r.slug)]) {
      const entries = (scope === "statewide" ? ranked : ranked.filter((p) => p.region === scope)).map((p, i) => ({
        rank: i + 1, id: p.id, slug: playerSlug(p.gamerTag), gamerTag: p.gamerTag, region: p.region,
        winRate: p.winRate, setsWon: p.setsWon, setsPlayed: p.setsPlayed,
      }));
      const snap: RankingsSnapshot = { schemaVersion: SCHEMA_VERSION, scope, period, year, asOf, entries };
      files[`rankings/${scope}/${period}.json`] = JSON.stringify(snap);
    }
  }
}

function buildWeeks(iowa: RawTournament[], summaries: TournamentSummary[], generatedAt: string): Record<string, string> {
  const files: Record<string, string> = {};
  if (iowa.length === 0) return files;
  const now = Math.floor(new Date(generatedAt).getTime() / 1000);
  const currentWeek = weekStartOf(now);
  const summaryById = new Map(summaries.map((s) => [s.id, s]));
  const byWeek = new Map<string, RawTournament[]>();
  for (const t of iowa) {
    const w = weekStartOf(t.startAt);
    if (w > currentWeek) continue; // upcoming tournaments are not in Weekly Stats yet
    byWeek.set(w, [...(byWeek.get(w) ?? []), t]);
  }
  if (byWeek.size === 0) return files;
  const weeks: string[] = [];
  for (let w = [...byWeek.keys()].sort()[0]; w <= currentWeek; ) {
    weeks.push(w);
    const d = new Date(w + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 7);
    w = d.toISOString().slice(0, 10);
  }
  for (const weekStart of weeks) {
    const inProgress = weekStart === currentWeek;
    const ts = (byWeek.get(weekStart) ?? []).sort((a, b) => a.startAt - b.startAt || a.id - b.id);
    const winners: WeekWinner[] = [];
    const upsets: WeekUpset[] = [];
    for (const t of ts) {
      const sum = summaryById.get(t.id)!;
      const ctx = { tournamentId: t.id, tournamentSlug: sum.slug, tournamentName: t.name, region: sum.region };
      for (const e of t.events) {
        if (e.numEntrants < MIN_WEEKLY_ENTRANTS) continue;
        for (const u of eventUpsets(e)) upsets.push({ ...u, ...ctx, eventName: e.name });
        const first = e.standings.find((s) => s.placement === 1);
        if (!inProgress && first && isEventFinal(e)) {
          winners.push({ ...ctx, eventName: e.name, entrants: e.numEntrants, playerId: first.playerId, gamerTag: first.gamerTag });
        }
      }
    }
    const ranked = rankUpsets(upsets);
    const kept = new Set<WeekUpset>(ranked.slice(0, TOP_UPSETS));
    const perRegion = new Map<string, number>();
    for (const u of ranked) {
      if (!u.region) continue;
      const n = perRegion.get(u.region) ?? 0;
      if (n < TOP_UPSETS) kept.add(u);
      perRegion.set(u.region, n + 1);
    }
    const snapshot: WeekSnapshot = {
      schemaVersion: SCHEMA_VERSION,
      weekStart,
      inProgress,
      tournaments: ts.filter((t) => t.events.some((e) => e.numEntrants >= MIN_WEEKLY_ENTRANTS)).map((t) => ({ id: t.id, slug: summaryById.get(t.id)!.slug, name: t.name, region: summaryById.get(t.id)!.region, startAt: t.startAt })),
      winners,
      upsets: ranked.filter((u) => kept.has(u)),
    };
    files[`weeks/${weekStart}.json`] = JSON.stringify(snapshot);
  }
  files["weeks/index.json"] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, weeks, currentWeek, latestCompleted: latestCompletedWeekStart(now) });
  return files;
}
