import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { loadStartggToken, s3SnapshotWriter } from "./aws";
import { createStartggClient } from "./client";
import { DynamoRawStore } from "./raw-store";
import { DynamoOverrideStore } from "../overrides/store";
import { DynamoSyncState, runSync, type SyncResult } from "./sync";

/** Stop fetching with this much time left, so the final publish and checkpoint always fit. */
const SAFETY_MS = 3 * 60 * 1000;

/** Scheduled sync Lambda. Env: TOKEN_PARAM, RAW_TABLE, STATE_TABLE, SNAPSHOT_BUCKET. */
export async function handler(_event: unknown, context?: { getRemainingTimeInMillis(): number }): Promise<SyncResult> {
  const { TOKEN_PARAM, RAW_TABLE, STATE_TABLE, SNAPSHOT_BUCKET, OVERRIDES_TABLE } = process.env;
  if (!TOKEN_PARAM || !RAW_TABLE || !STATE_TABLE || !SNAPSHOT_BUCKET) throw new Error("Missing TOKEN_PARAM, RAW_TABLE, STATE_TABLE or SNAPSHOT_BUCKET");
  const token = await loadStartggToken(TOKEN_PARAM);
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const result = await runSync({
    client: createStartggClient({ token, log: console.log }),
    store: new DynamoRawStore(doc, RAW_TABLE),
    state: new DynamoSyncState(doc, STATE_TABLE),
    overrides: OVERRIDES_TABLE ? () => new DynamoOverrideStore(doc, OVERRIDES_TABLE).all() : undefined,
    now: Math.floor(Date.now() / 1000),
    shouldStop: () => (context?.getRemainingTimeInMillis() ?? Infinity) < SAFETY_MS,
    writeSnapshot: s3SnapshotWriter(SNAPSHOT_BUCKET),
  });
  console.log(JSON.stringify(result));
  return result;
}
