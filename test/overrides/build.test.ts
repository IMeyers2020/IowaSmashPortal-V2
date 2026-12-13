import { MemorySyncState, publishSnapshots } from "../../src/ingest/sync";
import { buildSnapshots } from "../../src/snapshots/build";
import type { RawTournament } from "../../src/ingest/raw";

const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
const OPTS = { generatedAt: "2026-03-10T10:00:00.000Z" };

function raw(): RawTournament {
  return {
    id: 100, name: "Ames Weekly", slug: "tournament/ames-weekly", startAt: at("2026-03-04T19:00:00-06:00"),
    venueName: null, venueAddress: null, city: "Ames", addrState: "IA", isOnline: false,
    events: [{
      id: 1, name: "Ultimate Singles", numEntrants: 2, sets: [],
      standings: [
        { placement: 1, entrantId: 1, playerId: 501, gamerTag: "Alice", seed: 1, location: { state: "IA", city: "Ames" } },
        { placement: 2, entrantId: 2, playerId: 502, gamerTag: "Visitor", seed: 2, location: { state: "NE", city: "Omaha" } },
      ],
    }],
  };
}
const parse = (files: Record<string, string>, p: string) => JSON.parse(files[p]);

/** Alice (entrant 1) beats Visitor (entrant 2) ten times, enough to be ranked. */
function withSets(t: RawTournament): RawTournament {
  const sets = Array.from({ length: 10 }, (_, i) => ({
    id: `s${i}`, round: 1, winnerEntrantId: 1, displayScore: "3 - 0", isDq: false, isBye: false,
    slots: [{ entrantId: 1, seed: 1 }, { entrantId: 2, seed: 2 }],
  }));
  return { ...t, events: t.events.map((e) => ({ ...e, sets })) };
}

describe("Overrides at Snapshot build", () => {
  it("Main and Secondary Overrides appear on the Player snapshot; clearing restores StartGG's answer", () => {
    const withIt = buildSnapshots([raw()], { ...OPTS, overrides: { 501: { main: "Fox", secondary: "Marth" } } });
    expect(parse(withIt, "players/501.json")).toMatchObject({ main: "Fox", secondary: "Marth" });
    const cleared = buildSnapshots([raw()], { ...OPTS, overrides: {} });
    expect(parse(cleared, "players/501.json")).toMatchObject({ main: null, secondary: null });
  });

  it("a Region Override wins over the StartGG-derived Region", () => {
    const files = buildSnapshots([raw()], { ...OPTS, overrides: { 501: { region: "quad-cities" } } });
    expect(parse(files, "players/501.json").region).toBe("quad-cities");
    expect(parse(files, "players/index.json").players.find((p: any) => p.id === 501).region).toBe("quad-cities");
    expect(parse(buildSnapshots([raw()], OPTS), "players/501.json").region).toBe("ames");
  });

  it("a Region Override makes a non-Iowa player an Iowa Player, and clearing removes them again", () => {
    expect(buildSnapshots([raw()], OPTS)["players/502.json"]).toBeUndefined();
    const files = buildSnapshots([raw()], { ...OPTS, overrides: { 502: { region: "ames" } } });
    expect(parse(files, "players/502.json")).toMatchObject({ id: 502, region: "ames" });
    expect(parse(files, "players/index.json").players.map((p: any) => p.id)).toContain(502);
    expect(parse(files, "tournaments/100.json").standings.find((s: any) => s.playerId === 502).iowaPlayer).toBe(true);
  });

  it("Main/Secondary Overrides alone do not make a non-Iowa player an Iowa Player", () => {
    const files = buildSnapshots([raw()], { ...OPTS, overrides: { 502: { main: "Fox" } } });
    expect(files["players/502.json"]).toBeUndefined();
  });

  it("ignores a Region Override naming a Region that is no longer configured", () => {
    const files = buildSnapshots([raw()], { ...OPTS, overrides: { 502: { region: "atlantis" } } });
    expect(files["players/502.json"]).toBeUndefined();
  });

  it("the rebuild path (publishSnapshots with Overrides) also writes rankings and weekly Snapshots, ranked by the overridden Region", async () => {
    const written: Record<string, string> = {};
    await publishSnapshots({
      store: { latest: async () => [withSets(raw())] } as any,
      state: new MemorySyncState(),
      now: at("2026-03-10T10:00:00-05:00"),
      writeSnapshot: async (path: string, body: string) => { written[path] = body; },
      overrides: async () => ({ 501: { region: "quad-cities" } }),
    });
    expect(Object.keys(written)).toEqual(expect.arrayContaining(["rankings/statewide/this-year.json", "rankings/statewide/all-time.json", "weeks/index.json", "weeks/2026-03-02.json"]));
    expect(parse(written, "rankings/quad-cities/all-time.json").entries.map((e: any) => e.gamerTag)).toEqual(["Alice"]);
    expect(parse(written, "rankings/ames/all-time.json").entries).toEqual([]);
  });
});
