import { fetchIowaTournaments } from "../../src/ingest/fetch";
import type { StartggClient } from "../../src/ingest/client";
import * as fx from "../fixtures/startgg-recorded";

function fakeClient() {
  const calls: Array<{ op: string; vars: Record<string, any> }> = [];
  const client: StartggClient = {
    async query(doc, vars = {}) {
      const op = /query (\w+)/.exec(doc)![1];
      calls.push({ op, vars });
      if (op === "IowaTournaments") return (vars.page === 1 ? fx.tournamentsPage1 : fx.tournamentsPage2) as never;
      if (op === "EventStandings") return fx.standings1001 as never;
      if (op === "EventSets") return fx.sets1001 as never;
      throw new Error("unexpected " + op);
    },
  };
  return { client, calls };
}

describe("fetchIowaTournaments", () => {
  const now = 1_800_000_000; // after tournament 100, before tournament 200

  it("filters to Iowa Ultimate and paginates through all tournament pages", async () => {
    const { client, calls } = fakeClient();
    const out = await fetchIowaTournaments(client, { afterDate: 1_672_531_200, now });
    expect(out.map((t) => t.id)).toEqual([100, 200]);
    const tcalls = calls.filter((c) => c.op === "IowaTournaments");
    expect(tcalls.map((c) => c.vars.page)).toEqual([1, 2]);
    expect(tcalls[0].vars).toMatchObject({ state: "IA", videogameId: 1386, afterDate: 1_672_531_200 });
  });

  it("keeps singles events only and loads their standings, seeds and sets", async () => {
    const { client } = fakeClient();
    const [t] = await fetchIowaTournaments(client, { afterDate: 0, now });
    expect(t.events.map((e) => e.id)).toEqual([1001]);
    expect(t.events[0].standings[0]).toEqual({ placement: 1, entrantId: 11, playerId: 501, gamerTag: "Alice", seed: 2, location: { state: "IA", city: "Ames" } });
  });

  it("identifies DQ sets and byes and does not mark real sets", async () => {
    const { client } = fakeClient();
    const [t] = await fetchIowaTournaments(client, { afterDate: 0, now });
    const byId = Object.fromEntries(t.events[0].sets.map((s) => [s.id, s]));
    expect(byId.s1).toMatchObject({ isDq: false, isBye: false, winnerEntrantId: 11 });
    expect(byId.s2).toMatchObject({ isDq: true, isBye: false });
    expect(byId.s4).toMatchObject({ isBye: true });
  });

  it("does not request standings for tournaments that have not started", async () => {
    const { client, calls } = fakeClient();
    const out = await fetchIowaTournaments(client, { afterDate: 0, now });
    expect(out[1].events[0].standings).toEqual([]);
    expect(calls.filter((c) => c.op === "EventStandings").map((c) => c.vars.eventId)).toEqual([1001]);
  });
});
