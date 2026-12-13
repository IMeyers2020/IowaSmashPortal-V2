/** Players need at least this many sets played to be ranked. */
export const MIN_RANKED_SETS = 10;

export interface RankInput {
  id: number;
  gamerTag: string;
  region: string | null;
  setsWon: number;
  setsPlayed: number;
  winRate: number | null;
}
export type Ranked = RankInput & { winRate: number; rank: number };

/** Pure: order by Win Rate, then sets played, then name; only 10+ set players are ranked. */
export function rankPlayers(players: RankInput[]): Ranked[] {
  return players
    .filter((p): p is RankInput & { winRate: number } => p.winRate !== null && p.setsPlayed >= MIN_RANKED_SETS)
    .sort((a, b) => b.winRate - a.winRate || b.setsPlayed - a.setsPlayed || a.gamerTag.localeCompare(b.gamerTag) || a.id - b.id)
    .map((p, i) => ({ ...p, rank: i + 1 }));
}
