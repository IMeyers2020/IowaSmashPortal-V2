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
});
