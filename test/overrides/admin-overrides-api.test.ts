import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { createHandler } from "../../lambda/admin/handler";
import { MemoryOverrideStore } from "../../src/overrides/store";
import { createRebuilder, MemoryRebuildState } from "../../src/overrides/rebuild";
import { buildSnapshots } from "../../src/snapshots/build";
import type { RawTournament } from "../../src/ingest/raw";

const POOL = "us-east-2_TESTPOOL";
const CLIENT = "test-client-id";
const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

const RAW: RawTournament = {
  id: 100, name: "Ames Weekly", slug: "tournament/ames-weekly", startAt: at("2026-03-04T19:00:00-06:00"),
  venueName: null, venueAddress: null, city: "Ames", addrState: "IA", isOnline: false,
  events: [{
    id: 1, name: "Ultimate Singles", numEntrants: 3, sets: [],
    standings: [
      { placement: 1, entrantId: 1, playerId: 501, gamerTag: "Alice", seed: 1, location: { state: "IA", city: "Ames" } },
      { placement: 2, entrantId: 2, playerId: 502, gamerTag: "Visitor", seed: 2, location: { state: "NE", city: "Omaha" } },
      { placement: 3, entrantId: 3, playerId: 503, gamerTag: "Nomad", seed: 3, location: { state: "IA", city: "Nowhereville" } },
    ],
  }],
};

let sign: (claims: Record<string, unknown>) => Promise<string>;
let jwks: { keys: unknown[] };
beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" }] };
  sign = (claims) =>
    new SignJWT({ token_use: "id", ...claims }).setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(`https://cognito-idp.us-east-2.amazonaws.com/${POOL}`).setAudience(CLIENT).setSubject("u")
      .setIssuedAt().setExpirationTime("1h").sign(privateKey);
});

async function setup(opts: { publishFails?: () => boolean } = {}) {
  const store = new MemoryOverrideStore();
  const state = new MemoryRebuildState();
  const published: Array<Record<string, string>> = [];
  const requested: number[] = [];
  const rebuilder = createRebuilder({
    state,
    publish: async () => {
      if (opts.publishFails?.()) throw new Error("S3 down");
      published.push(buildSnapshots([RAW], { generatedAt: "2026-03-10T10:00:00.000Z", overrides: await store.all() }));
    },
    log: () => {},
  });
  const handler = await createHandler(
    { userPoolId: POOL, clientId: CLIENT, jwks },
    { store, rebuild: state, loadRaws: async () => [RAW], requestRebuild: async () => void requested.push(1), now: () => 1_700_000_000_000 },
  );
  const adminToken = await sign({ "cognito:groups": ["admin"] });
  const call = async (method: string, path: string, body?: unknown, token = adminToken) => {
    const [rawPath, rawQueryString = ""] = path.split("?");
    const res = await handler({
      headers: { authorization: `Bearer ${token}` }, rawPath, rawQueryString,
      requestContext: { http: { method } }, body: body === undefined ? undefined : JSON.stringify(body),
    } as never);
    return { status: res.statusCode, json: JSON.parse(res.body) };
  };
  return { call, store, state, rebuilder, published, requested, sign };
}

describe("Admin Players search", () => {
  it("finds players by tag, including non-Iowa ones, and applies the filters", async () => {
    const { call } = await setup();
    expect((await call("GET", "/players?q=alic")).json.players.map((p: any) => p.id)).toEqual([501]);
    const visitor = (await call("GET", "/players?q=visitor")).json.players[0];
    expect(visitor).toMatchObject({ id: 502, iowaPlayer: false, hasOverride: false });
    expect((await call("GET", "/players?noRegion=1")).json.players.map((p: any) => p.id)).toEqual([502]);
    await call("PUT", "/players/502/overrides/region", { value: "ames" });
    expect((await call("GET", "/players?hasOverride=1")).json.players.map((p: any) => p.id)).toEqual([502]);
    expect((await call("GET", "/players?noRegion=1")).json.players).toEqual([]);
  });
});

describe("Admin Override editor API", () => {
  it("shows derived value + basis, current Override and effective value per row", async () => {
    const { call } = await setup();
    await call("PUT", "/players/501/overrides/main", { value: "Fox" });
    const { json } = await call("GET", "/players/501");
    expect(json.rows.main).toEqual({ derived: null, basis: expect.any(String), override: "Fox", effective: "Fox" });
    expect(json.rows.region).toMatchObject({ derived: "ames", basis: "StartGG location", override: null, effective: "ames" });
    expect(json.rows.secondary).toMatchObject({ override: null, effective: null });
    expect((await call("GET", "/players/503")).json.rows.region).toMatchObject({ derived: "ames", basis: "Most tournaments attended" });
    expect((await call("GET", "/players/502")).json.rows.region).toMatchObject({ derived: null, basis: "No Region", effective: null });
  });

  it("rejects non-admins and non-roster / unknown values, without writing", async () => {
    const { call, store, sign } = await setup();
    const other = await sign({ "cognito:groups": ["fantasy"] });
    expect((await call("PUT", "/players/501/overrides/main", { value: "Fox" }, other)).status).toBe(403);
    expect((await call("PUT", "/players/501/overrides/main", { value: "Not A Fighter" })).status).toBe(400);
    expect((await call("PUT", "/players/501/overrides/region", { value: "atlantis" })).status).toBe(400);
    expect((await call("PUT", "/players/501/overrides/hat", { value: "x" })).status).toBe(400);
    expect((await call("PUT", "/players/999/overrides/main", { value: "Fox" })).status).toBe(404);
    expect(await store.all()).toEqual({});
  });

  it("Set and Clear write the Override and append history (timestamp, field, old, new) plus a note", async () => {
    const { call } = await setup();
    const set = await call("PUT", "/players/501/overrides/secondary", { value: "Marth", note: "Plays Marth at locals" });
    expect(set.status).toBe(200);
    await call("PUT", "/players/501/overrides/secondary", { value: "Roy" });
    await call("DELETE", "/players/501/overrides/secondary");
    const { json } = await call("GET", "/players/501");
    expect(json.note).toBe("Plays Marth at locals");
    expect(json.rows.secondary).toMatchObject({ override: null, effective: null });
    expect(json.history).toEqual([
      { at: 1_700_000_000_000, field: "secondary", old: null, new: "Marth" },
      { at: 1_700_000_000_000, field: "secondary", old: "Marth", new: "Roy" },
      { at: 1_700_000_000_000, field: "secondary", old: "Roy", new: null },
    ]);
  });

  it("a no-op save adds no history and requests no rebuild", async () => {
    const { call, requested } = await setup();
    await call("PUT", "/players/501/overrides/main", { value: "Fox" });
    await call("PUT", "/players/501/overrides/main", { value: "Fox" });
    await call("DELETE", "/players/501/overrides/region");
    expect((await call("GET", "/players/501")).json.history).toHaveLength(1);
    expect(requested).toHaveLength(1);
  });

  it("Set, Clear for Main/Secondary/Region reach the public Snapshots after publish", async () => {
    const { call, rebuilder, published } = await setup();
    const players = () => JSON.parse(published.at(-1)!["players/index.json"]).players.map((p: any) => p.id);
    for (const [field, value] of [["main", "Fox"], ["secondary", "Marth"], ["region", "quad-cities"]] as const) {
      await call("PUT", `/players/501/overrides/${field}`, { value });
    }
    await rebuilder.run();
    expect(JSON.parse(published.at(-1)!["players/501.json"])).toMatchObject({ main: "Fox", secondary: "Marth", region: "quad-cities" });
    await call("PUT", "/players/502/overrides/region", { value: "ames" });
    await rebuilder.run();
    expect(players()).toContain(502);
    for (const f of ["main", "secondary", "region"]) await call("DELETE", `/players/501/overrides/${f}`);
    await call("DELETE", "/players/502/overrides/region");
    await rebuilder.run();
    expect(JSON.parse(published.at(-1)!["players/501.json"])).toMatchObject({ main: null, secondary: null, region: "ames" });
    expect(players()).not.toContain(502);
  });
});

describe("rebuild status", () => {
  it("rapid saves coalesce into one rebuild", async () => {
    const { call, rebuilder, published, state } = await setup();
    for (const v of ["Fox", "Falco", "Marth", "Roy", "Ike"]) await call("PUT", "/players/501/overrides/main", { value: v });
    expect((await call("GET", "/rebuild")).json).toMatchObject({ pending: true, state: "idle" });
    // Each save fired a worker; reserved concurrency 1 runs them one at a time, and only the first publishes.
    const results = [await rebuilder.run(), await rebuilder.run(), await rebuilder.run()];
    expect(published).toHaveLength(1);
    expect(results.filter((r) => r === "published")).toHaveLength(1);
    expect(JSON.parse(published[0]["players/501.json"]).main).toBe("Ike");
    expect((await call("GET", "/rebuild")).json).toMatchObject({ pending: false, state: "idle" });
    expect((await state.get()).published).toBe(5);
  });

  it("a failed rebuild keeps the Override saved, reports failed, and Retry publishes it", async () => {
    let fail = true;
    const { call, rebuilder, published, requested } = await setup({ publishFails: () => fail });
    await call("PUT", "/players/501/overrides/main", { value: "Fox" });
    expect(await rebuilder.run()).toBe("failed");
    expect((await call("GET", "/players/501")).json.rows.main.override).toBe("Fox");
    expect((await call("GET", "/rebuild")).json).toMatchObject({ pending: true, state: "failed", error: "S3 down" });
    fail = false;
    const before = requested.length;
    expect((await call("POST", "/rebuild")).status).toBe(202);
    expect(requested.length).toBe(before + 1);
    expect(await rebuilder.run()).toBe("published");
    expect(published).toHaveLength(1);
    expect((await call("GET", "/rebuild")).json).toMatchObject({ pending: false, state: "idle" });
  });
});
