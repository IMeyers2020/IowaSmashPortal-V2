import { CognitoJwtVerifier } from "aws-jwt-verify";
import type { Jwk, Jwks } from "aws-jwt-verify/jwk";

export interface AdminConfig {
  userPoolId: string;
  clientId: string;
  /** Pre-loaded keys (tests); production fetches them from Cognito. */
  jwks?: { keys: unknown[] };
}

interface UrlEvent {
  headers?: Record<string, string | undefined>;
}
interface UrlResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

const reply = (statusCode: number, body: unknown): UrlResult => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export async function createHandler(config: AdminConfig) {
  const verifier = CognitoJwtVerifier.create({
    userPoolId: config.userPoolId,
    clientId: config.clientId,
    tokenUse: "id",
  });
  if (config.jwks) verifier.cacheJwks(config.jwks as Jwks);

  return async (event: UrlEvent): Promise<UrlResult> => {
    const header = event.headers?.authorization ?? event.headers?.Authorization;
    const token = header?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply(401, { error: "missing token" });

    let groups: unknown;
    try {
      groups = (await verifier.verify(token))["cognito:groups"];
    } catch {
      return reply(401, { error: "invalid token" });
    }
    if (!Array.isArray(groups) || !groups.includes("admin")) return reply(403, { error: "admin only" });

    return reply(200, { ok: true });
  };
}

export type { Jwk };

let cached: ReturnType<typeof createHandler> | undefined;
/** Lambda entry point. Overrides endpoints are added by later tickets. */
export const handler = async (event: UrlEvent) => {
  cached ??= createHandler({
    userPoolId: process.env.USER_POOL_ID!,
    clientId: process.env.USER_POOL_CLIENT_ID!,
  });
  return (await cached)(event);
};
