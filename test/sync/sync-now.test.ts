import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { createHandler } from "../../lambda/admin/handler";
import { MemoryOverrideStore } from "../../src/overrides/store";
import { MemoryRebuildState } from "../../src/overrides/rebuild";
import { buildSnapshots } from "../../src/snapshots/build";
import { PortalStack } from "../../infra/portal-stack";

const POOL = "us-east-2_TESTPOOL";
const CLIENT = "test-client-id";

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

async function setup() {
  const syncs: number[] = [];
  const handler = await createHandler(
    { userPoolId: POOL, clientId: CLIENT, jwks },
    {
      store: new MemoryOverrideStore(), rebuild: new MemoryRebuildState(), loadRaws: async () => [],
      requestRebuild: async () => {}, requestSync: async () => void syncs.push(1),
    },
  );
  const call = async (method: string, path: string, token?: string) =>
    handler({ headers: token ? { authorization: `Bearer ${token}` } : {}, rawPath: path, requestContext: { http: { method } } } as never);
  return { call, syncs };
}

describe("Admin sync now", () => {
  it("triggers the sync for the admin only", async () => {
    const { call, syncs } = await setup();
    expect((await call("POST", "/sync")).statusCode).toBe(401);
    expect((await call("POST", "/sync", await sign({ "cognito:groups": ["fantasy"] }))).statusCode).toBe(403);
    expect(syncs).toEqual([]);
    const ok = await call("POST", "/sync", await sign({ "cognito:groups": ["admin"] }));
    expect(ok.statusCode).toBe(202);
    expect(syncs).toEqual([1]);
  });

  it("rejects other methods on /sync", async () => {
    const { call, syncs } = await setup();
    expect((await call("GET", "/sync", await sign({ "cognito:groups": ["admin"] }))).statusCode).toBe(404);
    expect(syncs).toEqual([]);
  });
});

describe("Daily Player Game pool hook", () => {
  it("lets an extension contribute Snapshot files from the merged player data", () => {
    const files = buildSnapshots([], {
      generatedAt: "2026-03-10T10:00:00.000Z",
      extensions: [({ players }) => ({ "daily/pool.json": JSON.stringify({ count: players.length }) })],
    });
    expect(JSON.parse(files["daily/pool.json"])).toEqual({ count: 0 });
  });
});

describe("stack wiring", () => {
  const template = Template.fromStack(new PortalStack(new App(), "T", { budgetEmail: "o@example.com" }));
  it("lets the admin Lambda invoke the same sync function the schedule uses", () => {
    template.hasResourceProperties("AWS::Lambda::Function", {
      Environment: { Variables: Match.objectLike({ SYNC_FUNCTION: Match.anyValue(), REBUILD_FUNCTION: Match.anyValue() }) },
    });
    const policies = JSON.stringify(template.findResources("AWS::IAM::Policy"));
    expect(policies).toContain("lambda:InvokeFunction");
  });
});
