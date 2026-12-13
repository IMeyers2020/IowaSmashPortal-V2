import type { RawEvent, RawTournament } from "../ingest/raw";
import { weekStartOf } from "../lib/week";
import { REGIONS } from "../regions/config";
import { configRegionResolver, deriveRegion } from "../regions/derive";
import { rankPlayers } from "../stats/rankings";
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
}

const cosmeticSlug = (slug: string) => slug.replace(/^tournament\//, "");

function primaryEvent(t: RawTournament): RawEvent | undefined {
  return [...t.events].sort((a, b) => b.numEntrants - a.numEntrants)[0];
}

/** Pure: raw StartGG data in, Snapshot files (path -> JSON text) out. */
export function buildSnapshots(raws: RawTournament[], opts: { generatedAt: string; resolver?: RegionResolver }): Record<string, string> {
  const files: Record<string, string> = {};
  const iowa = raws.filter((t) => t.addrState === "IA").sort((a, b) => b.startAt - a.startAt || b.id - a.id);
  const summaries: TournamentSummary[] = [];
  const players = computePlayers(raws, { resolver: opts.resolver ?? configRegionResolver(REGIONS) });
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

  for (const p of players) files[`players/${p.id}.json`] = JSON.stringify(playerSnapshot(p, tournamentById));
  const playerIndex: PlayerIndexEntry[] = players
    .map((p) => ({ id: p.id, slug: playerSlug(p.gamerTag), gamerTag: p.gamerTag, region: p.region }))
    .sort((a, b) => a.gamerTag.localeCompare(b.gamerTag) || a.id - b.id);
  files["players/index.json"] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, players: playerIndex });
  files["tournaments/index.json"] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, tournaments: summaries });
  files["regions/index.json"] = JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    regions: REGIONS.map((r) => ({ slug: r.slug, name: r.name })),
  });
  addRankings(files, raws, opts);
  files["manifest.json"] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, dataUpdatedAt: opts.generatedAt });
  return files;
}

/** Override merge point: Main/Secondary/Region Overrides are applied here once they exist (they default to StartGG's answer). */
function playerSnapshot(p: PlayerStats, tournaments: Map<number, RawTournament>): PlayerSnapshot {
  return {
    id: p.id,
    slug: playerSlug(p.gamerTag),
    gamerTag: p.gamerTag,
    region: p.region,
    main: null,
    secondary: null,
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
function addRankings(files: Record<string, string>, raws: RawTournament[], opts: { generatedAt: string; resolver?: RegionResolver }) {
  const thisYear = +new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric" }).format(new Date(opts.generatedAt));
  const resolver = opts.resolver ?? configRegionResolver(REGIONS);
  // Stamp with the newest data covered, not the build time, so unchanged rankings keep an identical hash.
  const latest = Math.max(0, ...raws.filter((t) => t.addrState === "IA").map((t) => t.startAt));
  const asOf = latest ? new Date(latest * 1000).toISOString() : opts.generatedAt;
  const periods: Record<RankingPeriod, { year: number | null; setYears?: { from: number; to: number } }> = {
    "this-year": { year: thisYear, setYears: { from: thisYear, to: thisYear } },
    "last-year": { year: thisYear - 1, setYears: { from: thisYear - 1, to: thisYear - 1 } },
    "all-time": { year: null },
  };
  for (const period of PERIODS) {
    const { year, setYears } = periods[period];
    const ranked = rankPlayers(computePlayers(raws, { resolver, setYears }));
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
