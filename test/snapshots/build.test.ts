import { buildSnapshots } from "../../src/snapshots/build";
import type { RawTournament } from "../../src/ingest/raw";

const central = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

function raw(over: Partial<RawTournament> = {}): RawTournament {
  return {
    id: 100, name: "Ames Weekly 12", slug: "tournament/ames-weekly-12",
    startAt: central("2026-03-04T19:00:00-06:00"),
    venueName: "Memorial Union", venueAddress: "Ames, IA", city: "Ames", addrState: "IA", isOnline: false,
    events: [
      {
        id: 1, name: "Ultimate Singles", numEntrants: 3,
        standings: [
          { placement: 2, entrantId: 2, playerId: 502, gamerTag: "Bob", seed: 1 },
          { placement: 1, entrantId: 1, playerId: 501, gamerTag: "Alice", seed: 3 },
          { placement: 3, entrantId: 3, playerId: 503, gamerTag: "Cy", seed: null },
        ],
        sets: [],
      },
    ],
    ...over,
  };
}
const parse = (files: Record<string, string>, path: string) => JSON.parse(files[path]);
const opts = { generatedAt: "2026-03-10T10:00:00.000Z" };

describe("buildSnapshots", () => {
  it("writes a manifest, a tournaments index and one file per tournament", () => {
    const files = buildSnapshots([raw()], opts);
    expect(Object.keys(files).sort()).toEqual(["manifest.json", "players/index.json", "regions/index.json", "tournaments/100.json", "tournaments/index.json", "weeks/2026-03-02.json", "weeks/2026-03-09.json", "weeks/index.json"]);
    expect(parse(files, "manifest.json")).toMatchObject({ dataUpdatedAt: "2026-03-10T10:00:00.000Z" });
    expect(parse(files, "tournaments/index.json").tournaments[0]).toMatchObject({
      id: 100, slug: "ames-weekly-12", name: "Ames Weekly 12", entrants: 3,
    });
  });

  it("builds sorted standings with seed-vs-placement delta (seed minus placement)", () => {
    const t = parse(buildSnapshots([raw()], opts), "tournaments/100.json");
    expect(t).toMatchObject({
      id: 100, name: "Ames Weekly 12", venue: "Memorial Union", city: "Ames",
      startggUrl: "https://www.start.gg/tournament/ames-weekly-12",
    });
    expect(t.standings).toEqual([
      { placement: 1, playerId: 501, gamerTag: "Alice", seed: 3, delta: 2, iowaPlayer: false },
      { placement: 2, playerId: 502, gamerTag: "Bob", seed: 1, delta: -1, iowaPlayer: false },
      { placement: 3, playerId: 503, gamerTag: "Cy", seed: null, delta: null, iowaPlayer: false },
    ]);
  });

  it("assigns tournaments to the Monday-Sunday Central week of their start", () => {
    const sunNight = raw({ id: 1, startAt: central("2026-03-08T23:30:00-05:00") }); // Sun, DST in effect
    const monMorning = raw({ id: 2, startAt: central("2026-03-09T00:30:00-05:00") });
    const idx = parse(buildSnapshots([sunNight, monMorning], opts), "tournaments/index.json");
    const week = Object.fromEntries(idx.tournaments.map((t: any) => [t.id, t.weekStart]));
    expect(week).toEqual({ 1: "2026-03-02", 2: "2026-03-09" });
  });

  it("excludes non-Iowa tournaments, orders index newest first, and handles events-less tournaments", () => {
    const files = buildSnapshots(
      [raw({ id: 1, addrState: "NE" }), raw({ id: 2, startAt: 10 * 86400, events: [] }), raw({ id: 3 })],
      opts,
    );
    const idx = parse(files, "tournaments/index.json").tournaments;
    expect(idx.map((t: any) => t.id)).toEqual([3, 2]);
    expect(parse(files, "tournaments/2.json").standings).toEqual([]);
  });

  it("is deterministic so unchanged data produces identical files", () => {
    expect(buildSnapshots([raw()], opts)).toEqual(buildSnapshots([raw()], opts));
  });

  it("sets each tournament's Region from its venue, none for online or unmappable events", () => {
    const files = buildSnapshots(
      [raw({ id: 1 }), raw({ id: 2, isOnline: true }), raw({ id: 3, city: "Atlantis" })],
      opts,
    );
    const region = Object.fromEntries(parse(files, "tournaments/index.json").tournaments.map((t: any) => [t.id, t.region]));
    expect(region).toEqual({ 1: "ames", 2: null, 3: null });
    expect(parse(files, "tournaments/1.json").region).toBe("ames");
    expect(parse(files, "regions/index.json").regions).toContainEqual({ slug: "ames", name: "Ames" });
  });

  describe("players", () => {
    const withLoc = (): RawTournament => {
      const t = raw();
      t.events[0].standings = [
        { placement: 1, entrantId: 1, playerId: 501, gamerTag: "Alice", seed: 3, location: { state: "IA", city: "Ames" } },
        { placement: 2, entrantId: 2, playerId: 502, gamerTag: "Bob", seed: 1, location: { state: "NE", city: "Omaha" } },
      ];
      t.events[0].sets = [{ id: "s", round: 1, winnerEntrantId: 1, displayScore: "3-0", isDq: false, isBye: false, slots: [{ entrantId: 1, seed: 3 }, { entrantId: 2, seed: 1 }] }];
      return t;
    };

    it("publishes a Player page and search index entry for every Iowa Player, with no rank", () => {
      const files = buildSnapshots([withLoc()], opts);
      expect(parse(files, "players/index.json").players).toEqual([{ id: 501, slug: "alice", gamerTag: "Alice", region: "ames" }]);
      const p = parse(files, "players/501.json");
      expect(p).toMatchObject({ gamerTag: "Alice", main: null, secondary: null, setsWon: 1, setsPlayed: 1, winRate: 1, startggUrl: "https://www.start.gg/user/501" });
      expect(p).not.toHaveProperty("rank");
      expect(p.history).toEqual([{ tournamentId: 100, tournamentSlug: "ames-weekly-12", tournamentName: "Ames Weekly 12", startAt: expect.any(Number), placement: 1, seed: 3 }]);
      expect(files["players/502.json"]).toBeUndefined();
    });

    it("gives a Player a Region from the config by StartGG city, else from the Region most attended", () => {
      const t = withLoc();
      t.events[0].standings[0].location = { state: "IA", city: "Atlantis" };
      const region = (tt: RawTournament) => parse(buildSnapshots([tt], opts), "players/501.json").region;
      expect(region(t)).toBe("ames");
      const t2 = withLoc();
      t2.events[0].standings[0].location = { state: "IA", city: "Des Moines" };
      expect(region(t2)).toBe("des-moines-metro");
    });

    it("flags only Iowa Players as linkable on Tournament standings", () => {
      const t = parse(buildSnapshots([withLoc()], opts), "tournaments/100.json");
      expect(t.standings.map((s: any) => [s.gamerTag, s.iowaPlayer])).toEqual([["Alice", true], ["Bob", false]]);
    });
  });
});
