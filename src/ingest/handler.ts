import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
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
  const ssm = new SSMClient({});
  const token = (await ssm.send(new GetParameterCommand({ Name: TOKEN_PARAM, WithDecryption: true }))).Parameter?.Value;
  if (!token) throw new Error("StartGG token parameter is empty");
  const s3 = new S3Client({});
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const result = await runIngest({
    client: createStartggClient({ token, log: console.log }),
    store: new DynamoRawStore(doc, RAW_TABLE),
    overrides: OVERRIDES_TABLE ? () => new DynamoOverrideStore(doc, OVERRIDES_TABLE).all() : undefined,
    now: Math.floor(Date.now() / 1000),
    writeSnapshot: async (path, body) => {
      await s3.send(new PutObjectCommand({ Bucket: SNAPSHOT_BUCKET, Key: `snapshots/${path}`, Body: body, ContentType: "application/json" }));
    },
  });
  console.log(JSON.stringify(result));
  return result;
}
