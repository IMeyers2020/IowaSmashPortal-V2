import { GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

export interface RebuildStatus {
  /** Bumped on every Override change. */
  dirty: number;
  /** The dirty version whose Snapshots are live. */
  published: number;
  state: "idle" | "publishing" | "failed";
  error?: string;
}

/** Tracks which Override version is published. Lives beside the Overrides. */
export interface RebuildState {
  markDirty(): Promise<number>;
  get(): Promise<RebuildStatus>;
  setState(state: RebuildStatus["state"], error?: string): Promise<void>;
  setPublished(version: number): Promise<void>;
}

export class MemoryRebuildState implements RebuildState {
  status: RebuildStatus = { dirty: 0, published: 0, state: "idle" };
  async markDirty() {
    return ++this.status.dirty;
  }
  async get() {
    return { ...this.status };
  }
  async setState(state: RebuildStatus["state"], error?: string) {
    this.status = { ...this.status, state, error };
  }
  async setPublished(version: number) {
    this.status = { ...this.status, published: Math.max(this.status.published, version) };
  }
}

interface DocClient {
  send(command: unknown): Promise<any>;
}
const KEY = { pk: "META", sk: "REBUILD" };

export class DynamoRebuildState implements RebuildState {
  constructor(
    private readonly client: DocClient,
    private readonly table: string,
  ) {}
  async markDirty() {
    const res = await this.client.send(
      new UpdateCommand({
        TableName: this.table,
        Key: KEY,
        UpdateExpression: "ADD dirty :one",
        ExpressionAttributeValues: { ":one": 1 },
        ReturnValues: "UPDATED_NEW",
      }),
    );
    return res.Attributes.dirty as number;
  }
  async get(): Promise<RebuildStatus> {
    const it = (await this.client.send(new GetCommand({ TableName: this.table, Key: KEY }))).Item ?? {};
    return { dirty: it.dirty ?? 0, published: it.published ?? 0, state: it.state ?? "idle", error: it.error };
  }
  async setState(state: RebuildStatus["state"], error?: string) {
    await this.client.send(
      new UpdateCommand({
        TableName: this.table,
        Key: KEY,
        UpdateExpression: "SET #s = :s, #e = :e",
        ExpressionAttributeNames: { "#s": "state", "#e": "error" },
        ExpressionAttributeValues: { ":s": state, ":e": error ?? null },
      }),
    );
  }
  async setPublished(version: number) {
    await this.client.send(
      new UpdateCommand({
        TableName: this.table,
        Key: KEY,
        UpdateExpression: "SET published = :v",
        ConditionExpression: "attribute_not_exists(published) OR published < :v",
        ExpressionAttributeValues: { ":v": version },
      }),
    ).catch((e) => {
      if (e?.name !== "ConditionalCheckFailedException") throw e;
    });
  }
}

export interface RebuilderDeps {
  state: RebuildState;
  /** Builds and publishes the affected Snapshots from the current Overrides. Throws on failure. */
  publish: () => Promise<void>;
  /** Debounce window so a burst of saves is picked up by one rebuild. */
  wait?: () => Promise<void>;
  log?: (msg: string) => void;
}

/**
 * The async rebuild worker. Every Override save marks the state dirty and fires a worker; many
 * workers may fire, but each waits out the debounce window, then publishes only if the published
 * version is behind, so a burst of saves costs one rebuild. Failure never touches the saved Overrides.
 */
export function createRebuilder(deps: RebuilderDeps) {
  return {
    async run(): Promise<"published" | "noop" | "failed"> {
      await deps.wait?.();
      for (;;) {
        const s = await deps.state.get();
        if (s.published >= s.dirty && s.state !== "failed") return "noop";
        await deps.state.setState("publishing");
        try {
          await deps.publish();
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          (deps.log ?? console.error)(`SNAPSHOT_REBUILD_FAILED ${msg}`);
          await deps.state.setState("failed", msg);
          return "failed";
        }
        await deps.state.setPublished(s.dirty);
        const after = await deps.state.get();
        if (after.published >= after.dirty) {
          await deps.state.setState("idle");
          return "published";
        }
      }
    },
  };
}
