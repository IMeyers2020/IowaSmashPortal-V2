import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { DynamoRawStore } from "../ingest/raw-store";
import { DynamoSyncState, publishSnapshots } from "../ingest/sync";
import { createRebuilder, DynamoRebuildState } from "./rebuild";
import { DynamoOverrideStore } from "./store";

/** Debounce so a burst of saves lands in one rebuild. */
const WINDOW_MS = 5000;

/** Async rebuild worker (invoked by the admin Lambda, reserved concurrency 1). Env: RAW_TABLE, STATE_TABLE, OVERRIDES_TABLE, SNAPSHOT_BUCKET. */
export async function handler(): Promise<string> {
  const { RAW_TABLE, STATE_TABLE, OVERRIDES_TABLE, SNAPSHOT_BUCKET } = process.env;
  if (!RAW_TABLE || !STATE_TABLE || !OVERRIDES_TABLE || !SNAPSHOT_BUCKET) throw new Error("Missing RAW_TABLE, STATE_TABLE, OVERRIDES_TABLE or SNAPSHOT_BUCKET");
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const s3 = new S3Client({});
  const overrides = new DynamoOverrideStore(doc, OVERRIDES_TABLE);
  const rebuilder = createRebuilder({
    state: new DynamoRebuildState(doc, OVERRIDES_TABLE),
    wait: () => new Promise((r) => setTimeout(r, WINDOW_MS)),
    publish: async () => {
      await publishSnapshots({
        store: new DynamoRawStore(doc, RAW_TABLE),
        state: new DynamoSyncState(doc, STATE_TABLE),
        now: Math.floor(Date.now() / 1000),
        overrides: () => overrides.all(),
        writeSnapshot: async (path, body) => {
          await s3.send(new PutObjectCommand({ Bucket: SNAPSHOT_BUCKET, Key: `snapshots/${path}`, Body: body, ContentType: "application/json" }));
        },
      });
    },
  });
  return rebuilder.run();
}
