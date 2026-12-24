/** plan the lifted-limit run: select every case and suite hook to lift and pack them into jobs that fit the planned share */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TIME_LIMIT_LIFT } from "../../__tests__/helpers/time-limit.js";
import { isMainModule } from "../lib/main-module.mjs";
import { KNOWN_FAILURES_FILE, readKnownFailures } from "../lib/portability-known-failures.js";
import { TIME_LIMIT_LIFT_MULTIPLIER, type TimeLimitLift } from "../lib/test-cost/time-limit.js";
import type { DerivationPlatform } from "../lib/time-limit-derivation/artifacts.js";
import { planFile, readCollection, readTable, type BudgetedCase, type Collection } from "./lifted-run-plan/files.js";
import { packPlatform, type PlannedJob } from "./lifted-run-plan/packing.js";
import { readSelection, type PlanRuns, type SelectedCase, type SelectedHookStop, type Selection } from "./lifted-run-plan/selection.js";
import { readSetups, type ObservedSetup } from "./lifted-run-plan/setup.js";

const usage = "Usage: node --import tsx src/scripts/lifted-run-plan.ts --stop-run <run-id>... [--pass-run <run-id>]...\n"
  + "  --setup-run <run-id> --out <plan.json> [--limits <collection.json>]\n"
  + "Pass the runs that carry the shard record with --stop-run, every further run whose passes count with --pass-run,\n"
  + "the run whose shard jobs' setup to budget with --setup-run, and a lift-off collection of the planned files with --limits.";
const minute = 60_000;
/** each job's limit, as full-portability.yml sets it */
const JOB_MS = 150 * minute;
/** the part of each job the plan fills: setup, selected cases and counted suite hooks */
const PLANNED_SHARE_MS = 120 * minute;
/** what each platform's setup budget adds to its longest observed setup */
const SETUP_MARGIN_MS = 5 * minute;
const packageRoot = fileURLToPath(new URL("../../", import.meta.url));
const tablePath = resolve(packageRoot, "__tests__/helpers/time-limits.json");
const platformOrder: readonly DerivationPlatform[] = ["Windows", "macOS", "Linux"];
const notes = [
  `Each job's setup, selected cases and suite hooks fit ${minutes(PLANNED_SHARE_MS)} of its ${minutes(JOB_MS)} minutes.`,
  `Suite hooks registered inside helper functions are not counted; the remaining ${minutes(JOB_MS - PLANNED_SHARE_MS)} minutes of each job cover them, with per-test hooks and upload.`,
  "A suite hook's budget is its capped lifted limit: the class its registration's last argument names, or else its project's hookTimeout.",
  "An estimated limit is the case's own limit in a lift-off collection of its file, three times that on Windows when its file uses nestedRunLimit or NESTED_CALL_LIMIT.",
  "Each job runs test:full with --shard=1/1, its files and one name pattern of its selected full names, each escaped and the whole anchored, so any case of its files the pattern matches runs and is budgeted.",
];

interface Options extends PlanRuns {
  readonly setupRunId: string;
  readonly out: string;
  readonly limits?: string;
}

/** one platform's selection, setup and jobs */
interface PlatformPlan {
  readonly platform: DerivationPlatform;
  readonly setup: { readonly observed: readonly ObservedSetup[]; readonly longestMs: number; readonly budgetMs: number };
  readonly leftOut: { readonly listed: number; readonly passed: number };
  readonly cases: readonly BudgetedCase[];
  readonly hookStops: readonly SelectedHookStop[];
  readonly jobs: readonly (PlannedJob & { readonly testFullArguments: readonly string[] })[];
}

function parseOptions(args: readonly string[]): Options | undefined {
  const values = new Map<string, string[]>();
  for (let index = 0; index < args.length; index += 2) {
    const option = args[index] ?? "";
    const value = args[index + 1];
    if (!["--stop-run", "--pass-run", "--setup-run", "--out", "--limits"].includes(option) || value === undefined) return undefined;
    values.set(option, [...values.get(option) ?? [], value]);
  }
  const runIds = (option: string): string[] => values.get(option) ?? [];
  const [setupRunId, ...extraSetup] = runIds("--setup-run");
  const [out, ...extraOut] = values.get("--out") ?? [];
  const [limits, ...extraLimits] = values.get("--limits") ?? [];
  const ids = [...runIds("--stop-run"), ...runIds("--pass-run"), ...setupRunId === undefined ? [] : [setupRunId]];
  if (setupRunId === undefined || out === undefined || runIds("--stop-run").length === 0
    || extraSetup.length + extraOut.length + extraLimits.length > 0 || ids.some(id => !/^[1-9]\d*$/u.test(id))) return undefined;
  return { stopRunIds: runIds("--stop-run"), passRunIds: runIds("--pass-run"), setupRunId, out,
    ...limits === undefined ? {} : { limits } };
}

function minutes(milliseconds: number): string {
  return (milliseconds / minute).toFixed(1);
}

function count(value: number, noun: string): string {
  return `${value} ${noun}${value === 1 ? "" : "s"}`;
}

function plannedFiles(selection: Selection): Map<DerivationPlatform, Map<string, SelectedCase[]>> {
  const platforms = new Map<DerivationPlatform, Map<string, SelectedCase[]>>();
  for (const item of selection.cases) {
    const files = platforms.get(item.platform) ?? new Map<string, SelectedCase[]>();
    files.set(item.file, [...files.get(item.file) ?? [], item]);
    platforms.set(item.platform, files);
  }
  return platforms;
}

function requireCollection(options: Options, files: readonly string[]): Collection {
  if (files.length === 0) return { cases: [], failedFiles: new Map() };
  const collection = options.limits === undefined ? undefined : readCollection(readFileSync(options.limits, "utf8"));
  const missing = files.filter(file => collection?.cases.some(row => row.file === file) !== true);
  if (collection === undefined || missing.length > 0) {
    throw new Error(["Collect the case limits of these files with the lift off, as the case-limit collector writes them, and pass the collection with --limits:",
      ...missing.map(file => `  ${file}`)].join("\n"));
  }
  const failed = files.filter(file => collection.failedFiles.has(file));
  if (failed.length > 0) throw new Error(`The collection could not collect ${failed.join(", ")}. Repair the collection and plan again.`);
  return collection;
}

function planPlatform(platform: DerivationPlatform, files: ReadonlyMap<string, SelectedCase[]>,
  context: { selection: Selection; setups: readonly ObservedSetup[]; collection: Collection; lift: TimeLimitLift }): PlatformPlan {
  const left = context.selection.leftOut.find(item => item.platform === platform);
  const leftOut = { listed: left?.listed ?? 0, passed: left?.passed ?? 0 };
  const hookStops = context.selection.hookStops.filter(stop => stop.platform === platform);
  const observed = context.setups.filter(setup => setup.platform === platform);
  if (observed.length === 0) throw new Error(`The setup run has no completed ${platform} shard job to budget setup from. Pass a run that has one.`);
  const longestMs = Math.max(...observed.map(setup => setup.setupMs));
  const setup = { observed, longestMs, budgetMs: longestMs + SETUP_MARGIN_MS };
  if (files.size === 0) return { platform, setup, leftOut, cases: [], hookStops, jobs: [] };
  const inputs = { packageRoot, platform, table: readTable(readFileSync(tablePath, "utf8")), lift: context.lift,
    collection: context.collection };
  const planned = [...files].sort(([one], [other]) => one.localeCompare(other))
    .map(([file, selected]) => planFile(file, selected, inputs));
  const jobs = packPlatform(platform, planned.map(item => item.file),
    { setupMs: setup.budgetMs, shareMs: PLANNED_SHARE_MS, capMs: context.lift.cap })
    .map(job => ({ ...job, testFullArguments: ["--shard=1/1", "-t", job.namePattern, ...job.files.map(file => file.file)] }));
  return { platform, setup, leftOut, cases: planned.flatMap(item => item.cases), hookStops, jobs };
}

function describeJob(job: PlannedJob): string[] {
  const extra = job.files.flatMap(file => file.cases.filter(item => !item.selected)).length;
  return [`    job ${job.job}: setup ${minutes(job.setupMs)} + cases ${minutes(job.casesMs)} + hooks ${minutes(job.hooksMs)}`
    + ` = ${minutes(job.totalMs)} min; ${count(job.files.length, "file")}, ${count(job.names.length, "name")}`
    + (extra === 0 ? "" : `, ${count(extra, "further case")} the pattern matches`),
  ...job.files.map(file => `      ${file.file}: ${count(file.cases.length, "case")} (${minutes(file.casesMs)} min),`
    + ` ${count(file.hooks.length, "suite hook")} (${minutes(file.hooksMs)} min)`)];
}

function describeSetup({ setup }: PlatformPlan): string {
  const longest = setup.observed.find(item => item.setupMs === setup.longestMs);
  return `  setup: ${minutes(setup.budgetMs)} min (longest observed ${minutes(setup.longestMs)} min, in "${longest?.job ?? ""}"`
    + ` of ${count(setup.observed.length, "shard job")}, plus ${minutes(SETUP_MARGIN_MS)})`;
}

function describePlatform(plan: PlatformPlan): string[] {
  const estimated = plan.cases.filter(item => item.estimated).length;
  const files = new Set(plan.cases.map(item => item.file)).size;
  return [
    plan.platform,
    `  selected cases: ${plan.cases.length} (${estimated} estimated) in ${count(files, "file")};`
      + ` left out: ${count(plan.leftOut.listed, "listed stop")}, ${count(plan.leftOut.passed, "stop")} whose case passed`,
    `  selected hook files: ${plan.hookStops.length}`,
    ...plan.hookStops.map(stop => `    ${stop.file} (${stop.kind} ${JSON.stringify(stop.suite)}: ${stop.firstLine}),`
      + ` blocking ${count(stop.blocked.length, "case")}, ${stop.blockedPassed} of which passed on ${plan.platform} in some report read`),
    describeSetup(plan),
    plan.jobs.length === 0 ? "  jobs: none, since no case is lifted"
      : `  jobs: ${plan.jobs.length}, ${minutes(plan.jobs.reduce((total, job) => total + job.totalMs, 0))} min planned in all`,
    ...plan.jobs.flatMap(describeJob),
  ];
}

function plan(options: Options, lift: TimeLimitLift): { document: unknown; summary: string } {
  const list = readKnownFailures(readFileSync(resolve(packageRoot, KNOWN_FAILURES_FILE), "utf8"));
  if (!list.ok) throw new Error(`Cannot read ${KNOWN_FAILURES_FILE}: ${list.problems.join("; ")}. Repair the list and retry.`);
  const selection = readSelection(options, list.entries);
  const hookless = selection.hookStops.filter(stop => stop.blocked.length === 0);
  if (hookless.length > 0) throw new Error(`A suite hook stop in ${hookless.map(stop => stop.file).join(", ")} blocks no case, so no job can run it. Settle how to lift it and plan again.`);
  const byPlatform = plannedFiles(selection);
  const collection = requireCollection(options, [...new Set(selection.cases.map(item => item.file))].sort());
  const stopped = new Set([...selection.cases, ...selection.hookStops, ...selection.leftOut].map(item => item.platform));
  const order = platformOrder.filter(platform => stopped.has(platform));
  const setups = readSetups(options.setupRunId, order);
  const platforms = order.map(platform =>
    planPlatform(platform, byPlatform.get(platform) ?? new Map(), { selection, setups, collection, lift }));
  const document = { lift: { multiplier: TIME_LIMIT_LIFT_MULTIPLIER, capMs: lift.cap },
    share: { jobMs: JOB_MS, plannedMs: PLANNED_SHARE_MS, setupMarginMs: SETUP_MARGIN_MS },
    runs: selection.runs, setupRunId: options.setupRunId, notes, platforms };
  const summary = [
    `Lifted-limit plan: every class-routed limit ×${TIME_LIMIT_LIFT_MULTIPLIER}, capped at ${minutes(lift.cap)} min;`
      + ` planned share ${minutes(PLANNED_SHARE_MS)} of each ${minutes(JOB_MS)}-minute job`,
    `Runs read (${selection.runs.length}): ${selection.runs.map(run => `${run.id} (${run.role})`).join(", ")}`,
    ...platforms.flatMap(describePlatform),
    notes[1] ?? "",
  ].join("\n");
  return { document, summary };
}

function main(args: readonly string[]): number {
  const options = parseOptions(args);
  if (options === undefined) {
    process.stderr.write(`${usage}\n`);
    return 1;
  }
  try {
    if (TIME_LIMIT_LIFT === undefined) {
      throw new Error("The lift is off: TIME_LIMIT_LIFT in __tests__/helpers/time-limit.ts is unset. Plan on the lifted run's branch, where it is set.");
    }
    const { document, summary } = plan(options, TIME_LIMIT_LIFT);
    writeFileSync(options.out, `${JSON.stringify(document, null, 2)}\n`);
    process.stdout.write(`${summary}\nPlan written to ${options.out}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

if (await isMainModule(import.meta, process.argv[1])) process.exitCode = main(process.argv.slice(2));
