import { CfnOutput, CfnParameter, Duration, RemovalPolicy, SecretValue, Stack, type StackProps } from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as nodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as ssm from "aws-cdk-lib/aws-ssm";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cwActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as scheduler from "aws-cdk-lib/aws-scheduler";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subs from "aws-cdk-lib/aws-sns-subscriptions";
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
  /** Hosted UI domain prefix; must be unique per region. */
  cognitoDomainPrefix?: string;
  /** Hard throttle on the admin write endpoint (ADR 0001). */
  adminReservedConcurrency?: number;
  /** When to remind the owner to rotate the StartGG token (it expires after 1 year). UTC, no zone suffix. */
  tokenReminderAt?: string;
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
                "function handler(event){var r=event.request;if(r.uri==='/tournaments'||r.uri.indexOf('/tournaments/')===0){r.uri='/tournaments.html';}else if(r.uri==='/regions'||r.uri.indexOf('/regions/')===0){r.uri='/regions.html';}else if(r.uri==='/rankings'){r.uri='/rankings.html';}else if(r.uri==='/weekly'){r.uri='/weekly.html';}else if(r.uri==='/players'||r.uri.indexOf('/players/')===0){r.uri='/players.html';}return r;}",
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

    // Google OAuth credentials are supplied at deploy time (never committed).
    const googleClientId = new CfnParameter(this, "GoogleClientId", { type: "String", noEcho: true });
    const googleClientSecret = new CfnParameter(this, "GoogleClientSecret", { type: "String", noEcho: true });

    // Single pool, Google federation only: no self sign-up, no email/password, no Discord.
    const userPool = new cognito.UserPool(this, "UserPool", {
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const google = new cognito.UserPoolIdentityProviderGoogle(this, "Google", {
      userPool,
      clientId: googleClientId.valueAsString,
      clientSecretValue: SecretValue.cfnParameter(googleClientSecret),
      scopes: ["openid", "email", "profile"],
      attributeMapping: { email: cognito.ProviderAttribute.GOOGLE_EMAIL },
    });
    // Manually assigned: add the Admin's Google user to this group in the console.
    new cognito.CfnUserPoolGroup(this, "AdminGroup", { userPoolId: userPool.userPoolId, groupName: "admin" });

    const siteUrl = `https://${distribution.distributionDomainName}`;
    const userPoolClient = userPool.addClient("WebClient", {
      generateSecret: false,
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.GOOGLE],
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: [`${siteUrl}/auth/callback.html`, "http://localhost:3000/auth/callback.html"],
        logoutUrls: [`${siteUrl}/`, "http://localhost:3000/"],
      },
    });
    userPoolClient.node.addDependency(google);
    const domain = userPool.addDomain("HostedUi", {
      cognitoDomain: { domainPrefix: props.cognitoDomainPrefix ?? "iowa-smash-portal" },
    });

    // Raw StartGG data: immutable versions, on-demand, default AWS-owned encryption (no customer KMS).
    const rawTable = new dynamodb.Table(this, "RawTable", {
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // Admin Overrides + their append-only history + rebuild status. On-demand, AWS-owned encryption.
    const overridesTable = new dynamodb.Table(this, "OverridesTable", {
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // The SecureString is created by hand (CDK cannot create one) and referenced by name only.
    const tokenParamName = "/iowa-smash-portal/startgg-token";
    const tokenParam = ssm.StringParameter.fromSecureStringParameterAttributes(this, "StartggToken", {
      parameterName: tokenParamName,
    });
    // Invoked on demand (`aws lambda invoke`); no URL. Reserved concurrency 1 prevents overlapping runs.
    const ingestFn = new nodejs.NodejsFunction(this, "IngestFn", {
      entry: join(__dirname, "..", "src", "ingest", "handler.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: Duration.minutes(15),
      memorySize: 512,
      reservedConcurrentExecutions: 1,
      environment: {
        TOKEN_PARAM: tokenParamName,
        RAW_TABLE: rawTable.tableName,
        SNAPSHOT_BUCKET: snapshotBucket.bucketName,
        OVERRIDES_TABLE: overridesTable.tableName,
      },
    });
    overridesTable.grantReadData(ingestFn);
    rawTable.grantReadWriteData(ingestFn);
    snapshotBucket.grantPut(ingestFn);
    tokenParam.grantRead(ingestFn);

    // Nightly sync: checkpointed backfill, then incremental. State lives apart from the raw store.
    const stateTable = new dynamodb.Table(this, "SyncStateTable", {
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const syncFn = new nodejs.NodejsFunction(this, "SyncFn", {
      entry: join(__dirname, "..", "src", "ingest", "sync-handler.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: Duration.minutes(15),
      memorySize: 512,
      reservedConcurrentExecutions: 1,
      logRetention: logs.RetentionDays.ONE_MONTH,
      environment: {
        TOKEN_PARAM: tokenParamName,
        RAW_TABLE: rawTable.tableName,
        STATE_TABLE: stateTable.tableName,
        SNAPSHOT_BUCKET: snapshotBucket.bucketName,
        OVERRIDES_TABLE: overridesTable.tableName,
      },
    });
    overridesTable.grantReadData(syncFn);
    rawTable.grantReadWriteData(syncFn);
    stateTable.grantReadWriteData(syncFn);
    snapshotBucket.grantPut(syncFn);
    tokenParam.grantRead(syncFn);
    // 10:00 UTC is 4am CST / 5am CDT.
    new events.Rule(this, "NightlySync", {
      schedule: events.Schedule.cron({ minute: "0", hour: "10" }),
      targets: [new targets.LambdaFunction(syncFn, { retryAttempts: 0 })],
    });

    // Async rebuild after an Override save. Reserved concurrency 1 serialises (and so coalesces) bursts.
    const rebuildFn = new nodejs.NodejsFunction(this, "RebuildFn", {
      entry: join(__dirname, "..", "src", "overrides", "rebuild-handler.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: Duration.minutes(5),
      memorySize: 512,
      reservedConcurrentExecutions: 1,
      retryAttempts: 0,
      logRetention: logs.RetentionDays.ONE_MONTH,
      environment: {
        RAW_TABLE: rawTable.tableName,
        STATE_TABLE: stateTable.tableName,
        OVERRIDES_TABLE: overridesTable.tableName,
        SNAPSHOT_BUCKET: snapshotBucket.bucketName,
      },
    });
    rawTable.grantReadData(rebuildFn);
    stateTable.grantReadWriteData(rebuildFn);
    overridesTable.grantReadWriteData(rebuildFn);
    snapshotBucket.grantPut(rebuildFn);

    // Outside any VPC; reserved concurrency is the hard throttle on the write endpoint.
    const adminFn = new nodejs.NodejsFunction(this, "AdminFn", {
      entry: join(__dirname, "..", "lambda", "admin", "handler.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: Duration.seconds(30),
      memorySize: 512,
      reservedConcurrentExecutions: props.adminReservedConcurrency ?? 2,
      environment: {
        USER_POOL_ID: userPool.userPoolId,
        USER_POOL_CLIENT_ID: userPoolClient.userPoolClientId,
        OVERRIDES_TABLE: overridesTable.tableName,
        RAW_TABLE: rawTable.tableName,
        REBUILD_FUNCTION: rebuildFn.functionName,
        SYNC_FUNCTION: syncFn.functionName,
      },
    });
    // The Lambda verifies the Cognito JWT itself, so the URL is not IAM-protected.
    const adminUrl = adminFn.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: {
        allowedOrigins: [siteUrl, "http://localhost:3000"],
        allowedHeaders: ["authorization", "content-type"],
        allowedMethods: [lambda.HttpMethod.ALL],
      },
    });

    overridesTable.grantReadWriteData(adminFn);
    rawTable.grantReadData(adminFn);
    rebuildFn.grantInvoke(adminFn);
    syncFn.grantInvoke(adminFn); // 'sync now' runs the same checkpointed SyncFn as the nightly schedule

    const alertTopic = new sns.Topic(this, "AlertTopic");
    alertTopic.addSubscription(new subs.EmailSubscription(props.budgetEmail));
    const alarmAction = new cwActions.SnsAction(alertTopic);
    const syncFailed = new cloudwatch.Alarm(this, "SyncFailedAlarm", {
      metric: syncFn.metricErrors({ period: Duration.days(1), statistic: "Sum" }),
      threshold: 1,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    syncFailed.addAlarmAction(alarmAction);
    // SNAPSHOT_REBUILD_FAILED is logged by RebuildFn (Override saves) and SyncFn (nightly); both feed one metric.
    const rebuildFilters = [
      { id: "RebuildFailedFilter", logGroup: rebuildFn.logGroup },
      { id: "SyncRebuildFailedFilter", logGroup: syncFn.logGroup },
    ].map(
      ({ id, logGroup }) =>
        new logs.MetricFilter(this, id, {
          logGroup,
          filterPattern: logs.FilterPattern.literal('"SNAPSHOT_REBUILD_FAILED"'),
          metricNamespace: "IowaSmashPortal",
          metricName: "SnapshotRebuildFailed",
          metricValue: "1",
        }),
    );
    const rebuildFilter = rebuildFilters[0];
    new cloudwatch.Alarm(this, "RebuildFailedAlarm", {
      metric: rebuildFilter.metric({ period: Duration.days(1), statistic: "Sum" }),
      threshold: 1,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }).addAlarmAction(alarmAction);
    // Storage guard: the daily S3 size metric for the Snapshot bucket (~1 GiB is far above expected use).
    new cloudwatch.Alarm(this, "StorageAlarm", {
      metric: new cloudwatch.Metric({
        namespace: "AWS/S3",
        metricName: "BucketSizeBytes",
        dimensionsMap: { BucketName: snapshotBucket.bucketName, StorageType: "StandardStorage" },
        period: Duration.days(1),
        statistic: "Maximum",
      }),
      threshold: 1024 ** 3,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }).addAlarmAction(alarmAction);

    // One-time reminder before the StartGG token's 1-year expiry.
    const reminderRole = new iam.Role(this, "TokenReminderRole", { assumedBy: new iam.ServicePrincipal("scheduler.amazonaws.com") });
    alertTopic.grantPublish(reminderRole);
    new scheduler.CfnSchedule(this, "TokenExpiryReminder", {
      flexibleTimeWindow: { mode: "OFF" },
      scheduleExpression: `at(${props.tokenReminderAt ?? "2027-11-15T15:00:00"})`,
      target: {
        arn: alertTopic.topicArn,
        roleArn: reminderRole.roleArn,
        input: `StartGG token expires soon: rotate the token in SSM parameter ${tokenParamName} before it expires.`,
      },
    });

    new CfnOutput(this, "IngestFunctionName", { value: ingestFn.functionName });

    new CfnOutput(this, "UserPoolClientId", { value: userPoolClient.userPoolClientId });
    new CfnOutput(this, "CognitoDomain", { value: domain.baseUrl() });
    new CfnOutput(this, "AdminApiUrl", { value: adminUrl.url });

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
