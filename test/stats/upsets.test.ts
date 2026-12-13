import { eventUpsets, rankUpsets, isEventFinal } from "../../src/stats/upsets";
import type { RawEvent, RawSet } from "../../src/ingest/raw";

const standings = [1, 2, 3, 4].map((n) => ({ placement: n, entrantId: n, playerId: 100 + n, gamerTag: `P${n}`, seed: n }));
const set = (over: Partial<RawSet> & { winner: number; a: [number, number | null]; b: [number, number | null] }): RawSet => ({
  id: over.id ?? "s", round: over.round ?? 1, winnerEntrantId: over.winner, displayScore: "3-0",
  isDq: over.isDq ?? false, isBye: false,
  slots: [{ entrantId: over.a[0], seed: over.a[1] }, { entrantId: over.b[0], seed: over.b[1] }],
});
const event = (sets: RawSet[], numEntrants = 8): RawEvent => ({ id: 1, name: "Ultimate Singles", numEntrants, standings, sets });

describe("eventUpsets", () => {
  it("reports winner-seed minus loser-seed as the gap, only when the worse seed wins", () => {
    const ups = eventUpsets(event([
      set({ id: "a", winner: 4, a: [4, 4], b: [1, 1] }), // gap 3
      set({ id: "b", winner: 1, a: [1, 1], b: [2, 2] }), // expected result
    ]));
    expect(ups.map((u) => [u.setId, u.gap, u.winner.gamerTag, u.loser.gamerTag])).toEqual([["a", 3, "P4", "P1"]]);
  });

  it("ignores DQs and sets missing either seed", () => {
    expect(eventUpsets(event([
      set({ winner: 4, a: [4, 4], b: [1, 1], isDq: true }),
      set({ winner: 4, a: [4, 4], b: [1, null] }),
      set({ winner: 4, a: [4, null], b: [1, 1] }),
    ]))).toEqual([]);
  });
});

describe("rankUpsets", () => {
  const u = (setId: string, gap: number, round: number) => ({ setId, gap, round }) as never;
  it("orders by gap then later round (losers rounds count by absolute value)", () => {
    const ranked = rankUpsets([u("small", 2, 5), u("early", 5, 1), u("late", 5, 3), u("losers", 5, -4)]);
    expect(ranked.map((x: { setId: string }) => x.setId)).toEqual(["losers", "late", "early", "small"]);
  });
});

describe("isEventFinal", () => {
  it("is false with no standings or with an undecided set between two entrants", () => {
    expect(isEventFinal({ ...event([]), standings: [] })).toBe(false);
    const pending: RawSet = { ...set({ winner: 1, a: [1, 1], b: [2, 2] }), winnerEntrantId: null };
    expect(isEventFinal(event([pending]))).toBe(false);
  });
  it("is true when standings exist and every real set has a winner", () => {
    expect(isEventFinal(event([set({ winner: 1, a: [1, 1], b: [2, 2] })]))).toBe(true);
  });
});
