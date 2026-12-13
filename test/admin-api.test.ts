import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { createHandler } from "../lambda/admin/handler";

const POOL = "us-east-2_TESTPOOL";
const CLIENT = "test-client-id";
const ISS = `https://cognito-idp.us-east-2.amazonaws.com/${POOL}`;

let handler: Awaited<ReturnType<typeof createHandler>>;
let sign: (claims: Record<string, unknown>, opts?: { exp?: string }) => Promise<string>;

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  handler = await createHandler({ userPoolId: POOL, clientId: CLIENT, jwks: { keys: [jwk] } });
  sign = (claims, opts) =>
    new SignJWT({ token_use: "id", ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(ISS)
      .setAudience(CLIENT)
      .setSubject("user-1")
      .setIssuedAt()
      .setExpirationTime(opts?.exp ?? "1h")
      .sign(privateKey);
});

const call = (authorization?: string) =>
  handler({ headers: authorization ? { authorization } : {}, requestContext: { http: { method: "GET" } } } as never);

describe("admin function URL", () => {
  it("rejects a request with no token", async () => {
    expect(await call()).toMatchObject({ statusCode: 401 });
  });

  it("rejects garbage and expired tokens", async () => {
    expect(await call("Bearer nonsense")).toMatchObject({ statusCode: 401 });
    const expired = await sign({ "cognito:groups": ["admin"] }, { exp: "-1h" });
    expect(await call(`Bearer ${expired}`)).toMatchObject({ statusCode: 401 });
  });

  it("rejects a valid token without the admin group", async () => {
    const none = await sign({});
    const other = await sign({ "cognito:groups": ["fantasy"] });
    expect(await call(`Bearer ${none}`)).toMatchObject({ statusCode: 403 });
    expect(await call(`Bearer ${other}`)).toMatchObject({ statusCode: 403 });
  });

  it("accepts a token in the admin group", async () => {
    const token = await sign({ "cognito:groups": ["admin"] });
    expect(await call(`Bearer ${token}`)).toMatchObject({ statusCode: 200 });
  });
});
