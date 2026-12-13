import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import * as budgets from "aws-cdk-lib/aws-budgets";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import type { Construct } from "constructs";
import { existsSync } from "node:fs";
import { join } from "node:path";

export interface PortalStackProps extends StackProps {
  /** Receives the AWS Budgets alert. */
  budgetEmail: string;
  /** Monthly budget in USD; ADR 0001 sets the alert near $1.50. */
  budgetUsd?: number;
}

export class PortalStack extends Stack {
  constructor(scope: Construct, id: string, props: PortalStackProps) {
    super(scope, id, props);

    const bucketDefaults = {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    };
    const siteBucket = new s3.Bucket(this, "SiteBucket", bucketDefaults);
    const snapshotBucket = new s3.Bucket(this, "SnapshotBucket", bucketDefaults);

    const distribution = new cloudfront.Distribution(this, "Distribution", {
      defaultRootObject: "index.html",
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(siteBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        // The export pre-renders only /tournaments; deeper tournament URLs (id + slug) are resolved client-side.
        functionAssociations: [
          {
            eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
            function: new cloudfront.Function(this, "SpaRewrite", {
              code: cloudfront.FunctionCode.fromInline(
                "function handler(event){var r=event.request;if(r.uri==='/tournaments'||r.uri.indexOf('/tournaments/')===0){r.uri='/tournaments.html';}return r;}",
              ),
              runtime: cloudfront.FunctionRuntime.JS_2_0,
            }),
          },
        ],
      },
      additionalBehaviors: {
        "/snapshots/*": {
          origin: origins.S3BucketOrigin.withOriginAccessControl(snapshotBucket),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          // Snapshots refresh on the ingestion schedule; keep edge copies short-lived.
          cachePolicy: new cloudfront.CachePolicy(this, "SnapshotCache", {
            defaultTtl: Duration.minutes(5),
            maxTtl: Duration.minutes(5),
            minTtl: Duration.seconds(0),
          }),
        },
      },
      // Private S3 origins answer 403 for missing keys; show the exported not-found page.
      errorResponses: [403, 404].map((httpStatus) => ({
        httpStatus,
        responseHttpStatus: 404,
        responsePagePath: "/404.html",
        ttl: Duration.seconds(10),
      })),
    });

    // Seed manifest so the shell renders before ingestion exists. Ingestion overwrites it.
    new s3deploy.BucketDeployment(this, "SeedManifest", {
      destinationBucket: snapshotBucket,
      destinationKeyPrefix: "snapshots",
      sources: [
        s3deploy.Source.jsonData("manifest.json", {
          schemaVersion: 1,
          dataUpdatedAt: new Date().toISOString(),
        }),
      ],
      prune: false,
    });

    const siteOut = join(__dirname, "..", "out");
    if (existsSync(siteOut)) {
      new s3deploy.BucketDeployment(this, "DeploySite", {
        destinationBucket: siteBucket,
        sources: [s3deploy.Source.asset(siteOut)],
        distribution,
        distributionPaths: ["/*"],
      });
    }

    new budgets.CfnBudget(this, "MonthlyBudget", {
      budget: {
        budgetType: "COST",
        timeUnit: "MONTHLY",
        budgetLimit: { amount: props.budgetUsd ?? 1.5, unit: "USD" },
      },
      notificationsWithSubscribers: [
        {
          notification: {
            notificationType: "ACTUAL",
            comparisonOperator: "GREATER_THAN",
            threshold: 100,
            thresholdType: "PERCENTAGE",
          },
          subscribers: [{ subscriptionType: "EMAIL", address: props.budgetEmail }],
        },
      ],
    });

    new CfnOutput(this, "SiteUrl", { value: `https://${distribution.distributionDomainName}` });
  }
}
