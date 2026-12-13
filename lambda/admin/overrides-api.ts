import type { RawTournament } from "../../src/ingest/raw";
import { editorRows, allPlayers, searchPlayers } from "../../src/overrides/admin-players";
import { FIELDS, ROSTER, type OverrideField } from "../../src/overrides/model";
import type { RebuildState } from "../../src/overrides/rebuild";
import type { OverrideStore } from "../../src/overrides/store";
import { REGIONS } from "../../src/regions/config";

export interface AdminDeps {
  store: OverrideStore;
  rebuild: RebuildState;
  /** Fires the async rebuild worker (does not wait for it). */
  requestRebuild: () => Promise<void>;
  /** Fires the scheduled sync function (same checkpointed run as the nightly one; does not wait). */
  requestSync?: () => Promise<void>;
  loadRaws: () => Promise<RawTournament[]>;
  now?: () => number;
}
export interface ApiRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}
export interface ApiResponse {
  status: number;
  body: unknown;
}

const res = (status: number, body: unknown): ApiResponse => ({ status, body });
const CACHE_MS = 5 * 60 * 1000;

/** Routes for the Admin Players editor. Admin authorisation has already happened. */
export function createOverridesApi(deps: AdminDeps) {
  const now = deps.now ?? Date.now;
  let cache: { at: number; players: ReturnType<typeof allPlayers> } | undefined;
  const players = async () => {
    if (!cache || now() - cache.at > CACHE_MS) cache = { at: now(), players: allPlayers(await deps.loadRaws()) };
    return cache.players;
  };
  const status = async () => {
    const s = await deps.rebuild.get();
    return { ...s, pending: s.published < s.dirty };
  };

  return async (req: ApiRequest): Promise<ApiResponse> => {
    const parts = req.path.split("/").filter(Boolean);
    if (parts[0] === "rebuild" && parts.length === 1) {
      if (req.method === "GET") return res(200, await status());
      if (req.method === "POST") {
        await deps.requestRebuild();
        return res(202, await status());
      }
    }
    if (parts[0] === "sync" && parts.length === 1 && req.method === "POST") {
      if (!deps.requestSync) return res(501, { error: "sync not configured" });
      await deps.requestSync();
      return res(202, { started: true });
    }
    if (parts[0] !== "players") return res(404, { error: "not found" });

    if (parts.length === 1 && req.method === "GET") {
      const overrides = await deps.store.all();
      const q = req.query;
      return res(200, {
        players: searchPlayers(await players(), overrides, {
          text: q.get("q") ?? undefined, hasOverride: q.get("hasOverride") === "1", noRegion: q.get("noRegion") === "1",
        }),
      });
    }

    const id = Number(parts[1]);
    const player = Number.isInteger(id) ? (await players()).find((p) => p.id === id) : undefined;
    if (!player) return res(404, { error: "unknown player" });

    if (parts.length === 2 && req.method === "GET") {
      const record = await deps.store.get(id);
      return res(200, {
        id, gamerTag: player.gamerTag, note: record.note ?? "", rows: editorRows(player, record),
        history: await deps.store.history(id), roster: ROSTER, regions: REGIONS.map((r) => ({ slug: r.slug, name: r.name })),
        publish: await status(),
      });
    }

    if (parts.length === 4 && parts[2] === "overrides" && (req.method === "PUT" || req.method === "DELETE")) {
      const field = parts[3] as OverrideField;
      if (!FIELDS.includes(field)) return res(400, { error: "unknown field" });
      const body = (req.body ?? {}) as { value?: unknown; note?: unknown };
      let value: string | null = null;
      if (req.method === "PUT") {
        const valid = field === "region" ? REGIONS.map((r) => r.slug) : ROSTER;
        if (typeof body.value !== "string" || !valid.includes(body.value)) return res(400, { error: `invalid ${field}` });
        value = body.value;
      }
      const note = typeof body.note === "string" ? body.note : undefined;
      // DynamoDB first; only then ask for the rebuild.
      const entry = await deps.store.apply(id, field, value, now(), note);
      if (entry) {
        await deps.rebuild.markDirty();
        await deps.requestRebuild();
      }
      return res(200, { changed: !!entry, publish: await status() });
    }
    return res(404, { error: "not found" });
  };
}
