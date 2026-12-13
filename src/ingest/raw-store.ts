import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import type { RawTournament } from "./raw";

export type PutResult = "stored" | "duplicate";

/** Immutable raw storage: versions are only ever added, never changed or removed. */
export interface RawStore {
  put(tournament: RawTournament, fetchedAt: number): Promise<PutResult>;
  latest(): Promise<RawTournament[]>;
}

const hashOf = (t: RawTournament) => createHash("sha256").update(JSON.stringify(t)).digest("hex").slice(0, 16);

export class MemoryRawStore implements RawStore {
  private versions = new Map<number, Array<{ fetchedAt: number; hash: string; data: RawTournament }>>();
  get versionCount() {
    return [...this.versions.values()].reduce((n, v) => n + v.length, 0);
  }
  async put(t: RawTournament, fetchedAt: number): Promise<PutResult> {
    const list = this.versions.get(t.id) ?? [];
    const hash = hashOf(t);
    if (list.length && list[list.length - 1].hash === hash) return "duplicate";
    list.push({ fetchedAt, hash, data: structuredClone(t) });
    this.versions.set(t.id, list);
    return "stored";
  }
  async latest(): Promise<RawTournament[]> {
    return [...this.versions.values()].map((v) => structuredClone(v[v.length - 1].data));
  }
}

interface DocClient {
  send(command: unknown): Promise<any>;
}

/** Item per version: pk `T#<id>`, sk `<fetchedAt padded>#<hash>`, gzip-compressed JSON body. */
export class DynamoRawStore implements RawStore {
  constructor(
    private readonly client: DocClient,
    private readonly table: string,
  ) {}

  async put(t: RawTournament, fetchedAt: number): Promise<PutResult> {
    const pk = `T#${t.id}`;
    const hash = hashOf(t);
    const prev = await this.client.send(
      new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": pk },
        ScanIndexForward: false,
        Limit: 1,
      }),
    );
    if (prev.Items?.[0]?.hash === hash) return "duplicate";
    const sk = `${String(fetchedAt).padStart(12, "0")}#${hash}`;
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.table,
          Item: { pk, sk, hash, fetchedAt, body: gzipSync(JSON.stringify(t)) },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
    } catch (e: any) {
      if (e?.name === "ConditionalCheckFailedException") return "duplicate";
      throw e;
    }
    return "stored";
  }

  async latest(): Promise<RawTournament[]> {
    const newest = new Map<string, { sk: string; body: Uint8Array }>();
    let key: Record<string, unknown> | undefined;
    do {
      const page = await this.client.send(new ScanCommand({ TableName: this.table, ExclusiveStartKey: key }));
      for (const it of page.Items ?? []) {
        const cur = newest.get(it.pk);
        if (!cur || it.sk > cur.sk) newest.set(it.pk, it);
      }
      key = page.LastEvaluatedKey;
    } while (key);
    return [...newest.values()].map((i) => JSON.parse(gunzipSync(i.body).toString("utf8")) as RawTournament);
  }
}
