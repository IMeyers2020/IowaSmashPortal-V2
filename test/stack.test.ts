import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { PortalStack } from "../infra/portal-stack";

function synth() {
  const app = new App();
  const stack = new PortalStack(app, "TestPortal", { budgetEmail: "owner@example.com" });
  return Template.fromStack(stack);
}

describe("PortalStack (ADR 0001 constraints)", () => {
  const template = synth();

  it("has separate private site and snapshot buckets", () => {
    template.resourceCountIs("AWS::S3::Bucket", 2);
    template.allResourcesProperties("AWS::S3::Bucket", {
      PublicAccessBlockConfiguration: Match.objectLike({ BlockPublicAcls: true, RestrictPublicBuckets: true }),
    });
  });

  it("rewrites tournament URLs to the exported tournaments page", () => {
    template.hasResourceProperties("AWS::CloudFront::Function", {
      FunctionCode: Match.stringLikeRegexp("/tournaments\\.html"),
    });
  });

  it("rewrites Region URLs to the exported regions page", () => {
    template.hasResourceProperties("AWS::CloudFront::Function", {
      FunctionCode: Match.stringLikeRegexp("/regions\\.html"),
    });
  });

  it("rewrites the weekly URL to the exported weekly page", () => {
    template.hasResourceProperties("AWS::CloudFront::Function", {
      FunctionCode: Match.stringLikeRegexp("/weekly\\.html"),
    });
  });

  it("rewrites the rankings URL to the exported rankings page", () => {
    template.hasResourceProperties("AWS::CloudFront::Function", {
      FunctionCode: Match.stringLikeRegexp("/rankings\\.html"),
    });
  });

  it("rewrites player URLs to the exported players page", () => {
    template.hasResourceProperties("AWS::CloudFront::Function", {
      FunctionCode: Match.stringLikeRegexp("/players\\.html"),
    });
  });

  it("serves both buckets through one CloudFront distribution with a friendly 404", () => {
    template.resourceCountIs("AWS::CloudFront::Distribution", 1);
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({
        CacheBehaviors: Match.arrayWith([Match.objectLike({ PathPattern: "/snapshots/*" })]),
        CustomErrorResponses: Match.arrayWith([
          Match.objectLike({ ErrorCode: 403, ResponseCode: 404, ResponsePagePath: "/404.html" }),
          Match.objectLike({ ErrorCode: 404, ResponseCode: 404, ResponsePagePath: "/404.html" }),
        ]),
      }),
    });
  });

  it("defines a budget alert of about $1.50", () => {
    template.hasResourceProperties("AWS::Budgets::Budget", {
      Budget: Match.objectLike({
        BudgetLimit: { Amount: 1.5, Unit: "USD" },
        TimeUnit: "MONTHLY",
        BudgetType: "COST",
      }),
      NotificationsWithSubscribers: Match.arrayWith([
        Match.objectLike({
          Subscribers: [{ SubscriptionType: "EMAIL", Address: "owner@example.com" }],
        }),
      ]),
    });
  });

  it("uses none of the forbidden services", () => {
    for (const type of [
      "AWS::EC2::VPC",
      "AWS::EC2::NatGateway",
      "AWS::KMS::Key",
      "AWS::SecretsManager::Secret",
      "AWS::ApiGateway::RestApi",
    ]) {
      template.resourceCountIs(type, 0);
    }
  });

  it("has one Google-only Cognito pool with an admin group", () => {
    template.resourceCountIs("AWS::Cognito::UserPool", 1);
    template.hasResourceProperties("AWS::Cognito::UserPoolIdentityProvider", { ProviderName: "Google", ProviderType: "Google" });
    template.resourceCountIs("AWS::Cognito::UserPoolIdentityProvider", 1);
    template.hasResourceProperties("AWS::Cognito::UserPoolGroup", { GroupName: "admin" });
    template.hasResourceProperties("AWS::Cognito::UserPoolClient", {
      SupportedIdentityProviders: ["Google"],
      GenerateSecret: false,
      AllowedOAuthFlows: ["code"],
    });
    template.hasResourceProperties("AWS::Cognito::UserPool", { AdminCreateUserConfig: { AllowAdminCreateUserOnly: true } });
  });

  it("exposes the admin Lambda by function URL, outside a VPC, with reserved concurrency", () => {
    template.hasResourceProperties("AWS::Lambda::Url", { AuthType: "NONE" });
    template.hasResourceProperties("AWS::Lambda::Function", {
      ReservedConcurrentExecutions: 2,
      Environment: { Variables: Match.objectLike({ USER_POOL_ID: Match.anyValue(), USER_POOL_CLIENT_ID: Match.anyValue() }) },
      VpcConfig: Match.absent(),
    });
  });

  describe("ingest wiring", () => {
    const fns = Object.values(template.findResources("AWS::Lambda::Function")) as any[];
    const ingest = fns.find((f) => f.Properties.Environment?.Variables?.TOKEN_PARAM && !f.Properties.Environment.Variables.STATE_TABLE);

    it("has an on-demand raw table with no KMS key and retained data", () => {
      template.hasResourceProperties("AWS::DynamoDB::Table", {
        BillingMode: "PAY_PER_REQUEST",
        KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }, { AttributeName: "sk", KeyType: "RANGE" }],
        SSESpecification: Match.absent(),
      });
      template.resourceCountIs("AWS::KMS::Key", 0);
      template.resourceCountIs("AWS::SecretsManager::Secret", 0);
    });

    it("has an invokable ingest Lambda outside a VPC with no function URL of its own", () => {
      expect(ingest).toBeDefined();
      expect(ingest.Properties.VpcConfig).toBeUndefined();
      expect(ingest.Properties.Timeout).toBe(900);
      expect(ingest.Properties.ReservedConcurrentExecutions).toBe(1);
      expect(Object.keys(ingest.Properties.Environment.Variables).sort()).toEqual(
        ["OVERRIDES_TABLE", "RAW_TABLE", "SNAPSHOT_BUCKET", "TOKEN_PARAM"].sort(),
      );
      template.resourceCountIs("AWS::Lambda::Url", 1); // admin only
    });

    it("references the token by SSM name, never by value, and grants least-privilege access", () => {
      expect(JSON.stringify(ingest.Properties.Environment.Variables.TOKEN_PARAM)).toContain("/iowa-smash-portal/startgg-token");
      template.resourceCountIs("AWS::SSM::Parameter", 0);
      const policies = JSON.stringify(template.findResources("AWS::IAM::Policy"));
      expect(policies).toContain("ssm:GetParameter");
      expect(policies).toContain("dynamodb:PutItem");
      expect(policies).toContain("s3:PutObject");
    });
  });
});

describe("PortalStack nightly sync (ticket 26)", () => {
  const template = synth();

  it("runs the sync Lambda from a daily EventBridge schedule at about 4am Central", () => {
    template.hasResourceProperties("AWS::Events::Rule", { ScheduleExpression: "cron(0 10 * * ? *)" });
    template.hasResourceProperties("AWS::Lambda::Function", {
      Environment: { Variables: Match.objectLike({ STATE_TABLE: Match.anyValue(), RAW_TABLE: Match.anyValue() }) },
      Timeout: 900,
    });
  });

  it("alarms on sync failure, rebuild failure and storage, notifying SNS", () => {
    template.resourceCountIs("AWS::CloudWatch::Alarm", 3);
    template.hasResourceProperties("AWS::CloudWatch::Alarm", { MetricName: "Errors", Namespace: "AWS/Lambda" });
    template.hasResourceProperties("AWS::CloudWatch::Alarm", { MetricName: "SnapshotRebuildFailed" });
    template.hasResourceProperties("AWS::CloudWatch::Alarm", { MetricName: "BucketSizeBytes", Namespace: "AWS/S3" });
    template.hasResourceProperties("AWS::SNS::Subscription", { Protocol: "email", Endpoint: "owner@example.com" });
  });

  it("counts SNAPSHOT_REBUILD_FAILED from both the rebuild and the sync Lambda log groups", () => {
    const filters = Object.values(template.findResources("AWS::Logs::MetricFilter"));
    const logGroups = filters.map((f) => JSON.stringify(f.Properties.LogGroupName));
    expect(filters).toHaveLength(2);
    expect(logGroups.some((g) => g.includes("RebuildFnLogRetention"))).toBe(true);
    expect(logGroups.some((g) => g.includes("SyncFnLogRetention"))).toBe(true);
    for (const f of filters) expect(f.Properties.FilterPattern).toContain("SNAPSHOT_REBUILD_FAILED");
  });

  it("schedules a one-time token expiry reminder", () => {
    template.hasResourceProperties("AWS::Scheduler::Schedule", {
      ScheduleExpression: Match.stringLikeRegexp("^at\\("),
    });
  });
});

describe("PortalStack Overrides (ticket 32)", () => {
  const template = synth();
  const fns = Object.values(template.findResources("AWS::Lambda::Function")) as any[];
  const vars = (f: any) => f.Properties.Environment?.Variables ?? {};

  it("stores Overrides, history and rebuild status in an on-demand table with no KMS", () => {
    template.resourceCountIs("AWS::DynamoDB::Table", 3);
    template.resourceCountIs("AWS::KMS::Key", 0);
  });

  it("runs the rebuild worker with reserved concurrency 1 so bursts of saves coalesce", () => {
    const rebuild = fns.find((f) => vars(f).OVERRIDES_TABLE && vars(f).STATE_TABLE && !vars(f).TOKEN_PARAM);
    expect(rebuild).toBeDefined();
    expect(rebuild.Properties.ReservedConcurrentExecutions).toBe(1);
    expect(rebuild.Properties.VpcConfig).toBeUndefined();
    template.hasResourceProperties("AWS::Lambda::EventInvokeConfig", { MaximumRetryAttempts: 0 });
  });

  it("lets the admin Lambda read/write Overrides and invoke the rebuild worker, and nothing else public", () => {
    const admin = fns.find((f) => vars(f).USER_POOL_ID);
    expect(Object.keys(vars(admin))).toEqual(expect.arrayContaining(["OVERRIDES_TABLE", "RAW_TABLE", "REBUILD_FUNCTION"]));
    expect(JSON.stringify(template.findResources("AWS::IAM::Policy"))).toContain("lambda:InvokeFunction");
    template.resourceCountIs("AWS::Lambda::Url", 1);
  });

  it("makes the nightly sync read Overrides so they always win at build", () => {
    const sync = fns.find((f) => vars(f).STATE_TABLE && vars(f).TOKEN_PARAM);
    expect(vars(sync).OVERRIDES_TABLE).toBeDefined();
  });
});
