import type { RawEvent, RawSet } from "../ingest/raw";

export interface UpsetSide {
  playerId: number | null;
  gamerTag: string;
  seed: number;
}
export interface Upset {
  setId: string;
  /** Winner's seed number minus loser's; always positive. */
  gap: number;
  round: number;
  winner: UpsetSide;
  loser: UpsetSide;
}

/** Upsets in one event. DQs, byes, undecided sets and sets missing either seed never count. */
export function eventUpsets(event: RawEvent): Upset[] {
  const tags = new Map(event.standings.map((s) => [s.entrantId, s]));
  const out: Upset[] = [];
  for (const set of event.sets) {
    if (set.isDq || set.isBye || set.winnerEntrantId == null) continue;
    const [x, y] = set.slots;
    if (!x || !y || x.seed == null || y.seed == null) continue;
    const [w, l] = x.entrantId === set.winnerEntrantId ? [x, y] : [y, x];
    if (w.entrantId !== set.winnerEntrantId || w.seed! <= l.seed!) continue;
    const side = (e: { entrantId: number; seed: number | null }): UpsetSide => ({
      playerId: tags.get(e.entrantId)?.playerId ?? null,
      gamerTag: tags.get(e.entrantId)?.gamerTag ?? "Unknown",
      seed: e.seed!,
    });
    out.push({ setId: set.id, gap: w.seed! - l.seed!, round: set.round, winner: side(w), loser: side(l) });
  }
  return out;
}

/** Biggest seed gap first; ties go to the later bracket round (losers rounds are negative, so compare absolute value). */
export function rankUpsets<T extends Pick<Upset, "gap" | "round" | "setId">>(upsets: T[]): T[] {
  return [...upsets].sort((a, b) => b.gap - a.gap || Math.abs(b.round) - Math.abs(a.round) || a.setId.localeCompare(b.setId));
}

const isReal = (s: RawSet) => !s.isDq && !s.isBye && s.slots[0] != null && s.slots[1] != null;

/** Standings are final once they exist and no real set between two entrants is still undecided. */
export function isEventFinal(event: RawEvent): boolean {
  return event.standings.length > 0 && event.sets.every((s) => !isReal(s) || s.winnerEntrantId != null);
}
