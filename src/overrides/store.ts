import { randomUUID } from "node:crypto";
import { GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { FIELDS, type HistoryEntry, type OverrideField, type OverrideMap, type PlayerOverrides } from "./model";

export interface PlayerRecord extends PlayerOverrides {
  note?: string;
}

/** Durable Override storage. Overrides are written here first; the rebuild reads them. */
export interface OverrideStore {
  all(): Promise<OverrideMap>;
  get(playerId: number): Promise<PlayerRecord>;
  /** Sets (or, with null, clears) one field and appends history. Returns the history entry, or null when nothing changed. */
  apply(playerId: number, field: OverrideField, value: string | null, at: number, note?: string): Promise<HistoryEntry | null>;
  /** Append-only, oldest first. */
  history(playerId: number): Promise<HistoryEntry[]>;
}

export class MemoryOverrideStore implements OverrideStore {
  private records = new Map<number, PlayerRecord>();
  private log = new Map<number, HistoryEntry[]>();

  async all(): Promise<OverrideMap> {
    const out: OverrideMap = {};
    for (const [id, r] of this.records) {
      const { note: _n, ...o } = r;
      if (FIELDS.some((f) => o[f])) out[id] = { ...o };
    }
    return out;
  }
  async get(id: number): Promise<PlayerRecord> {
    return { ...this.records.get(id) };
  }
  async apply(id: number, field: OverrideField, value: string | null, at: number, note?: string): Promise<HistoryEntry | null> {
    const rec = { ...this.records.get(id) };
    const old = rec[field] ?? null;
    if (note !== undefined) rec.note = note;
    if (old === value) {
      this.records.set(id, rec);
      return null;
    }
    if (value === null) delete rec[field];
    else rec[field] = value;
    this.records.set(id, rec);
    const entry: HistoryEntry = { at, field, old, new: value };
    this.log.set(id, [...(this.log.get(id) ?? []), entry]);
    return entry;
  }
  async history(id: number): Promise<HistoryEntry[]> {
    return [...(this.log.get(id) ?? [])];
  }
}

interface DocClient {
  send(command: unknown): Promise<any>;
}

/** Items: pk `P#<id>` sk `CURRENT` (fields + note), and sk `H#<at padded>#<uuid>` per history entry. */
export class DynamoOverrideStore implements OverrideStore {
  constructor(
    private readonly client: DocClient,
    private readonly table: string,
  ) {}

  async all(): Promise<OverrideMap> {
    const out: OverrideMap = {};
    let key: Record<string, unknown> | undefined;
    do {
      const page = await this.client.send(
        new ScanCommand({
          TableName: this.table,
          FilterExpression: "sk = :c AND begins_with(pk, :p)",
          ExpressionAttributeValues: { ":c": "CURRENT", ":p": "P#" },
          ExclusiveStartKey: key,
        }),
      );
      for (const it of page.Items ?? []) {
        const o: PlayerOverrides = {};
        for (const f of FIELDS) if (it[f]) o[f] = it[f];
        if (FIELDS.some((f) => o[f])) out[Number(String(it.pk).slice(2))] = o;
      }
      key = page.LastEvaluatedKey;
    } while (key);
    return out;
  }

  async get(id: number): Promise<PlayerRecord> {
    const res = await this.client.send(new GetCommand({ TableName: this.table, Key: { pk: `P#${id}`, sk: "CURRENT" } }));
    const it = res.Item ?? {};
    const rec: PlayerRecord = {};
    for (const f of FIELDS) if (it[f]) rec[f] = it[f];
    if (it.note !== undefined) rec.note = it.note;
    return rec;
  }

  async apply(id: number, field: OverrideField, value: string | null, at: number, note?: string): Promise<HistoryEntry | null> {
    const sets: string[] = [];
    const removes: string[] = [];
    const names: Record<string, string> = { "#f": field };
    const values: Record<string, unknown> = {};
    if (value === null) removes.push("#f");
    else {
      sets.push("#f = :v");
      values[":v"] = value;
    }
    if (note !== undefined) {
      sets.push("#n = :n");
      names["#n"] = "note";
      values[":n"] = note;
    }
    const expr = [sets.length ? `SET ${sets.join(", ")}` : "", removes.length ? `REMOVE ${removes.join(", ")}` : ""].filter(Boolean).join(" ");
    const res = await this.client.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { pk: `P#${id}`, sk: "CURRENT" },
        UpdateExpression: expr,
        ExpressionAttributeNames: names,
        ...(Object.keys(values).length ? { ExpressionAttributeValues: values } : {}),
        ReturnValues: "ALL_OLD",
      }),
    );
    const old: string | null = res.Attributes?.[field] ?? null;
    if (old === value) return null;
    const entry: HistoryEntry = { at, field, old, new: value };
    await this.client.send(
      new PutCommand({
        TableName: this.table,
        Item: { pk: `P#${id}`, sk: `H#${String(at).padStart(13, "0")}#${randomUUID()}`, ...entry },
      }),
    );
    return entry;
  }

  async history(id: number): Promise<HistoryEntry[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: "pk = :pk AND begins_with(sk, :h)",
        ExpressionAttributeValues: { ":pk": `P#${id}`, ":h": "H#" },
      }),
    );
    return (res.Items ?? []).map((i: any) => ({ at: i.at, field: i.field, old: i.old ?? null, new: i.new ?? null }));
  }
}
