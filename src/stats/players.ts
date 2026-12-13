import type { RawTournament } from "../ingest/raw";

/** Maps places to Regions. Wired to the hand-curated Region config by the Regions work (#27). */
export interface RegionResolver {
  forLocation(loc: { state: string | null; city: string | null }): string | null;
  forTournament(t: RawTournament): string | null;
}
export const NO_REGIONS: RegionResolver = { forLocation: () => null, forTournament: () => null };

export interface HistoryRow {
  tournamentId: number;
  startAt: number;
  placement: number;
  seed: number | null;
}
export interface PlayerStats {
  id: number;
  gamerTag: string;
  /** Effective Region: a Region Override if given, else the derived one. */
  region: string | null;
  /** The Region without any Override, and how it was derived. */
  derivedRegion: string | null;
  regionBasis: "startgg-location" | "most-tournaments" | "none";
  /** True when StartGG's location (not an Override) says Iowa. */
  startggIowa: boolean;
  setsWon: number;
  setsPlayed: number;
  /** null when no sets were played. */
  winRate: number | null;
  tournaments: number;
  bestPlacement: number;
  firstYear: number;
  /** Newest first. */
  history: HistoryRow[];
}

const isIowa = (state: string | null | undefined) => state?.trim().toUpperCase() === "IA" || state?.trim().toLowerCase() === "iowa";
const yearCentral = (unix: number) =>
  +new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric" }).format(new Date(unix * 1000));

/**
 * Pure: per-Iowa-Player career stats over Iowa Tournaments only.
 * An Iowa Player is one whose StartGG location is Iowa, or who has a Region Override.
 * Sets exclude DQs, byes and sets with no recorded winner; each singles event is counted separately.
 */
export function computePlayers(
  raws: RawTournament[],
  opts: {
    resolver?: RegionResolver;
    /** Region Overrides (player id -> Region slug): they win, and add non-Iowa players as Iowa Players. */
    regionOverrides?: Record<number, string>;
    /** Also return players StartGG does not place in Iowa (Admin search); they have startggIowa false. */
    includeNonIowa?: boolean;
    /** Count sets only from tournaments in these Central years (inclusive); career fields are unaffected. */
    setYears?: { from: number; to: number };
  } = {},
): PlayerStats[] {
  const resolver = opts.resolver ?? NO_REGIONS;
  const acc = new Map<
    number,
    { tag: string; tagAt: number; loc: { state: string | null; city: string | null } | null; locAt: number; won: number; played: number; history: Map<number, HistoryRow>; regionVotes: Map<string, number> }
  >();
  const get = (id: number) => {
    let a = acc.get(id);
    if (!a) acc.set(id, (a = { tag: "", tagAt: -1, loc: null, locAt: -1, won: 0, played: 0, history: new Map(), regionVotes: new Map() }));
    return a;
  };

  for (const t of raws) {
    if (t.addrState !== "IA") continue;
    const tRegion = resolver.forTournament(t);
    const attended = new Set<number>();
    for (const e of t.events) {
      const playerOf = new Map<number, number>();
      for (const s of e.standings) {
        if (s.playerId == null) continue;
        playerOf.set(s.entrantId, s.playerId);
        const a = get(s.playerId);
        if (t.startAt >= a.tagAt) { a.tag = s.gamerTag; a.tagAt = t.startAt; }
        if (s.location && t.startAt >= a.locAt) { a.loc = s.location; a.locAt = t.startAt; }
        const prev = a.history.get(t.id);
        if (!prev || s.placement < prev.placement) a.history.set(t.id, { tournamentId: t.id, startAt: t.startAt, placement: s.placement, seed: s.seed });
        if (!attended.has(s.playerId) && tRegion) a.regionVotes.set(tRegion, (a.regionVotes.get(tRegion) ?? 0) + 1);
        attended.add(s.playerId);
      }
      const inPeriod = !opts.setYears || (yearCentral(t.startAt) >= opts.setYears.from && yearCentral(t.startAt) <= opts.setYears.to);
      for (const set of inPeriod ? e.sets : []) {
        if (set.isDq || set.isBye || set.winnerEntrantId == null) continue;
        const [x, y] = set.slots;
        if (!x || !y) continue;
        const px = playerOf.get(x.entrantId), py = playerOf.get(y.entrantId);
        if (px == null || py == null) continue;
        get(px).played++; get(py).played++;
        get(playerOf.get(set.winnerEntrantId) ?? -1).won++;
      }
    }
  }
  acc.delete(-1);

  const out: PlayerStats[] = [];
  for (const [id, a] of acc) {
    const startggIowa = !!a.loc && isIowa(a.loc.state);
    const override = opts.regionOverrides?.[id];
    if (!startggIowa && !override && !opts.includeNonIowa) continue;
    const history = [...a.history.values()].sort((p, q) => q.startAt - p.startAt || q.tournamentId - p.tournamentId);
    const votes = [...a.regionVotes].sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0]));
    const fromLocation = startggIowa ? resolver.forLocation(a.loc!) : null;
    const derivedRegion = startggIowa ? (fromLocation ?? votes[0]?.[0] ?? null) : null;
    out.push({
      id,
      gamerTag: a.tag,
      region: override ?? derivedRegion,
      derivedRegion,
      regionBasis: fromLocation ? "startgg-location" : derivedRegion ? "most-tournaments" : "none",
      startggIowa,
      setsWon: a.won,
      setsPlayed: a.played,
      winRate: a.played === 0 ? null : a.won / a.played,
      tournaments: history.length,
      bestPlacement: Math.min(...history.map((h) => h.placement)),
      firstYear: Math.min(...history.map((h) => yearCentral(h.startAt))),
      history,
    });
  }
  return out.sort((p, q) => p.id - q.id);
}
