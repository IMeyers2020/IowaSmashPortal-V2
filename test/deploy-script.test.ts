import { runDeploy, siteEnvFromOutputs, type DeployDeps } from "../scripts/deploy";

const OUTPUTS = {
  AdminApiUrl: "https://abc.lambda-url.us-east-1.on.aws/",
  CognitoDomain: "https://iowa-smash-portal.auth.us-east-1.amazoncognito.com",
  UserPoolClientId: "client123",
  SiteUrl: "https://d111.cloudfront.net",
};

function fakeDeps(initial: Record<string, string> | null) {
  const calls: string[] = [];
  let outputs = initial;
  const buildEnvs: Record<string, string>[] = [];
  const deps: DeployDeps = {
    getOutputs: async () => {
      calls.push("outputs");
      return outputs;
    },
    cdkDeploy: async () => {
      calls.push("deploy");
      outputs = OUTPUTS;
    },
    buildSite: async (env) => {
      calls.push("build");
      buildEnvs.push(env);
    },
  };
  return { deps, calls, buildEnvs };
}

describe("siteEnvFromOutputs", () => {
  it("maps stack outputs to NEXT_PUBLIC_* and strips the trailing slash from the admin URL", () => {
    expect(siteEnvFromOutputs(OUTPUTS)).toEqual({
      NEXT_PUBLIC_ADMIN_API_URL: "https://abc.lambda-url.us-east-1.on.aws",
      NEXT_PUBLIC_COGNITO_DOMAIN: "https://iowa-smash-portal.auth.us-east-1.amazoncognito.com",
      NEXT_PUBLIC_COGNITO_CLIENT_ID: "client123",
    });
  });

  it("names every missing output", () => {
    expect(() => siteEnvFromOutputs({ AdminApiUrl: "x" })).toThrow(/CognitoDomain.*UserPoolClientId/);
  });
});

describe("runDeploy", () => {
  it("existing stack: reads outputs, builds the site with them, deploys once", async () => {
    const { deps, calls, buildEnvs } = fakeDeps(OUTPUTS);
    await runDeploy(deps);
    expect(calls).toEqual(["outputs", "build", "deploy"]);
    expect(buildEnvs[0].NEXT_PUBLIC_COGNITO_CLIENT_ID).toBe("client123");
  });

  it("first deploy: deploys infra, then builds with the new outputs and deploys again", async () => {
    const { deps, calls, buildEnvs } = fakeDeps(null);
    await runDeploy(deps);
    expect(calls).toEqual(["outputs", "deploy", "outputs", "build", "deploy"]);
    expect(buildEnvs[0].NEXT_PUBLIC_ADMIN_API_URL).toBe("https://abc.lambda-url.us-east-1.on.aws");
  });

  it("does not build when an existing stack lacks outputs", async () => {
    const { deps, calls } = fakeDeps({ SiteUrl: "x" });
    await expect(runDeploy(deps)).rejects.toThrow(/missing stack outputs/i);
    expect(calls).toEqual(["outputs"]);
  });
});
