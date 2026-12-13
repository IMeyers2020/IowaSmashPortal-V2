import type { RawTournament } from "../ingest/raw";
import { REGIONS } from "../regions/config";
import { configRegionResolver } from "../regions/derive";
import { computePlayers, type PlayerStats } from "../stats/players";
import type { OverrideField, PlayerOverrides } from "./model";
import type { PlayerRecord } from "./store";

export interface AdminPlayerRow {
  id: number;
  gamerTag: string;
  /** Effective Region slug (Override or derived). */
  region: string | null;
  /** Iowa Player once Overrides are merged. */
  iowaPlayer: boolean;
  hasOverride: boolean;
}
export interface EditorRow {
  derived: string | null;
  basis: string;
  override: string | null;
  effective: string | null;
}

const CHARACTER_BASIS = "No StartGG character data";
const REGION_BASIS = { "startgg-location": "StartGG location", "most-tournaments": "Most tournaments attended", none: "No Region" } as const;

/** Every player seen at an Iowa Tournament (Iowa Players or not), with StartGG-derived values only. */
export const allPlayers = (raws: RawTournament[]): PlayerStats[] =>
  computePlayers(raws, { resolver: configRegionResolver(REGIONS), includeNonIowa: true });

const hasAny = (o: PlayerOverrides | undefined) => !!(o?.main || o?.secondary || o?.region);

export function searchPlayers(
  players: PlayerStats[],
  overrides: Record<number, PlayerOverrides>,
  q: { text?: string; hasOverride?: boolean; noRegion?: boolean; limit?: number },
): AdminPlayerRow[] {
  const text = q.text?.trim().toLowerCase();
  const rows: AdminPlayerRow[] = [];
  for (const p of players) {
    if (text && !p.gamerTag.toLowerCase().includes(text) && String(p.id) !== text) continue;
    const o = overrides[p.id];
    const region = o?.region ?? p.derivedRegion;
    if (q.hasOverride && !hasAny(o)) continue;
    if (q.noRegion && region) continue;
    rows.push({ id: p.id, gamerTag: p.gamerTag, region, iowaPlayer: p.startggIowa || !!o?.region, hasOverride: hasAny(o) });
  }
  return rows.sort((a, b) => a.gamerTag.localeCompare(b.gamerTag) || a.id - b.id).slice(0, q.limit ?? 50);
}

export function editorRows(p: PlayerStats, record: PlayerRecord): Record<OverrideField, EditorRow> {
  const row = (derived: string | null, basis: string, override: string | undefined): EditorRow => ({
    derived, basis, override: override ?? null, effective: override ?? derived,
  });
  return {
    main: row(null, CHARACTER_BASIS, record.main),
    secondary: row(null, CHARACTER_BASIS, record.secondary),
    region: row(p.derivedRegion, REGION_BASIS[p.regionBasis], record.region),
  };
}
