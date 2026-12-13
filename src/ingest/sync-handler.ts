import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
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
  const token = (await new SSMClient({}).send(new GetParameterCommand({ Name: TOKEN_PARAM, WithDecryption: true }))).Parameter?.Value;
  if (!token) throw new Error("StartGG token parameter is empty");
  const s3 = new S3Client({});
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const result = await runSync({
    client: createStartggClient({ token, log: console.log }),
    store: new DynamoRawStore(doc, RAW_TABLE),
    state: new DynamoSyncState(doc, STATE_TABLE),
    overrides: OVERRIDES_TABLE ? () => new DynamoOverrideStore(doc, OVERRIDES_TABLE).all() : undefined,
    now: Math.floor(Date.now() / 1000),
    shouldStop: () => (context?.getRemainingTimeInMillis() ?? Infinity) < SAFETY_MS,
    writeSnapshot: async (path, body) => {
      await s3.send(new PutObjectCommand({ Bucket: SNAPSHOT_BUCKET, Key: `snapshots/${path}`, Body: body, ContentType: "application/json" }));
    },
  });
  console.log(JSON.stringify(result));
  return result;
}
