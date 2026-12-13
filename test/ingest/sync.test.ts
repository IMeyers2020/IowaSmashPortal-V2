import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { runSync, MemorySyncState, DynamoSyncState, HISTORY_START, INCREMENTAL_LOOKBACK } from "../../src/ingest/sync";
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

describe("DynamoSyncState hash storage", () => {
  function fakeTable() {
    const items = new Map<string, any>();
    const puts: string[] = [];
    const client = {
      async send(cmd: any) {
        if (cmd instanceof GetCommand) return { Item: items.get(cmd.input.Key!.pk) };
        if (cmd instanceof PutCommand) {
          items.set(cmd.input.Item!.pk, cmd.input.Item);
          puts.push(cmd.input.Item!.pk);
          return {};
        }
        throw new Error("unexpected command");
      },
    };
    return { client, items, puts };
  }
  const manyHashes = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`tournaments/${i}.json`, `h${i}`.padEnd(64, "0")]));

  it("round-trips hashes spread across several small items, never one big one", async () => {
    const { client, items } = fakeTable();
    const hashes = manyHashes(5000);
    await new DynamoSyncState(client, "t").putHashes(hashes);
    expect(await new DynamoSyncState(client, "t").getHashes()).toEqual(hashes);
    expect(items.size).toBeGreaterThan(10);
    const biggest = Math.max(...[...items.values()].map((i) => JSON.stringify(i).length));
    expect(biggest).toBeLessThan(JSON.stringify(hashes).length / 10);
  });

  it("rewrites only the shards whose hashes changed, so unchanged Snapshots stay skipped", async () => {
    const { client, puts } = fakeTable();
    const state = new DynamoSyncState(client, "t");
    const hashes = manyHashes(500);
    await state.putHashes(hashes);
    const loaded = await state.getHashes();
    puts.length = 0;
    await state.putHashes({ ...loaded, "tournaments/7.json": "changed" });
    expect(puts).toHaveLength(1);
    puts.length = 0;
    await state.putHashes(await state.getHashes());
    expect(puts).toHaveLength(0);
  });
});
