import { runSync, MemorySyncState, HISTORY_START, INCREMENTAL_LOOKBACK } from "../../src/ingest/sync";
import { MemoryRawStore } from "../../src/ingest/raw-store";
import type { StartggClient } from "../../src/ingest/client";
import * as fx from "../fixtures/startgg-recorded";

const NOW = 1_800_000_000;
function makeClient(calls: Array<Record<string, unknown>> = [], failOnPage?: number): StartggClient {
  return {
    async query(doc, vars = {}) {
      const op = /query (\w+)/.exec(doc)![1];
      if (op === "IowaTournaments") {
        calls.push(vars);
        if (vars.page === failOnPage) throw new Error("rate limited");
        return (vars.page === 1 ? fx.tournamentsPage1 : fx.tournamentsPage2) as never;
      }
      return (op === "EventStandings" ? fx.standings1001 : fx.sets1001) as never;
    },
  };
}
function base() {
  const written: Record<string, string> = {};
  let writes = 0;
  return {
    store: new MemoryRawStore(),
    state: new MemorySyncState(),
    written,
    get writes() { return writes; },
    writeSnapshot: async (p: string, b: string) => { writes++; written[p] = b; },
  };
}

describe("runSync", () => {
  it("resumes the backfill from its checkpoint after a stop", async () => {
    const b = base();
    const calls: Array<Record<string, unknown>> = [];
    let n = 0;
    const r1 = await runSync({ ...b, client: makeClient(calls), now: NOW, shouldStop: () => n++ >= 1 });
    expect(r1.complete).toBe(false);
    expect(calls.map((c) => c.page)).toEqual([1]);
    const r2 = await runSync({ ...b, client: makeClient(calls), now: NOW + 100, shouldStop: () => false });
    expect(calls.map((c) => c.page)).toEqual([1, 2]);
    expect(r2.complete).toBe(true);
    expect(calls.every((c) => c.afterDate === HISTORY_START)).toBe(true);
  });

  it("keeps the checkpoint and rethrows when StartGG fails mid-backfill", async () => {
    const b = base();
    await expect(runSync({ ...b, client: makeClient([], 2), now: NOW, shouldStop: () => false })).rejects.toThrow("rate limited");
    expect((await b.state.getCheckpoint())?.nextPage).toBe(2);
    expect(b.written["manifest.json"]).toBeDefined(); // progress was published
  });

  it("after backfill only fetches recent events", async () => {
    const b = base();
    await runSync({ ...b, client: makeClient(), now: NOW, shouldStop: () => false });
    const calls: Array<Record<string, unknown>> = [];
    await runSync({ ...b, client: makeClient(calls), now: NOW + 86400, shouldStop: () => false });
    expect(calls[0].afterDate).toBe(NOW - INCREMENTAL_LOOKBACK);
  });

  it("does not rewrite unchanged Snapshots", async () => {
    const b = base();
    await runSync({ ...b, client: makeClient(), now: NOW, shouldStop: () => false });
    const first = b.writes;
    expect(first).toBeGreaterThan(0);
    await runSync({ ...b, client: makeClient(), now: NOW + 86400, shouldStop: () => false });
    expect(b.writes).toBe(first);
  });
});
