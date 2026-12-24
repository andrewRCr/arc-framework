/** start one planned job of the lifted-limit run, or list its cases, from the plan file the commit carries */

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter, dirname, join, resolve } from "node:path";
import { z } from "zod";
import { isMainModule } from "../lib/main-module.mjs";

const usage = "Usage: node --import tsx src/scripts/lifted-run-job.ts [--list] <plan file> <platform> <job>\n"
  + "Run from packages/arc-framework. Without --list it runs the job's cases through test:full's tier script;\n"
  + "with --list it prints the cases the same arguments select, through vitest list, and runs none.";
const packageRoot = resolve(import.meta.dirname, "../..");
/** the tier script test:full starts, relative to the package root the job runs from */
const TIER_SCRIPT = "src/scripts/run-local-test-tier.ts";
/** the flags every planned job adds to its plan's arguments, as the whole-suite shards ran them */
const RUN_FLAGS = ["--includeTaskLocation", "--reporter=default", "--reporter=json",
  "--outputFile=full-portability-report.json"] as const;

// only the fields the launcher reads; the planner's other fields pass unread
const planSchema = z.object({
  platforms: z.array(z.object({
    platform: z.string(),
    jobs: z.array(z.object({
      job: z.number().int(),
      files: z.array(z.object({ file: z.string() })),
      testFullArguments: z.array(z.string()),
    })),
  })),
});
const vitestPackage = z.object({ bin: z.object({ vitest: z.string() }) });

/** what a planned job starts: a program, its argument list, the directory it starts in and its environment */
export interface JobCommand {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
}

/** whether the launcher runs a job's cases or only lists them */
export type JobMode = "run" | "list";

function readPlan(planPath: string): z.infer<typeof planSchema> {
  let text: string;
  try {
    text = readFileSync(planPath, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new Error(`No plan file at ${planPath}. Pass the lifted-limit plan the commit carries, lifted-run-plan.json.`,
        { cause: error });
    }
    throw new Error(`Cannot read the plan file at ${planPath}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error });
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`The plan file at ${planPath} is not JSON. Write it again with lifted-run-plan.ts.`);
  }
  const plan = planSchema.safeParse(value);
  if (!plan.success) {
    throw new Error(`The plan file at ${planPath} is not a lifted-limit plan: ${plan.error.issues[0]?.message ?? "invalid"}.`
      + " Write it again with lifted-run-plan.ts.");
  }
  return plan.data;
}

/**
 * read one job's test:full arguments from a plan file as the planner wrote them
 * @param planPath - the plan file, as lifted-run-plan.ts writes it
 * @param platform - the platform as the plan names it, such as Windows
 * @param job - the job's number on that platform
 * @returns the job's arguments, unchanged
 */
export function plannedArguments(planPath: string, platform: string, job: string): readonly string[] {
  const plan = readPlan(planPath);
  const platformPlan = plan.platforms.find(entry => entry.platform === platform);
  if (platformPlan === undefined) {
    throw new Error(`The plan names no platform ${platform}. It names: ${plan.platforms.map(entry => entry.platform).join(", ")}.`);
  }
  const planned = /^[1-9]\d*$/u.test(job) ? platformPlan.jobs.find(entry => entry.job === Number(job)) : undefined;
  if (planned === undefined) {
    const jobs = platformPlan.jobs.map(entry => String(entry.job)).join(", ");
    throw new Error(`The plan has no ${platform} job ${job}. Its ${platform} jobs: ${jobs === "" ? "none" : jobs}.`);
  }
  // without its files, test:full would run every file of the suite the name pattern matches
  if (planned.files.length === 0) throw new Error(`${platform} job ${job} names no files. Plan the run again.`);
  const missing = planned.files.filter(({ file }) => !planned.testFullArguments.includes(file));
  if (missing.length > 0) {
    throw new Error(`${platform} job ${job}'s arguments leave out its files ${missing.map(({ file }) => file).join(", ")}.`
      + " Plan the run again.");
  }
  return planned.testFullArguments;
}

function vitestCli(): string {
  const require = createRequire(import.meta.url);
  const manifest = require.resolve("vitest/package.json");
  return resolve(dirname(manifest), vitestPackage.parse(JSON.parse(readFileSync(manifest, "utf8"))).bin.vitest);
}

/**
 * the environment npm run gives a package script: every node_modules/.bin from the package root up to the file system
 * root ahead of PATH, so a case or a hook that finds `arc` on PATH finds it as the nightly's shards do
 * @param env - the launcher's own environment
 * @param root - the package root the job starts in
 * @returns a copy of env whose PATH, under the name it already has, starts with those directories
 */
export function scriptEnvironment(env: NodeJS.ProcessEnv, root: string): NodeJS.ProcessEnv {
  const bins: string[] = [];
  for (let directory = root; ; directory = dirname(directory)) {
    bins.push(join(directory, "node_modules", ".bin"));
    if (dirname(directory) === directory) break;
  }
  // Windows names it Path, and a second key of another case would leave which one the child reads to Node
  const key = Object.keys(env).find(name => name.toUpperCase() === "PATH") ?? "PATH";
  const current = env[key];
  return { ...env, [key]: [...bins, ...current === undefined || current === "" ? [] : [current]].join(delimiter) };
}

/**
 * build the command for a job's arguments: test:full's tier script with the run flags, or vitest list
 * @param testFullArguments - the job's arguments from the plan
 * @param mode - run the cases, or list the ones the arguments select
 * @returns the program, its argument list, the package root to start it in and npm run's environment for it
 */
export function jobCommand(testFullArguments: readonly string[], mode: JobMode): JobCommand {
  const args = mode === "list"
    ? [vitestCli(), "list", ...testFullArguments]
    : ["--import", "tsx", TIER_SCRIPT, "full", ...testFullArguments, ...RUN_FLAGS];
  return { command: process.execPath, args, cwd: packageRoot, env: scriptEnvironment(process.env, packageRoot) };
}

/**
 * the launcher's exit code for a child that ended
 * @param code - the child's exit code, or null when a signal ended it
 * @returns the child's code, or 1 when a signal ended it
 */
export function childExitCode(code: number | null): number {
  return code ?? 1;
}

function startChild({ command, args, cwd, env }: JobCommand): Promise<number> {
  return new Promise(settle => {
    // an argument list with no shell, so quotes and non-ASCII characters in a name reach Vitest unchanged
    const child = spawn(command, args, { cwd, env, stdio: "inherit", shell: false });
    child.once("error", error => {
      process.stderr.write(`Cannot start ${command}: ${error.message}\n`);
      settle(1);
    });
    child.once("exit", code => { settle(childExitCode(code)); });
  });
}

/**
 * run the launcher's command line, starting nothing when it refuses
 * @param args - `[--list] <plan file> <platform> <job>`
 * @param start - starts a command and resolves with the exit code to return
 * @returns the child's exit code, or 1 when the launcher refuses
 */
export async function launch(args: readonly string[],
  start: (command: JobCommand) => Promise<number> = startChild): Promise<number> {
  const mode: JobMode = args[0] === "--list" ? "list" : "run";
  const [planPath, platform, job, ...extra] = mode === "list" ? args.slice(1) : args;
  if (planPath === undefined || platform === undefined || job === undefined || extra.length > 0) {
    process.stderr.write(`${usage}\n`);
    return 1;
  }
  let testFullArguments: readonly string[];
  try {
    testFullArguments = plannedArguments(planPath, platform, job);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  return start(jobCommand(testFullArguments, mode));
}

if (await isMainModule(import.meta, process.argv[1])) process.exitCode = await launch(process.argv.slice(2));
