import { App } from "aws-cdk-lib";
import { PortalStack } from "../infra/portal-stack";

const app = new App();
new PortalStack(app, "IowaSmashPortal", {
  // Set via `cdk deploy -c budgetEmail=you@example.com`.
  budgetEmail: app.node.tryGetContext("budgetEmail") ?? "budget-alerts@example.invalid",
});
