# Deployment

Deploys run only from CI: `.github/workflows/deploy.yml` on every push to `main` and on manual `workflow_dispatch`. It authenticates to AWS with GitHub OIDC (no long-lived keys), runs typecheck and tests, then `npm run deploy:ci` (`scripts/deploy.ts`).

The site build needs stack outputs (`AdminApiUrl`, `CognitoDomain`, `UserPoolClientId`). If the stack exists the script reads them first, builds, and deploys once. On the very first deploy it deploys the infrastructure, reads the outputs, builds, and deploys again to publish the site.

## One-time setup

1. Bootstrap CDK (once per account/region, with your own admin credentials):
   `npx cdk bootstrap aws://<account>/<region>`
2. Deploy the OIDC provider and deploy role:
   `aws cloudformation deploy --template-file infra/bootstrap/github-oidc.yml --stack-name iowa-smash-portal-github-oidc --capabilities CAPABILITY_NAMED_IAM`
   If the account already has the `token.actions.githubusercontent.com` provider, add `--parameter-overrides CreateOidcProvider=false`.
   Copy the `RoleArn` stack output.
3. In GitHub, create the Environment `production` (Settings > Environments). Recommended: add yourself as a required reviewer so each deploy needs approval. The role's trust policy only accepts jobs from this environment.
4. Repository variables (Settings > Secrets and variables > Actions > Variables): `AWS_ROLE_ARN` (step 2), `AWS_REGION` (must match the bootstrap region; defaults to `us-east-1`), `BUDGET_EMAIL`.
5. Secrets (preferably environment secrets on `production`): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. They are passed to `cdk deploy --parameters` on every run and never printed.

## Manual prerequisites

- SSM SecureString `/iowa-smash-portal/startgg-token` holding the StartGG token (see ADR 0001).
- Google OAuth client redirect URI: `https://<prefix>.auth.<region>.amazoncognito.com/oauth2/idpresponse` (the `CognitoDomain` output; default prefix `iowa-smash-portal`). See `docs/admin-auth.md`.
- After first sign-in, add yourself to the `admin` Cognito group.
- Raise the account's Lambda concurrent-executions quota (Service Quotas). New accounts default to 10, and reserved concurrency fails if it would leave less than 10 unreserved.

## Rollback

CloudFormation rolls back a failed deploy automatically. To undo a bad release, revert the commit on `main` (the push redeploys the previous code), or re-run the workflow from an earlier commit via `workflow_dispatch` on that ref. Buckets, the user pool and tables are `RETAIN`, so data survives.
