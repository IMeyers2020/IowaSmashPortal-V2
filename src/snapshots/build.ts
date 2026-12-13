import type { RawEvent, RawTournament } from "../ingest/raw";
import { weekStartOf } from "../lib/week";
import { REGIONS } from "../regions/config";
import { deriveRegion } from "../regions/derive";

export const SCHEMA_VERSION = 1;

export interface StandingRow {
  placement: number;
  playerId: number | null;
  gamerTag: string;
  seed: number | null;
  /** Seed minus placement; positive means the player finished better than seeded. */
  delta: number | null;
}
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
export function buildSnapshots(raws: RawTournament[], opts: { generatedAt: string }): Record<string, string> {
  const files: Record<string, string> = {};
  const iowa = raws.filter((t) => t.addrState === "IA").sort((a, b) => b.startAt - a.startAt || b.id - a.id);
  const summaries: TournamentSummary[] = [];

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
        }))
        .sort((a, b) => a.placement - b.placement),
    };
    files[`tournaments/${t.id}.json`] = JSON.stringify(snapshot);
  }

  files["tournaments/index.json"] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, tournaments: summaries });
  files["regions/index.json"] = JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    regions: REGIONS.map((r) => ({ slug: r.slug, name: r.name })),
  });
  files["manifest.json"] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, dataUpdatedAt: opts.generatedAt });
  return files;
}
