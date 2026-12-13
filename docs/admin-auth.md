# Admin auth setup

One Cognito user pool, Google federation only (no email/password, no Discord, no self sign-up).

## Hard requirement: Google 2-Step Verification

The Admin's Google account MUST have 2-Step Verification enabled. Cognito cannot enforce MFA on federated logins, so Google is the only second factor protecting Admin access. Do not add anyone to the `admin` group whose Google account lacks it.

## Human setup steps

1. In Google Cloud Console create an OAuth client (Web). Authorized redirect URI: `https://<cognito-domain>/oauth2/idpresponse` (the `CognitoDomain` stack output).
2. Deploy with `GoogleClientId` and `GoogleClientSecret` stack parameters (never commit them).
3. Sign in once with the Admin Google account, then add that user to the `admin` group in the Cognito console (manual assignment).
4. Build the frontend with `NEXT_PUBLIC_COGNITO_DOMAIN` (stack output `CognitoDomain`) and `NEXT_PUBLIC_COGNITO_CLIENT_ID` (`UserPoolClientId`).

The admin Lambda (`AdminApiUrl` output) verifies the Cognito ID token and rejects tokens without the `admin` group; reserved concurrency (default 2) throttles it. The frontend's hiding of the Admin area is convenience only.
