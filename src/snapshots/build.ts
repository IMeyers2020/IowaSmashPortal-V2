import type { RawEvent, RawTournament } from "../ingest/raw";
import type { OverrideMap } from "../overrides/model";
import { weekStartOf } from "../lib/week";
import { REGIONS } from "../regions/config";
import { configRegionResolver, deriveRegion } from "../regions/derive";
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
export function buildSnapshots(raws: RawTournament[], opts: { generatedAt: string; resolver?: RegionResolver; overrides?: OverrideMap }): Record<string, string> {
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
