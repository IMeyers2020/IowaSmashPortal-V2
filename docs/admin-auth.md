# Admin auth setup

One Cognito user pool, Google federation only (no email/password, no Discord, no self sign-up).

## Hard requirement: Google 2-Step Verification

The Admin's Google account MUST have 2-Step Verification enabled. Cognito cannot enforce MFA on federated logins, so Google is the only second factor protecting Admin access. Do not add anyone to the `admin` group whose Google account lacks it.

## Human setup steps

Deploys are done by CI; see `docs/deployment.md` for one-time AWS/GitHub setup.

1. In Google Cloud Console create an OAuth client (Web). Authorized redirect URI: `https://<cognito-domain>/oauth2/idpresponse` (the `CognitoDomain` stack output).
2. Deploy with `GoogleClientId` and `GoogleClientSecret` stack parameters (never commit them).
3. Sign in once with the Admin Google account, then add that user to the `admin` group in the Cognito console (manual assignment).
4. Build the frontend with `NEXT_PUBLIC_COGNITO_DOMAIN` (stack output `CognitoDomain`) and `NEXT_PUBLIC_COGNITO_CLIENT_ID` (`UserPoolClientId`), and `NEXT_PUBLIC_ADMIN_API_URL` (`AdminApiUrl`, no trailing slash) for the Players editor.

The admin Lambda (`AdminApiUrl` output) verifies the Cognito ID token and rejects tokens without the `admin` group; reserved concurrency (default 2) throttles it. The frontend's hiding of the Admin area is convenience only.

## Overrides flow

The Players tab calls the admin Lambda (`/players`, `/players/{id}`, `PUT|DELETE /players/{id}/overrides/{main|secondary|region}`, `GET|POST /rebuild`). Every write goes to the Overrides DynamoDB table first (with an append-only history item), then fires the async `RebuildFn` (reserved concurrency 1, 5s debounce) which rebuilds the Snapshots with Overrides merged and writes only changed files. A failed rebuild leaves the Override saved; the UI shows "Saved, not yet published" with Retry (`POST /rebuild`). The nightly sync also merges Overrides, so they always win.

See `docs/snapshot-contract.md` for the Snapshot schemas, the function-URL pattern for the Games, and `POST /sync` (Admin sync now).
