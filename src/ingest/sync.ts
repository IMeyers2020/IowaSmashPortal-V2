import { createHash } from "node:crypto";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import type { StartggClient } from "./client";
import { fetchTournamentPage } from "./fetch";
import type { RawStore } from "./raw-store";
import { HISTORY_START } from "./run";
import type { OverrideMap } from "../overrides/model";
import { buildSnapshots, type SnapshotExtension } from "../snapshots/build";

export { HISTORY_START };
/** Incremental runs re-fetch events that started within this window (seconds), plus anything upcoming. */
export const INCREMENTAL_LOOKBACK = 14 * 86400;
const SYNC_PAGE_SIZE = 10;

export interface Checkpoint {
  mode: "backfill" | "incremental";
  afterDate: number;
  nextPage: number;
  /** When the current sweep began (unix seconds); null until the next sweep starts. */
  startedAt: number | null;
}

/** Durable sync progress: the sweep checkpoint and the content hash of each published Snapshot file. */
export interface SyncState {
  getCheckpoint(): Promise<Checkpoint | undefined>;
  putCheckpoint(cp: Checkpoint): Promise<void>;
  getHashes(): Promise<Record<string, string>>;
  putHashes(hashes: Record<string, string>): Promise<void>;
}

export class MemorySyncState implements SyncState {
  private cp?: Checkpoint;
  private hashes: Record<string, string> = {};
  async getCheckpoint() { return this.cp && { ...this.cp }; }
  async putCheckpoint(cp: Checkpoint) { this.cp = { ...cp }; }
  async getHashes() { return { ...this.hashes }; }
  async putHashes(h: Record<string, string>) { this.hashes = { ...h }; }
}

interface DocClient {
  send(command: unknown): Promise<any>;
}

/** Hashes are spread over this many items (by path hash) so no single DynamoDB item nears the 400KB limit. */
const HASH_SHARDS = 256;
const sortKeys = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const shardOf = (path: string) => createHash("sha1").update(path).digest("hex").slice(0, 2);

/**
 * A `checkpoint` item plus the Snapshot hashes sharded across `hashes#xx` items, in a dedicated table
 * separate from the raw store. Only shards whose content changed are rewritten.
 */
export class DynamoSyncState implements SyncState {
  /** Serialised shard contents as last read or written, to skip rewriting unchanged shards. */
  private persisted = new Map<string, string>();
  constructor(private readonly client: DocClient, private readonly table: string) {}
  private async get(pk: string) {
    return (await this.client.send(new GetCommand({ TableName: this.table, Key: { pk } }))).Item?.value;
  }
  private put(pk: string, value: unknown) {
    return this.client.send(new PutCommand({ TableName: this.table, Item: { pk, value } }));
  }
  getCheckpoint(): Promise<Checkpoint | undefined> { return this.get("checkpoint"); }
  async putCheckpoint(cp: Checkpoint) { await this.put("checkpoint", cp); }
  async getHashes(): Promise<Record<string, string>> {
    const ids = Array.from({ length: HASH_SHARDS }, (_, i) => i.toString(16).padStart(2, "0"));
    const [legacy, ...shards] = await Promise.all([this.get("hashes"), ...ids.map((id) => this.get(`hashes#${id}`))]);
    // `legacy` is the pre-sharding single item; sharded values win, so it only seeds the first sharded run.
    const all: Record<string, string> = { ...(legacy ?? {}) };
    this.persisted = new Map();
    shards.forEach((shard, i) => {
      if (shard) {
        Object.assign(all, shard);
        this.persisted.set(ids[i], JSON.stringify(sortKeys(shard)));
      }
    });
    return all;
  }
  async putHashes(h: Record<string, string>) {
    const byShard = new Map<string, Record<string, string>>();
    for (const [path, hash] of Object.entries(h)) {
      const id = shardOf(path);
      byShard.set(id, { ...(byShard.get(id) ?? {}), [path]: hash });
    }
    await Promise.all(
      [...byShard].map(async ([id, shard]) => {
        const sorted = sortKeys(shard);
        const json = JSON.stringify(sorted);
        if (this.persisted.get(id) === json) return;
        await this.put(`hashes#${id}`, sorted);
        this.persisted.set(id, json);
      }),
    );
  }
}

export interface RunSyncOptions {
  client: StartggClient;
  store: RawStore;
  state: SyncState;
  /** Unix seconds. */
  now: number;
  /** Polled before each page; return true when the Lambda is about to run out of time. */
  shouldStop: () => boolean;
  writeSnapshot: (path: string, body: string) => Promise<void>;
  /** Current Overrides, merged into every build (they always win over StartGG). */
  overrides?: () => Promise<OverrideMap>;
}

export interface SyncResult {
  complete: boolean;
  pages: number;
  tournaments: number;
  newVersions: number;
  snapshotsWritten: number;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Writes only Snapshot files whose content hash changed; the manifest follows only if something else did. */
export async function publishSnapshots(opts: Pick<RunSyncOptions, "store" | "state" | "now" | "writeSnapshot" | "overrides"> & { extensions?: SnapshotExtension[] }): Promise<number> {
  const files = buildSnapshots(await opts.store.latest(), {
    generatedAt: new Date(opts.now * 1000).toISOString(),
    overrides: await opts.overrides?.(),
    extensions: opts.extensions,
  });
  const hashes = await opts.state.getHashes();
  const { "manifest.json": manifest, ...rest } = files;
  let written = 0;
  for (const [path, body] of Object.entries(rest)) {
    const h = sha(body);
    if (hashes[path] === h) continue;
    await opts.writeSnapshot(path, body);
    hashes[path] = h;
    written++;
  }
  if (written > 0 || !hashes["manifest.json"]) {
    await opts.writeSnapshot("manifest.json", manifest);
    hashes["manifest.json"] = sha(manifest);
    written++;
  }
  await opts.state.putHashes(hashes);
  return written;
}

/**
 * Nightly sync. Walks Iowa tournaments page by page, checkpointing after each so a timeout or
 * rate limit resumes next run. The first sweep backfills from HISTORY_START; later sweeps start at
 * (previous sweep start - lookback). A StartGG failure publishes progress so far, then rethrows.
 */
export async function runSync(opts: RunSyncOptions): Promise<SyncResult> {
  let cp: Checkpoint = (await opts.state.getCheckpoint()) ?? {
    mode: "backfill", afterDate: HISTORY_START, nextPage: 1, startedAt: null,
  };
  if (cp.startedAt == null) cp = { ...cp, startedAt: opts.now };
  const result: SyncResult = { complete: false, pages: 0, tournaments: 0, newVersions: 0, snapshotsWritten: 0 };
  let failure: unknown;
  try {
    for (;;) {
      if (opts.shouldStop()) break;
      const page = await fetchTournamentPage(opts.client, {
        afterDate: cp.afterDate, now: opts.now, page: cp.nextPage, perPage: SYNC_PAGE_SIZE,
      });
      for (const t of page.tournaments) if ((await opts.store.put(t, opts.now)) === "stored") result.newVersions++;
      result.pages++;
      result.tournaments += page.tournaments.length;
      if (cp.nextPage >= page.totalPages) {
        cp = { mode: "incremental", afterDate: cp.startedAt! - INCREMENTAL_LOOKBACK, nextPage: 1, startedAt: null };
        await opts.state.putCheckpoint(cp);
        result.complete = true;
        break;
      }
      cp = { ...cp, nextPage: cp.nextPage + 1 };
      await opts.state.putCheckpoint(cp);
    }
  } catch (e) {
    failure = e;
  }
  try {
    result.snapshotsWritten = await publishSnapshots(opts);
  } catch (e) {
    console.error("SNAPSHOT_REBUILD_FAILED", e instanceof Error ? e.message : e); // metric-filter alarm keys on this
    throw e;
  }
  if (failure) throw failure;
  return result;
}
