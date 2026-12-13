import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";

/** Reads the StartGG token from an SSM SecureString at run time; the value is never logged. */
export async function loadStartggToken(paramName: string): Promise<string> {
  const token = (await new SSMClient({}).send(new GetParameterCommand({ Name: paramName, WithDecryption: true }))).Parameter?.Value;
  if (!token) throw new Error("StartGG token parameter is empty");
  return token;
}

/** Writes Snapshot files under the bucket's `snapshots/` prefix. */
export function s3SnapshotWriter(bucket: string): (path: string, body: string) => Promise<void> {
  const s3 = new S3Client({});
  return async (path, body) => {
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: `snapshots/${path}`, Body: body, ContentType: "application/json" }));
  };
}
