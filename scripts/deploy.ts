/**
 * CI deploy orchestration. The static site needs three stack outputs at build time
 * (NEXT_PUBLIC_*), and the stack only deploys the site if `out/` exists at synth time.
 * So: existing stack -> read outputs, build, deploy once. First deploy -> deploy infra
 * without `out/`, read outputs, build, deploy again.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

export const STACK_NAME = "IowaSmashPortal";

export type StackOutputs = Record<string, string>;

export interface DeployDeps {
  /** Stack outputs, or null when the stack does not exist yet. */
  getOutputs(): Promise<StackOutputs | null>;
  cdkDeploy(): Promise<void>;
  buildSite(env: Record<string, string>): Promise<void>;
}

const OUTPUT_TO_ENV: Array<[output: string, env: string]> = [
  ["AdminApiUrl", "NEXT_PUBLIC_ADMIN_API_URL"],
  ["CognitoDomain", "NEXT_PUBLIC_COGNITO_DOMAIN"],
  ["UserPoolClientId", "NEXT_PUBLIC_COGNITO_CLIENT_ID"],
];

export function siteEnvFromOutputs(outputs: StackOutputs): Record<string, string> {
  const missing = OUTPUT_TO_ENV.filter(([o]) => !outputs[o]).map(([o]) => o);
  if (missing.length) throw new Error(`Missing stack outputs: ${missing.join(", ")}`);
  const env: Record<string, string> = {};
  for (const [o, e] of OUTPUT_TO_ENV) env[e] = outputs[o];
  env.NEXT_PUBLIC_ADMIN_API_URL = env.NEXT_PUBLIC_ADMIN_API_URL.replace(/\/+$/, "");
  return env;
}

export async function runDeploy(deps: DeployDeps): Promise<void> {
  let outputs = await deps.getOutputs();
  if (!outputs) {
    console.log("Stack not found: first deploy, deploying infrastructure before the site build.");
    await deps.cdkDeploy();
    outputs = await deps.getOutputs();
    if (!outputs) throw new Error("Stack outputs unavailable after first deploy");
  }
  const env = siteEnvFromOutputs(outputs);
  await deps.buildSite(env);
  await deps.cdkDeploy();
}

// ---- CLI (not unit tested; thin wrappers over aws / npm / cdk) ----

const exec = promisify(execFile);
const isWin = process.platform === "win32";

async function run(cmd: string, args: string[], env: Record<string, string> = {}) {
  const child = exec(cmd, args, { env: { ...process.env, ...env }, shell: isWin, maxBuffer: 64 * 1024 * 1024 });
  const { stdout, stderr } = await child;
  process.stdout.write(stdout);
  process.stderr.write(stderr);
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

async function main() {
  const budgetEmail = requireEnv("BUDGET_EMAIL");
  const googleId = requireEnv("GOOGLE_CLIENT_ID");
  const googleSecret = requireEnv("GOOGLE_CLIENT_SECRET");

  await runDeploy({
    async getOutputs() {
      try {
        const { stdout } = await exec(
          "aws",
          ["cloudformation", "describe-stacks", "--stack-name", STACK_NAME, "--query", "Stacks[0].Outputs", "--output", "json"],
          { shell: isWin },
        );
        const list = (JSON.parse(stdout) ?? []) as Array<{ OutputKey: string; OutputValue: string }>;
        return Object.fromEntries(list.map((o) => [o.OutputKey, o.OutputValue]));
      } catch (e) {
        if (/does not exist/.test(String((e as { stderr?: string }).stderr ?? e))) return null;
        throw e;
      }
    },
    async cdkDeploy() {
      // Secrets are passed every time; UsePreviousValue is unreliable with noEcho params on first deploy.
      await run("npx", [
        "cdk", "deploy", STACK_NAME,
        "-c", `budgetEmail=${budgetEmail}`,
        "--require-approval", "never",
        "--outputs-file", "cdk-outputs.json",
        "--parameters", `${STACK_NAME}:GoogleClientId=${googleId}`,
        "--parameters", `${STACK_NAME}:GoogleClientSecret=${googleSecret}`,
      ]);
    },
    async buildSite(env) {
      await run("npm", ["run", "build"], env);
    },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
