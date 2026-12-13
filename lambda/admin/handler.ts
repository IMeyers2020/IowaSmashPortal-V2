import { CognitoJwtVerifier } from "aws-jwt-verify";
import type { Jwk, Jwks } from "aws-jwt-verify/jwk";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { DynamoRawStore } from "../../src/ingest/raw-store";
import { DynamoRebuildState } from "../../src/overrides/rebuild";
import { DynamoOverrideStore } from "../../src/overrides/store";
import { createOverridesApi, type AdminDeps } from "./overrides-api";

export interface AdminConfig {
  userPoolId: string;
  clientId: string;
  /** Pre-loaded keys (tests); production fetches them from Cognito. */
  jwks?: { keys: unknown[] };
}

interface UrlEvent {
  headers?: Record<string, string | undefined>;
  rawPath?: string;
  rawQueryString?: string;
  body?: string;
  isBase64Encoded?: boolean;
  requestContext?: { http?: { method?: string } };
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

export async function createHandler(config: AdminConfig, deps?: AdminDeps) {
  const api = deps && createOverridesApi(deps);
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

    const path = event.rawPath ?? "/";
    if (!api || path === "/") return reply(200, { ok: true });
    let body: unknown;
    if (event.body) {
      try {
        const text = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
        body = JSON.parse(text);
      } catch {
        return reply(400, { error: "invalid JSON" });
      }
    }
    const out = await api({
      method: (event.requestContext?.http?.method ?? "GET").toUpperCase(),
      path,
      query: new URLSearchParams(event.rawQueryString ?? ""),
      body,
    });
    return reply(out.status, out.body);
  };
}

export type { Jwk };

let cached: ReturnType<typeof createHandler> | undefined;
/** Lambda entry point. Env: USER_POOL_ID, USER_POOL_CLIENT_ID, OVERRIDES_TABLE, RAW_TABLE, REBUILD_FUNCTION, SYNC_FUNCTION. */
export const handler = async (event: UrlEvent) => {
  cached ??= (async () => {
    const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}));
    const lambda = new LambdaClient({});
    const overridesTable = process.env.OVERRIDES_TABLE!;
    return createHandler(
      { userPoolId: process.env.USER_POOL_ID!, clientId: process.env.USER_POOL_CLIENT_ID! },
      {
        store: new DynamoOverrideStore(doc, overridesTable),
        rebuild: new DynamoRebuildState(doc, overridesTable),
        loadRaws: () => new DynamoRawStore(doc, process.env.RAW_TABLE!).latest(),
        requestSync: async () => {
          await lambda.send(new InvokeCommand({ FunctionName: process.env.SYNC_FUNCTION!, InvocationType: "Event" }));
        },
        requestRebuild: async () => {
          await lambda.send(new InvokeCommand({ FunctionName: process.env.REBUILD_FUNCTION!, InvocationType: "Event" }));
        },
      },
    );
  })();
  return (await cached)(event);
};
