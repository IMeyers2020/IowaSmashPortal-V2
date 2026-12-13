import type { StartggClient } from "./client";
import { fetchIowaTournaments } from "./fetch";
import type { RawStore } from "./raw-store";
import type { OverrideMap } from "../overrides/model";
import { buildSnapshots } from "../snapshots/build";

export const HISTORY_START = 1_672_531_200; // 2023-01-01T00:00:00Z

export interface RunIngestOptions {
  client: StartggClient;
  store: RawStore;
  /** Unix seconds. */
  now: number;
  afterDate?: number;
  writeSnapshot: (path: string, body: string) => Promise<void>;
  /** Current Overrides, merged into the build. */
  overrides?: () => Promise<OverrideMap>;
}

/** On-demand ingest: StartGG -> immutable raw store -> Snapshot files. */
export async function runIngest(opts: RunIngestOptions): Promise<{ tournaments: number; newVersions: number }> {
  const fetched = await fetchIowaTournaments(opts.client, { afterDate: opts.afterDate ?? HISTORY_START, now: opts.now });
  let newVersions = 0;
  for (const t of fetched) if ((await opts.store.put(t, opts.now)) === "stored") newVersions++;
  const files = buildSnapshots(await opts.store.latest(), { generatedAt: new Date(opts.now * 1000).toISOString(), overrides: await opts.overrides?.() });
  for (const [path, body] of Object.entries(files)) await opts.writeSnapshot(path, body);
  return { tournaments: fetched.length, newVersions };
}
