import { buildSnapshots } from "../../src/snapshots/build";
import type { RawEvent, RawTournament } from "../../src/ingest/raw";

const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
const parse = (files: Record<string, string>, p: string) => JSON.parse(files[p]);

function event(numEntrants: number, over: Partial<RawEvent> = {}): RawEvent {
  return {
    id: 1, name: "Ultimate Singles", numEntrants,
    standings: [
      { placement: 1, entrantId: 1, playerId: 11, gamerTag: "Champ", seed: 4 },
      { placement: 2, entrantId: 2, playerId: 12, gamerTag: "Top", seed: 1 },
    ],
    sets: [{ id: "g", round: 3, winnerEntrantId: 1, displayScore: "3-1", isDq: false, isBye: false, slots: [{ entrantId: 1, seed: 4 }, { entrantId: 2, seed: 1 }] }],
    ...over,
  };
}
function tour(id: number, iso: string, events: RawEvent[], over: Partial<RawTournament> = {}): RawTournament {
  return { id, name: `T${id}`, slug: `tournament/t${id}`, startAt: at(iso), venueName: null, venueAddress: null, city: "Ames", addrState: "IA", isOnline: false, events, ...over };
}
// Generated Wed 2026-03-11: current Week is Mon 2026-03-09 (in progress); 2026-03-02 is complete.
const opts = { generatedAt: "2026-03-11T17:00:00.000Z" };

describe("weekly snapshots", () => {
  it("lists every Week from the first tournament to the current one, even quiet ones", () => {
    const files = buildSnapshots([tour(1, "2026-02-18T19:00:00-06:00", [event(8)])], opts);
    expect(parse(files, "weeks/index.json")).toMatchObject({
      weeks: ["2026-02-16", "2026-02-23", "2026-03-02", "2026-03-09"], currentWeek: "2026-03-09", latestCompleted: "2026-03-02",
    });
    expect(parse(files, "weeks/2026-02-23.json")).toMatchObject({ inProgress: false, tournaments: [], winners: [], upsets: [] });
  });

  it("lists only qualifying (8+ entrant) tournaments in a Week, so a small-only Week reads as empty", () => {
    const files = buildSnapshots([
      tour(1, "2026-03-04T19:00:00-06:00", [event(4)]),
      tour(2, "2026-03-05T19:00:00-06:00", [event(7), event(9, { id: 2 })]),
    ], opts);
    expect(parse(files, "weeks/2026-03-02.json").tournaments.map((t: { id: number }) => t.id)).toEqual([2]);
    const small = buildSnapshots([tour(1, "2026-03-04T19:00:00-06:00", [event(4)])], opts);
    expect(parse(small, "weeks/2026-03-02.json").tournaments).toEqual([]);
  });

  it("gives winners only for final 8+ entrant events in completed Weeks", () => {
    const files = buildSnapshots([
      tour(1, "2026-03-04T19:00:00-06:00", [event(8), event(7, { id: 2 })]),
      tour(2, "2026-03-04T19:00:00-06:00", [event(16, { id: 3, sets: [{ id: "p", round: 1, winnerEntrantId: null, displayScore: null, isDq: false, isBye: false, slots: [{ entrantId: 1, seed: 1 }, { entrantId: 2, seed: 2 }] }] })]),
    ], opts);
    const w = parse(files, "weeks/2026-03-02.json");
    expect(w.winners).toHaveLength(1);
    expect(w.winners[0]).toMatchObject({ tournamentId: 1, gamerTag: "Champ", playerId: 11, entrants: 8 });
    expect(w.upsets.map((u: { tournamentId: number }) => u.tournamentId)).toEqual([1]);
  });

  it("marks the in-progress Week and withholds its winners but keeps upsets", () => {
    const w = parse(buildSnapshots([tour(1, "2026-03-10T19:00:00-05:00", [event(8)])], opts), "weeks/2026-03-09.json");
    expect(w.inProgress).toBe(true);
    expect(w.winners).toEqual([]);
    expect(w.upsets).toHaveLength(1);
    expect(w.upsets[0]).toMatchObject({ gap: 3, tournamentName: "T1", winner: { gamerTag: "Champ" } });
  });

  it("keeps the biggest Upset plus 4 per Region so the client-side Region filter still has 5", () => {
    const many = (n: number) => event(8, {
      sets: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, round: 1, winnerEntrantId: 1, displayScore: "3-0", isDq: false, isBye: false, slots: [{ entrantId: 1, seed: 10 + i }, { entrantId: 2, seed: 1 }] })),
    });
    const files = buildSnapshots([tour(1, "2026-03-04T19:00:00-06:00", [many(8)], { city: "Ames", addrState: "IA" })], opts);
    const w = parse(files, "weeks/2026-03-02.json");
    const region = w.tournaments[0].region;
    expect(w.upsets.filter((u: { region: string | null }) => u.region === region).length).toBeLessThanOrEqual(5);
    expect(w.upsets.length).toBeLessThanOrEqual(5);
  });

  it("puts the tournament's top 5 Upsets on its Tournament snapshot", () => {
    const sets = Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, round: 1, winnerEntrantId: 1, displayScore: "3-0", isDq: false, isBye: false, slots: [{ entrantId: 1, seed: 10 + i }, { entrantId: 2, seed: 1 }] }));
    const t = parse(buildSnapshots([tour(1, "2026-03-04T19:00:00-06:00", [event(4, { sets })])], opts), "tournaments/1.json");
    expect(t.upsets.map((u: { gap: number }) => u.gap)).toEqual([15, 14, 13, 12, 11]);
  });
});
