import { MIN_RANKED_SETS, rankPlayers, type RankInput } from "../../src/stats/rankings";

const p = (id: number, tag: string, won: number, played: number, region: string | null = null): RankInput => ({
  id, gamerTag: tag, region, setsWon: won, setsPlayed: played, winRate: played ? won / played : null,
});

describe("rankPlayers", () => {
  it("orders by Win Rate, then sets played, then name", () => {
    const ranked = rankPlayers([
      p(1, "Zed", 10, 20), // 0.5
      p(2, "Amy", 5, 10),  // 0.5, fewer sets
      p(3, "Bob", 5, 10),  // 0.5, same sets: name breaks the tie
      p(4, "Top", 9, 10),  // 0.9
    ]);
    expect(ranked.map((r) => r.gamerTag)).toEqual(["Top", "Zed", "Amy", "Bob"]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
  });

  it("more sets played wins a Win Rate tie", () => {
    const ranked = rankPlayers([p(1, "A", 5, 10), p(2, "B", 10, 20)]);
    expect(ranked[0].gamerTag).toBe("B");
  });

  it("only ranks players with 10+ sets", () => {
    expect(MIN_RANKED_SETS).toBe(10);
    const ranked = rankPlayers([p(1, "Lucky", 9, 9), p(2, "Edge", 5, 10)]);
    expect(ranked.map((r) => r.gamerTag)).toEqual(["Edge"]);
  });
});
