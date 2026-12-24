/** plan a named-file portability run on each platform from the time its files took in main's nightly */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { reportArtifact } from "../../src/lib/portability-verdict/reports.js";
import { timingFiles } from "../../src/lib/portability-verdict/verdicts.js";
import { checkout, type PortabilityPort } from "../../src/scripts/portability-verdict.js";
import { EXCLUSIVE_PROJECTS, PROJECT_DURATION_ESTIMATES, SERIAL_PROJECT_WEIGHTS } from "./heavy-first-durations.js";
import { assignDurationShards, durationSource, readResultsDurations } from "./heavy-first-sequencer.js";

/** The targeted portability job's shard count, the most a named-file run can take. */
export const PORTABILITY_SHARDS = 7;
/**
 * Recorded file time each shard is planned to hold. Files share a runner's two or three workers, so a full shard runs
 * for well under this, inside the job's time limit.
 */
export const SHARD_BUDGET_MS = 30 * 60_000;
/** the job's 60-minute limit, less the setup and build before its tests */
const SHARD_LIMIT_MS = 55 * 60_000;
/** Each platform's matrix label. */
export const PORTABILITY_RUNNERS = { Windows: "windows-latest", macOS: "macos-latest" } as const;
/** the test workers each hosted runner starts */
const RUNNER_WORKERS = { Windows: 3, macOS: 2 } as const;
/** name of the duration file a named-file run's shards balance by, one per platform */
const NAMED_DURATIONS_FILE = "named-files.json";
/** A platform with its own portability recording. */
export type PortabilityPlatform = keyof typeof PORTABILITY_RUNNERS;
/** recorded durations keyed by project and package-relative file */
type Durations = ReadonlyMap<string, unknown>;
/** each platform's file times in milliseconds, keyed by package-relative file */
export type NightlyTimes = Readonly<Record<PortabilityPlatform, ReadonlyMap<string, number>>>;

/** a dispatched file with the project that runs it and the time it should take, when one is known */
export interface NamedFile { readonly file: string; readonly project: string; readonly ms: number | undefined }

/** One platform's plan. */
export interface PlatformShardPlan {
  readonly platform: PortabilityPlatform;
  readonly shards: number;
  readonly estimateMs: number;
  /** how long the slowest shard's tests should take */
  readonly slowestMs: number;
}

const PLATFORMS = Object.keys(PORTABILITY_RUNNERS) as PortabilityPlatform[];
const PACKAGE_PREFIX = "packages/arc-framework/";
const TIER_PROJECTS: Readonly<Record<string, readonly string[]>> = {
  unit: ["unit", "unit-mocks"], integration: ["integration", "integration-timing", "integration-bursts"], e2e: ["e2e"],
};
const timedReport = z.object({
  testResults: z.array(z.object({ name: z.string(), startTime: z.number(), endTime: z.number() })),
});

function packageRelative(file: string): string {
  const path = file.replaceAll("\\", "/");
  const start = path.lastIndexOf(PACKAGE_PREFIX);
  return start === -1 ? path : path.slice(start + PACKAGE_PREFIX.length);
}

/** the suites that run alone, which the test configuration lists too */
const BURST_FILE = /\/store-ref-(?:projection-)?bursts[^/]*\.test\.ts$/u;

function tier(file: string): string { return /^__tests__\/(unit|integration|e2e)\//u.exec(file)?.[1] ?? "integration"; }

/** the project a file belongs to when no recording names it */
function usualProject(file: string): string {
  if (timingFiles.has(`${PACKAGE_PREFIX}${file}`)) return "integration-timing";
  return BURST_FILE.test(file) ? "integration-bursts" : tier(file);
}

/**
 * read each file's time from main's newest nightly that was not cancelled
 * @param port - the GitHub reads the verdict command uses
 * @returns the nightly's run ID and both platforms' times
 * @throws when no such nightly has a report left to read
 */
export function readNightlyTimes(port: Pick<PortabilityPort, "nightlies" | "artifacts" | "download">): { id: string; times: NightlyTimes } {
  const id = port.nightlies().find(({ conclusion }) => conclusion !== "cancelled")?.id;
  if (id === undefined) throw new Error("main has no completed nightly run.");
  const artifacts = port.artifacts(id).flatMap(({ name, expired }) => {
    const report = reportArtifact(name, "nightly");
    return report === undefined || expired ? [] : [report];
  });
  if (artifacts.length === 0) throw new Error(`Nightly ${id} has no report left to read.`);
  const reports = port.download(id, artifacts, true);
  const times = { Windows: new Map<string, number>(), macOS: new Map<string, number>() };
  for (const { name, os } of artifacts) {
    const content = reports.get(name);
    if (content === undefined) continue;
    for (const result of timedReport.parse(JSON.parse(content)).testResults) {
      const file = packageRelative(result.name);
      times[os].set(file, Math.max(times[os].get(file) ?? 0, result.endTime - result.startTime));
    }
  }
  return { id, times };
}

/**
 * give each dispatched file its nightly time, or its recorded duration when the nightly has none
 * @param files - test files as dispatched
 * @param recorded - the platform's recorded durations
 * @param nightly - the platform's nightly times
 * @returns the files with their projects and times
 */
export function namedFiles(files: readonly string[], recorded: Durations, nightly: ReadonlyMap<string, number>): NamedFile[] {
  return files.map((named) => {
    const file = packageRelative(named);
    const projects = TIER_PROJECTS[tier(file)] ?? [];
    const project = projects.find((name) => recorded.has(`${name}:${file}`)) ?? usualProject(file);
    // a file that never started its tests reports no time, which says nothing about how long it takes
    const ms = nightly.get(file) || recorded.get(`${project}:${file}`);
    return { file, project, ms: typeof ms === "number" && Number.isFinite(ms) && ms >= 0 ? ms : undefined };
  });
}

/** render the known times as the results file the shards balance by, under every project that could run each file */
export function namedDurations(files: readonly NamedFile[]): string {
  return JSON.stringify({ results: files.flatMap(({ file, ms }) => ms === undefined ? []
    : (TIER_PROJECTS[tier(file)] ?? []).map((project) => [`${project}:${file}`, { duration: ms, failed: false }])) });
}

function fileTime({ project, ms }: NamedFile): number { return ms ?? PROJECT_DURATION_ESTIMATES[project] ?? 0; }

/** the time a shard's tests take: its parallel files over the runner's workers, then its serial files one by one */
function shardTime(files: readonly NamedFile[], workers: number): number {
  const serial = (file: NamedFile): boolean => file.project in SERIAL_PROJECT_WEIGHTS || EXCLUSIVE_PROJECTS.includes(file.project);
  const total = (times: readonly number[]): number => times.reduce((sum, ms) => sum + ms, 0);
  const loads = Array<number>(workers).fill(0);
  // the runner starts the longest file first, and gives each next one to the worker that frees up first
  for (const ms of files.filter((file) => !serial(file)).map(fileTime).sort((left, right) => right - left)) {
    loads[loads.indexOf(Math.min(...loads))]! += ms;
  }
  return Math.max(...loads) + total(files.filter(serial).map(fileTime));
}

/**
 * plan one platform's shards: enough to keep each within the budget, at most the job's count, and never more than the
 * named files, so that no shard is left without a file
 * @param files - the dispatched files with their times
 * @param platform - the platform planned
 * @returns the shard count, the estimate it rests on, and the slowest shard's time
 */
export function planPlatformShards(files: readonly NamedFile[], platform: PortabilityPlatform): PlatformShardPlan {
  const estimateMs = files.reduce((sum, file) => sum
    + fileTime(file) * (file.ms === undefined ? 1 : SERIAL_PROJECT_WEIGHTS[file.project] ?? 1), 0);
  const shards = Math.max(1, Math.min(PORTABILITY_SHARDS, files.length, Math.ceil(estimateMs / SHARD_BUDGET_MS)));
  const source = durationSource(new Map(files.map(({ project, file, ms }) => [`${project}:${file}`, ms])));
  const slowestMs = Math.max(...assignDurationShards(files, shards, source, (file) => file)
    .map((shard) => shardTime(shard, RUNNER_WORKERS[platform])));
  return { platform, shards, estimateMs, slowestMs };
}

/**
 * The matrix entries a plan leaves out: every shard past each platform's count.
 * @param plans - Each platform's plan
 * @returns Matrix exclusions by runner label and shard
 */
export function excludedShards(plans: readonly PlatformShardPlan[]): { os: string; shard: number }[] {
  return plans.flatMap((plan) => Array.from({ length: PORTABILITY_SHARDS - plan.shards },
    (_, index) => ({ os: PORTABILITY_RUNNERS[plan.platform], shard: plan.shards + index + 1 })));
}

function platformRecording(directory: string, platform: PortabilityPlatform): Durations {
  // The same choice the targeted job makes: the platform's own recording once saved, the Linux integration one until then.
  const own = join(directory, platform, "portability.json");
  const path = existsSync(own) && statSync(own).size > 0 ? own : join(directory, "integration.json");
  return existsSync(path) ? readResultsDurations(readFileSync(path, "utf8")) : new Map();
}

function minutes(milliseconds: number): string { return (milliseconds / 60_000).toFixed(1); }

/**
 * describe a plan for the job log, warning when a shard would reach the job's time limit
 * @param plan - the platform's plan
 * @param files - the files it covers
 * @returns the log's lines
 */
export function describePlan(plan: PlatformShardPlan, files: readonly NamedFile[]): string[] {
  const unknown = files.filter(({ ms }) => ms === undefined).length;
  return [
    `${plan.platform}: ${String(files.length)} files, ${String(unknown)} without a recorded time, about `
      + `${minutes(plan.estimateMs)} min of file time, ${String(plan.shards)} shards, the slowest about ${minutes(plan.slowestMs)} min`,
    ...(plan.slowestMs <= SHARD_LIMIT_MS ? [] : [`::warning::${plan.platform}'s slowest shard should take about `
      + `${minutes(plan.slowestMs)} min and may reach the job's time limit; dispatch fewer files, leaving to main's nightly `
      + "run those already failing there."]),
  ];
}

function nightlyTimes(): NightlyTimes {
  try {
    const { id, times } = readNightlyTimes(checkout);
    console.log(`File times come from nightly run ${id}.`);
    return times;
  } catch (error) {
    console.log(`::warning::Could not read main's nightly file times, so the plan uses recorded durations. ${
      (error instanceof Error ? error.message : String(error)).replaceAll(/\s+/gu, " ")}`);
    return { Windows: new Map(), macOS: new Map() };
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const directory = process.argv[2];
  const output = process.env.GITHUB_OUTPUT;
  if (directory === undefined || output === undefined) throw new Error("A duration input directory and GITHUB_OUTPUT are required.");
  const dispatched = (process.env.PORTABILITY_FILES ?? "").split(/\s+/u).filter((file) => file.length > 0);
  if (dispatched.length === 0) throw new Error("No portability files supplied.");
  const times = nightlyTimes();
  const plans = PLATFORMS.map((platform) => {
    const files = namedFiles(dispatched, platformRecording(directory, platform), times[platform]);
    mkdirSync(join(directory, platform), { recursive: true });
    writeFileSync(join(directory, platform, NAMED_DURATIONS_FILE), namedDurations(files));
    const plan = planPlatformShards(files, platform);
    for (const line of describePlan(plan, files)) console.log(line);
    return plan;
  });
  appendFileSync(output, [...plans.map((plan) => `${plan.platform.toLowerCase()}=${String(plan.shards)}`),
    `exclude=${JSON.stringify(excludedShards(plans))}`, ""].join("\n"));
}
