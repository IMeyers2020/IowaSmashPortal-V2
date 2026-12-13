import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { loadStartggToken, s3SnapshotWriter } from "./aws";
import { createStartggClient } from "./client";
import { DynamoRawStore } from "./raw-store";
import { DynamoOverrideStore } from "../overrides/store";
import { runIngest } from "./run";

/**
 * On-demand ingest Lambda entry point. Env: TOKEN_PARAM (SSM SecureString name),
 * RAW_TABLE, SNAPSHOT_BUCKET. The token is read at run time and never logged.
 */
export async function handler(): Promise<{ tournaments: number; newVersions: number }> {
  const { TOKEN_PARAM, RAW_TABLE, SNAPSHOT_BUCKET, OVERRIDES_TABLE } = process.env;
  if (!TOKEN_PARAM || !RAW_TABLE || !SNAPSHOT_BUCKET) throw new Error("Missing TOKEN_PARAM, RAW_TABLE or SNAPSHOT_BUCKET");
  const token = await loadStartggToken(TOKEN_PARAM);
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const result = await runIngest({
    client: createStartggClient({ token, log: console.log }),
    store: new DynamoRawStore(doc, RAW_TABLE),
    overrides: OVERRIDES_TABLE ? () => new DynamoOverrideStore(doc, OVERRIDES_TABLE).all() : undefined,
    now: Math.floor(Date.now() / 1000),
    writeSnapshot: s3SnapshotWriter(SNAPSHOT_BUCKET),
  });
  console.log(JSON.stringify(result));
  return result;
}
