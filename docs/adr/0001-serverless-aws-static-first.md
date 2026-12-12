# All-AWS serverless, static-first hosting

The site is served from S3 + CloudFront and deployed with a single CDK stack. Ingestion writes pre-computed JSON snapshots to S3 for all public, read-only data. Mutable data (Overrides, Fantasy Bracket picks, Daily Player Game progress if server-side) lives in DynamoDB on-demand, reached through a Lambda function URL that runs outside any VPC. The StartGG token is an SSM standard SecureString. DNS stays at the registrar with a CNAME to CloudFront and a free ACM certificate.

## Why

The $3/month hard cap, sized for 25-50 daily users, drives everything. The modelled worst case for this shape is about $0.10-0.65/month.

## Considered options

- **Vercel Hobby for serving**: $0, but non-commercial only, pauses the team when limits are exceeded, sits outside CDK, and its cron runs only daily.
- **Request-time Lambda for public reads**: adds per-request compute cost that grows with traffic. Static snapshots cost about the same regardless of traffic.
- **S3 JSON for mutable data**: no conditional writes, which picks and lock times need.
- **API Gateway HTTP or REST**: +$0.15 or +$0.53 at base traffic, and REST breaks the cap at 10x. A function URL has no endpoint charge.
- **Route 53 hosted zone**: $0.50/month against the cap. Registrar DNS costs nothing on AWS.

## Consequences

- Design constraints: no VPC or NAT, no customer-managed KMS keys, no Secrets Manager, no API Gateway REST.
- The account must be on the AWS Paid plan, because the Free plan closes the account after 6 months. AWS does not enforce the cap on the Paid plan, so reserved concurrency is the hard throttle and an AWS Budgets alert at about $1.50 is the warning.
- Public data freshness is bounded by the ingestion schedule, decided separately.
- DynamoDB runs without PITR, so backups must be handled separately.
