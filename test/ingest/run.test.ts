import { runIngest } from "../../src/ingest/run";
import { MemoryRawStore } from "../../src/ingest/raw-store";
import type { StartggClient } from "../../src/ingest/client";
import * as fx from "../fixtures/startgg-recorded";

const client: StartggClient = {
  async query(doc, vars = {}) {
    const op = /query (\w+)/.exec(doc)![1];
    if (op === "IowaTournaments") return (vars.page === 1 ? fx.tournamentsPage1 : fx.tournamentsPage2) as never;
    if (op === "EventStandings") return fx.standings1001 as never;
    return fx.sets1001 as never;
  },
};

describe("runIngest", () => {
  it("stores raw data and publishes Snapshot files", async () => {
    const store = new MemoryRawStore();
    const written: Record<string, string> = {};
    const result = await runIngest({
      client, store, now: 1_800_000_000,
      writeSnapshot: async (path, body) => { written[path] = body; },
    });
    expect(result).toMatchObject({ tournaments: 2, newVersions: 2 });
    expect(Object.keys(written)).toEqual(expect.arrayContaining(["manifest.json", "tournaments/index.json", "tournaments/100.json"]));
    expect(JSON.parse(written["tournaments/100.json"]).standings[0].gamerTag).toBe("Alice");
  });

  it("a second run with unchanged data stores nothing new", async () => {
    const store = new MemoryRawStore();
    const base = { client, store, now: 1_800_000_000, writeSnapshot: async () => {} };
    await runIngest(base);
    expect(await runIngest(base)).toMatchObject({ newVersions: 0 });
  });
});
