# Worst-case monthly cost of candidate hosting and data shapes

Answers issue #4. Researched 2026-12-12 from first-party AWS and Vercel pages only. Prices are US East (N. Virginia) unless stated.

## Bottom line

- A pure serverless AWS shape (S3 + CloudFront, Lambda, DynamoDB on-demand or S3 JSON, EventBridge Scheduler, SSM Parameter Store) costs well under $1/month in the worst case at 25-50 daily users, even if every free tier is ignored. About $0.3-0.5 is the modelled worst case for the AWS-only compute/data path.
- The cap is broken by a small set of "hidden" items, not by usage. A NAT gateway alone is about $32/month. Keep Lambda out of a VPC.
- Two small fixed charges are easy to miss and count against the $3: a Route 53 hosted zone ($0.50/month; the domain registration is excluded from the cap, the zone is not) and Secrets Manager ($0.40 per secret per month). SSM Parameter Store standard parameters are $0.
- Free-tier expiry matters less than it looks: the modelled worst case is under the cap with no free tier at all. But note the new-account "Free plan" closes the whole account after 6 months (see Free tier section). Plan to be on the Paid plan.
- Vercel Hobby is $0 with no overage billing (it pauses instead), but it is restricted to personal / non-commercial use and its cron is once per day, so it cannot do hourly ingestion by itself.

## Usage model (assumptions, not sourced)

"Worst case" here means 50 daily users on a spike day, then a 10x stress on top.

| Item | Base worst case | 10x stress |
|---|---|---|
| Users per day | 50 | 500 |
| API requests per month | 150,000 (50 users x 20 page views x 5 calls x 30 days) | 1,500,000 |
| Static data out per month | 30 GB (1 MB per page view) | 300 GB |
| Lambda per API request | 200 ms at 512 MB = 0.1 GB-s | same |
| Scheduled ingestion | hourly, 720 runs/month, 10 s at 512 MB, 100 items written per run | same |
| Stored data | under 1 GB | same |

## Unit prices used

| Item | Price | Source |
|---|---|---|
| Lambda requests | $0.20 per 1M | [Lambda pricing](https://aws.amazon.com/lambda/pricing/) (Managed Instances section and examples state the rate) |
| Lambda duration (x86) | $0.0000166667 per GB-s | [Lambda pricing](https://aws.amazon.com/lambda/pricing/) |
| Lambda free tier | 1M requests and 400,000 GB-s per month | [Lambda pricing](https://aws.amazon.com/lambda/pricing/) |
| Lambda function URL | no charge for the endpoint; pay only invocations and compute | [Choose function URL vs API Gateway](https://docs.aws.amazon.com/lambda/latest/dg/furls-http-invoke-decision.html) |
| DynamoDB on-demand writes | $0.625 per 1M WRU (1 KB each) | [DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/) (worked examples) |
| DynamoDB on-demand reads | $0.125 per 1M RRU (4 KB; eventually consistent = 0.5 RRU) | same |
| DynamoDB storage | $0.25 per GB-month, first 25 GB free | same |
| DynamoDB PITR | $0.20 per GB-month | same |
| S3 GET | $0.0004 per 1,000 | [S3 pricing](https://aws.amazon.com/s3/pricing/) |
| S3 PUT/LIST | rate is in the S3 page's price table, which did not render in my fetch | not verified; see "Gaps" |
| CloudFront (pay-as-you-go) | first 1 TB out and first 10M HTTP(S) requests per month are free; then $0.085/GB (US/Canada/Mexico), $0.0100 per 10,000 HTTPS requests | [CloudFront pay-as-you-go](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/) |
| CloudFront flat-rate Free plan | $0/month, no overage charges; 1M requests and 100 GB per month allowance | [CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/) |
| API Gateway HTTP API | about $1.00 per 1M (derived from the page's own example) | [API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/) |
| API Gateway REST API | $3.50 per 1M, plus $0.09/GB out | same |
| EventBridge Scheduler | 14M invocations per month free, then $1.00 per 1M | [EventBridge pricing](https://aws.amazon.com/eventbridge/pricing/) |
| Route 53 hosted zone | $0.50 per month (not prorated); queries to alias records for CloudFront or API Gateway are free | [Route 53 pricing](https://aws.amazon.com/route53/pricing/) |
| Secrets Manager | $0.40 per secret per month, $0.05 per 10,000 API calls | [Secrets Manager pricing](https://aws.amazon.com/secrets-manager/pricing/) |
| SSM Parameter Store | standard parameters: no additional charge; advanced $0.05 per parameter per month | [Systems Manager pricing](https://aws.amazon.com/systems-manager/pricing/) |
| KMS | $1/month per customer-managed key; AWS-managed keys have no key charge; 20,000 requests/month free | [KMS pricing](https://aws.amazon.com/kms/pricing/) |
| CloudWatch Logs | about $0.50 per GB ingested; 5 GB free (ingestion, archive, Insights scans) | [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/) (worked examples) |
| CloudWatch alarm | $0.10 per standard alarm metric; 10 free | same |
| NAT gateway | $0.045 per hour plus $0.045 per GB processed | [VPC pricing](https://aws.amazon.com/vpc/pricing/) |

## Worst-case monthly cost per shape (no free tier applied)

Calculation, base case unless noted.

- Lambda API: 150,000 x $0.20/M = $0.03; compute 150,000 x 0.1 GB-s = 15,000 GB-s x $0.0000166667 = $0.25. Total $0.28. At 10x: $2.80 (the free tier of 1M requests and 400,000 GB-s would cut this to $0).
- Lambda hourly ingestion: 720 runs x 10 s x 0.5 GB = 3,600 GB-s = $0.06, plus $0.0001 requests.
- EventBridge Scheduler: 720 invocations per month, far inside the 14M free allowance; even unfree it is $0.0007.
- DynamoDB on-demand: reads 150,000 x 0.5 RRU = 75,000 RRU = $0.009; ingestion writes 720 x 100 = 72,000 WRU = $0.045; storage 1 GB = $0.25 if the free 25 GB is ignored. Total about $0.31 with zero free tier. At 10x reads: $0.09 for reads, total about $0.39.
- S3 JSON files: GET 150,000 x $0.0004/1,000 = $0.06; PUT 720 per month (rate unverified, on the order of fractions of a cent); storage under 1 GB (cents). Total about $0.07-0.10. At 10x: $0.60 for GETs.
- CloudFront for the static site: 30 GB and about 150,000 to 1M requests sit inside the always-free 1 TB and 10M requests: $0. At 10x (300 GB) still $0.
- API Gateway HTTP API in front of Lambda: 150,000 x $1.00/M = $0.15 (REST: $0.53 plus data). At 10x: $1.50 (REST: $5.25, over the cap). Free tier is 12 months only.
- Lambda function URL instead of API Gateway: $0 for the endpoint.

| Shape | Base worst case | 10x stress | Notes |
|---|---|---|---|
| A. S3+CloudFront static, Lambda function URL, DynamoDB on-demand, EventBridge Scheduler to Lambda | ~$0.65 (0.28+0.06+0.31) | ~$3.3 | The 10x figure is dominated by Lambda compute; the Lambda free tier brings it to ~$0.4 |
| B. Same but S3 JSON files in place of DynamoDB | ~$0.45 | ~$3.5 w/o free tier; ~$0.6 with | Public JSON via CloudFront cached means GETs mostly hit the CDN (S3 GET cost can drop to nearly $0) |
| C. Static on S3/CloudFront only, ingestion writes JSON, no request-time Lambda | ~$0.10 | ~$0.10 | Cheapest; no per-request compute at all |
| D. A or B with API Gateway HTTP API | +$0.15 | +$1.50 | Needed only for custom domain / auth features. Function URL has no equivalent charge |
| E. A or B with API Gateway REST API | +$0.53 | +$5.25 | Breaks cap at 10x. Avoid |
| F. Vercel Hobby serving | $0 | $0 (paused, not billed, if limits exceeded) | Plus AWS for scheduled ingestion if needed |

Takeaway on DynamoDB vs S3 JSON: both are cents per month at this scale. DynamoDB's real recurring line is storage ($0.25/GB-month, 25 GB free), PITR if enabled ($0.20/GB-month), and the fact that its on-demand reads and writes do not get the free-tier allowance (see next section). S3 JSON behind CloudFront is cheaper and has no per-request database cost, but lacks queries and conditional writes.

## Fixed "hidden" costs, ordered by risk to the $3 cap

| Item | Monthly cost | Avoidable? |
|---|---|---|
| NAT gateway (any VPC-attached Lambda reaching the internet, e.g. the StartGG API) | $0.045 x 720 h = about $32.40, plus $0.045/GB | Yes: do not attach Lambda to a VPC. The VPC pricing page itself notes a gateway VPC endpoint avoids the S3 processing charge |
| Customer-managed KMS key | $1.00 | Yes: use AWS-managed keys (no key charge) |
| Route 53 hosted zone | $0.50 | Partly: only if DNS lives in Route 53. Alias queries to CloudFront are free. Domain registration is outside the cap but the zone is not |
| Secrets Manager for StartGG token | $0.40 + $0.05 per 10,000 calls | Yes: use SSM Parameter Store standard parameter ($0) |
| SSM advanced parameter | $0.05 | Standard parameter is enough for one token |
| CloudWatch Logs | $0.50/GB over 5 GB free | Low risk: 150,000 small log lines is well under 1 GB; set short retention to bound storage |
| CloudWatch alarms/dashboards | $0.10 per alarm over 10; 3 dashboards free | Keep to 10 alarm metrics or fewer (budget alerting only) |
| Data transfer out | CloudFront 1 TB free; plus 100 GB/month aggregate AWS-wide free per the DynamoDB page | Not an issue at this scale |
| API Gateway REST | $3.50 per 1M | Use a Lambda function URL or HTTP API |

Recommended token storage: SSM Parameter Store standard SecureString (free, encrypted with the AWS-managed key), versus Secrets Manager at $0.40 per secret. Secrets Manager's value is rotation, which a StartGG personal token does not use. This conclusion rests on the standard-parameter "no additional charge" statement and the KMS statement that AWS-managed keys have no creation/storage charge but API requests to them are billable beyond the 20,000 free requests (negligible here).

## Free tier: what expires and what does not

- New accounts (since July 15, 2025) get a Free plan or a Paid plan. The Free plan gives up to $200 in credits and "ends after six months or when your credits are fully used - whichever occurs first." After that the account closes automatically; AWS retains content for 90 days, and you can upgrade to the Paid plan within that window. Sources: [AWS Free Tier](https://aws.amazon.com/free/), [Choosing a plan](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html).
- Implication for CDK: the Free plan is limited to "select services", and the account will be closed at 6 months. The project should be built assuming the Paid plan (pay-as-you-go, no cap enforced by AWS), so the $3 cap must be enforced by a budget alarm and by design, not by the plan.
- "Always free" is a separate category: 30+ services free within monthly limits on both plans ([AWS Free Tier](https://aws.amazon.com/free/)). On the pages I read:
  - CloudFront: labelled "Included in Always Free Tier" (1 TB out, 10M requests, 2M CloudFront Function invocations) ([CloudFront pay-as-you-go](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/)).
  - DynamoDB: monthly free tier of 25 WCU/25 RCU provisioned and 25 GB storage, "per Region, per-payer account". The page says it "uses provisioned capacity", so on-demand tables should not be assumed to be covered for requests ([DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/)).
  - EventBridge Scheduler: 14M invocations per month free, no expiry stated ([EventBridge pricing](https://aws.amazon.com/eventbridge/pricing/)).
  - KMS: 20,000 requests per month free ([KMS pricing](https://aws.amazon.com/kms/pricing/)).
  - CloudWatch: 5 GB logs, 10 custom metrics, 10 alarm metrics, 3 dashboards ([CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)).
  - Lambda: the pricing page says "The free tier includes one million requests and 400,000 GB-seconds per month" without an expiry statement in the text I could read.
- 12-month expiry (legacy new-customer offer): API Gateway's one million REST and one million HTTP calls are "for up to 12 months" ([API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/)). After that API Gateway adds roughly $0.15 per month (HTTP) at base traffic.
- Because the worst case above ignores all free tiers and stays under the cap for shapes A-C, expiry of any of these does not by itself threaten the cap; the 6-month account closure on the Free plan is the one expiry that matters.

## Vercel Hobby

Sources: [Hobby plan](https://vercel.com/docs/plans/hobby), [Fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines), [Cron jobs usage and pricing](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Terms of Service](https://vercel.com/legal/terms).

- Cost: free. Included per month: 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer, 1,000,000 CDN requests, 1,000,000 function invocations, 4 Active CPU hours, 360 GB-hours provisioned memory. The modelled load (150,000 requests, 30 GB) fits, and 10x (1.5M requests, 300 GB) would exceed requests and transfer.
- Overage behaviour: no bill. "Vercel can pause a Hobby team that exceeds its included usage limits," typically for 30 days, and a paused team does not resume on its own; restoring access needs a manual step. For a community site a pause is an availability risk, not a cost risk.
- Terms: "You shall only use the Services under a Hobby plan for your personal or non-commercial use." Vercel may shut down Hobby projects "without notice", may change or discontinue the plan at any time, and may terminate for exceeding limits or long inactivity. A hobby community site with no revenue appears to fit; ads, sponsorship or paid entry fees would need review against the Terms.
- Cron: Hobby cron jobs can only run once per day with per-hour precision (a job set for 01:00 may fire between 01:00 and 01:59). An hourly or sub-daily StartGG ingestion cannot run on Vercel Hobby cron; an AWS EventBridge Scheduler to Lambda (about $0) would be needed, or daily ingestion accepted.
- Other limits: 100 deployments per day, function maximum duration 300 s, runtime logs retained for 1 hour, Vercel WAF custom rules limited to 3, 200 projects. Cron jobs invoke functions, so function limits apply.
- AWS CDK note: Vercel serving would not use CDK; only the ingestion and data store would be in CDK. A Vercel front end calling an AWS Lambda function URL or reading public S3/CloudFront JSON is cost-neutral on the AWS side (data transfer out of AWS is covered by the free allowances at this volume).

## Recommendation for the cap

1. Cheapest and safest: shape C or B. Static site on S3 + CloudFront (always-free allowance), EventBridge Scheduler to a non-VPC Lambda, StartGG token in an SSM standard SecureString, output JSON files in S3 served via CloudFront. Expected cost: cents per month plus $0.50 only if Route 53 hosts the zone.
2. If query flexibility is needed, DynamoDB on-demand adds roughly $0.3 per month worst case with no free tier assumed; it is not a cap risk.
3. Use Lambda function URLs (no endpoint charge) instead of API Gateway REST. Set reserved concurrency on public function URLs to bound spend: the Lambda docs state throttled requests return 429 and max request rate is 10x reserved concurrency ([function URL configuration](https://docs.aws.amazon.com/lambda/latest/dg/urls-configuration.html)).
4. Never place Lambda in a VPC with NAT. Use no customer-managed KMS keys and no Secrets Manager.
5. Add an AWS Budgets alert well under $3. This is a recommendation, not something the cited pages state.

## Gaps and caveats

- The AWS pricing pages render their price tables as images or scripts, so several rates were taken from the pages' worked examples (DynamoDB request units and storage, CloudWatch ingestion, API Gateway HTTP at $1.00 per million). They are consistent across examples but not read from a rate table. Re-check in the AWS Pricing Calculator before committing.
- The S3 Standard storage rate and PUT/LIST rate were not retrievable from the S3 pricing page I fetched. Only the GET rate ($0.0004 per 1,000) was. Storage under 1 GB and under 1,000 PUTs per month cannot plausibly matter against the cap.
- The CloudWatch log storage rate was not retrievable; only the archive rate of $0.03/GB appeared.
- Public IPv4 address charges (relevant if any VPC resource or load balancer is added) were on the VPC pricing page but the rate was not captured. A serverless design with no VPC avoids them.
- Lambda "always free" status is not stated explicitly in the page text I read; the AWS Free Tier page says 30+ services are always free but did not enumerate them in the retrievable text.
- The traffic model is an assumption, not measured. 10x stress is illustrative.
- The AWS MCP session lost authentication partway through; remaining fetches used the AWS documentation reader and web fetch against the same first-party pages.
