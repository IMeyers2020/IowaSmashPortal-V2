# Snapshot contract and Games platform

For the Daily Player Game and Fantasy Bracket builders. The Games read Snapshots and never call StartGG.

## Versioning

Every Snapshot JSON file carries `schemaVersion` (currently `1`, `SCHEMA_VERSION` in `src/snapshots/build.ts`). Additive changes (new optional fields) keep the version. A breaking change (rename, removal, type change) bumps `SCHEMA_VERSION`; consumers must check it and fail soft on an unknown version. The authoritative types are the exported interfaces in `src/snapshots/build.ts`.

## Reading Snapshots

Files are public, read-only JSON at `https://<site>/snapshots/<path>` (CloudFront over the private Snapshot bucket, 5 minute edge cache). Overrides (Main, Secondary, Region) are already merged in. Files are rewritten only when their content hash changes. `manifest.json` is written last and carries `dataUpdatedAt`; use it to detect a fresh build.

| Path | Shape |
| --- | --- |
| `manifest.json` | `{ schemaVersion, dataUpdatedAt }` |
| `regions/index.json` | `{ schemaVersion, regions: [{ slug, name }] }` |
| `players/index.json` | `{ schemaVersion, players: [{ id, slug, gamerTag, region }] }` (Iowa Players only) |
| `players/<id>.json` | `PlayerSnapshot`: id, slug, gamerTag, region, `main`, `secondary` (null when unknown), startggUrl, setsWon, setsPlayed, winRate, tournaments, bestPlacement, firstYear, history[] |
| `tournaments/index.json` | `{ schemaVersion, tournaments: [{ id, slug, name, startAt, weekStart, city, region, entrants }] }` |
| `tournaments/<id>.json` | `TournamentSnapshot`: summary fields, venue, startggUrl, standings[], upsets[] |
| `rankings/<scope>/<period>.json` | `RankingsSnapshot`; scope is `statewide` or a Region slug, period is `this-year`, `last-year` or `all-time` |
| `weeks/index.json` | `{ schemaVersion, weeks[], currentWeek, latestCompleted }` |
| `weeks/<YYYY-MM-DD>.json` | `WeekSnapshot` (Monday start, Central) |

Timestamps are Unix seconds. `main` and `secondary` are null until StartGG data or an Admin Override supplies them; the Daily Player Game must treat null as "needs a main" (Admin "Needs a main" tab).

## Adding a Game Snapshot

`buildSnapshots(raws, { extensions })` accepts `SnapshotExtension` functions. Each receives the Override-merged `players`, the `overrides` and `generatedAt`, and returns extra `path -> JSON` files that are hashed and written like any other Snapshot. Because both the nightly sync and the Override rebuild call the same `publishSnapshots`, an extension re-runs whenever a main or Region changes. This is the hook for the Daily Player pool Snapshot (for example `daily/pool.json`); register it where `publishSnapshots` is called (`src/ingest/sync-handler.ts`, `src/overrides/rebuild-handler.ts`). New files need `schemaVersion` and an entry in the table above.

## Shared auth and function-URL pattern

- One Cognito user pool with Google federation (see `docs/admin-auth.md`). Groups gate access: `admin` today; add a group (for example `fantasy`) for a Game's signed-in users with `CfnUserPoolGroup`. The web client ID is shared.
- Each endpoint is a Lambda function URL with `authType: NONE`, outside any VPC, with reserved concurrency as the throttle (ADR 0001). The Lambda verifies the Cognito ID token itself (`aws-jwt-verify`, `tokenUse: "id"`), then checks the group. See `lambda/admin/handler.ts` (`createHandler`) for the verifier and `lambda/admin/overrides-api.ts` for routing. A new Game endpoint copies this pair: a handler that verifies the token and checks its own group, and a route table.
- CORS allows only the site origin and `http://localhost:3000`. Clients send `Authorization: Bearer <idToken>`.
- No new infrastructure categories: no API Gateway, Secrets Manager, KMS or VPC. Add a `NodejsFunction`, `addFunctionUrl`, table grants and a stack output in `infra/portal-stack.ts`, with a template test.

## Admin sync now

`POST /sync` on the admin function URL (admin group only) asynchronously invokes the same `SyncFn` the 4am schedule uses (`SYNC_FUNCTION` env). It resumes from the shared DynamoDB checkpoint, and reserved concurrency 1 stops overlapping runs. Use it to repair a failed nightly run; progress and failures show in the SyncFn log group and the existing alarms.
