import { computePlayers, type RegionResolver } from "../../src/stats/players";
import type { RawEvent, RawSet, RawStanding, RawTournament } from "../../src/ingest/raw";

const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
const IA = { state: "IA", city: "Ames" };

function st(placement: number, entrantId: number, playerId: number, tag: string, seed: number | null, location: RawStanding["location"] = IA): RawStanding {
  return { placement, entrantId, playerId, gamerTag: tag, seed, location };
}
function set(id: string, winner: number | null, a: number | null, b: number | null, o: Partial<RawSet> = {}): RawSet {
  return {
    id, round: 1, winnerEntrantId: winner, displayScore: "x", isDq: false, isBye: a === null || b === null,
    slots: [a === null ? null : { entrantId: a, seed: null }, b === null ? null : { entrantId: b, seed: null }], ...o,
  };
}
function tourney(id: number, iso: string, standings: RawStanding[], sets: RawSet[], over: Partial<RawTournament> = {}): RawTournament {
  const ev: RawEvent = { id: id * 10, name: "Ultimate Singles", numEntrants: standings.length, standings, sets };
  return {
    id, name: `T${id}`, slug: `tournament/t${id}`, startAt: at(iso), venueName: null, venueAddress: null,
    city: "Ames", addrState: "IA", isOnline: false, events: [ev], ...over,
  };
}
const none: RegionResolver = { forLocation: () => null, forTournament: () => null };
const run = (raws: RawTournament[], resolver = none) => computePlayers(raws, { resolver });
const byId = (ps: ReturnType<typeof run>, id: number) => ps.find((p) => p.id === id);

describe("computePlayers", () => {
  const t1 = tourney(1, "2026-03-04T19:00:00-06:00",
    [st(1, 1, 501, "Alice", 3), st(2, 2, 502, "Bob", null), st(3, 3, 503, "Cy", 2, { state: "NE", city: "Omaha" }), st(4, 4, 504, "Di", 4, null)],
    [
      set("a", 1, 1, 2),                          // Alice beats Bob
      set("b", 1, 1, 3),                          // Alice beats out-of-state Cy: still counts
      set("c", 2, 2, 4, { isDq: true, displayScore: "DQ" }), // DQ: excluded
      set("d", 2, 2, null),                       // bye: excluded
      set("e", null, 1, 4),                       // no winner recorded: not a played set
    ]);

  it("only location-in-Iowa players are Iowa Players; out-of-state and location-less are not", () => {
    expect(run([t1]).map((p) => p.id).sort()).toEqual([501, 502]);
  });

  it("counts sets over real play only (no DQs, byes) and computes Win Rate", () => {
    const ps = run([t1]);
    expect(byId(ps, 501)).toMatchObject({ setsWon: 2, setsPlayed: 2, winRate: 1 });
    expect(byId(ps, 502)).toMatchObject({ setsWon: 0, setsPlayed: 1, winRate: 0 });
  });

  it("Win Rate is null with no sets played", () => {
    const t = tourney(2, "2026-03-04T19:00:00-06:00", [st(1, 1, 7, "Solo", 1)], []);
    expect(byId(run([t]), 7)).toMatchObject({ setsPlayed: 0, winRate: null });
  });

  it("builds career stats and history with missing seeds and tied placements", () => {
    const t2 = tourney(2, "2025-06-01T12:00:00-05:00", [st(5, 1, 501, "Alice", 8), st(5, 2, 502, "Bob", 9)], []);
    const alice = byId(run([t1, t2]), 501)!;
    expect(alice).toMatchObject({ tournaments: 2, bestPlacement: 1, firstYear: 2025 });
    expect(alice.history.map((h) => [h.tournamentId, h.placement, h.seed])).toEqual([[1, 1, 3], [2, 5, 8]]);
    const bob = byId(run([t1, t2]), 502)!;
    expect(bob.history.find((h) => h.tournamentId === 1)).toMatchObject({ seed: null, placement: 2 });
  });

  it("shows the current tag from the most recent tournament", () => {
    const old = tourney(1, "2025-01-04T12:00:00-06:00", [st(1, 1, 501, "OldTag", 1)], []);
    const recent = tourney(2, "2026-01-04T12:00:00-06:00", [st(1, 1, 501, "NewTag", 1)], []);
    expect(byId(run([old, recent]), 501)!.gamerTag).toBe("NewTag");
  });

  it("ignores non-Iowa tournaments for stats", () => {
    const ne = tourney(9, "2026-03-04T19:00:00-06:00", [st(1, 1, 501, "Alice", 1)], [], { addrState: "NE" });
    expect(run([ne])).toEqual([]);
  });
});

describe("player Region precedence", () => {
  const resolver: RegionResolver = {
    forLocation: (l) => (l.city === "Ames" ? "Central" : null),
    forTournament: (t) => (t.city === "Davenport" ? "East" : t.city === "Ames" ? "Central" : null),
  };
  const mk = (id: number, city: string) => tourney(id, `2026-03-0${id}T19:00:00-06:00`, [st(1, 1, 1, "P", 1, IA)], [], { city });

  it("uses the StartGG location mapped through config first", () => {
    const raws = [mk(1, "Davenport"), mk(2, "Davenport")];
    expect(byId(run(raws, resolver), 1)!.region).toBe("Central");
  });

  it("falls back to the Region of most tournaments attended when the location is unmappable", () => {
    const loc = { state: "IA", city: "Nowhere" };
    const s = (id: number, city: string) => tourney(id, `2026-03-0${id}T19:00:00-06:00`, [st(1, 1, 1, "P", 1, loc)], [], { city });
    expect(byId(run([s(1, "Davenport"), s(2, "Davenport"), s(3, "Ames")], resolver), 1)!.region).toBe("East");
  });

  it("is unassigned when nothing maps", () => {
    const loc = { state: "IA", city: "Nowhere" };
    const t = tourney(1, "2026-03-01T19:00:00-06:00", [st(1, 1, 1, "P", 1, loc)], [], { city: "Nowhere" });
    expect(byId(run([t], resolver), 1)!.region).toBeNull();
  });
});
