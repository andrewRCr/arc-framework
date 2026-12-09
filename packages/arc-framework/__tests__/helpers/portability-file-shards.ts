/** Plan how many shards a named-file portability run takes on each platform, from that platform's recorded durations. */
import { appendFileSync, existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PROJECT_DURATION_ESTIMATES, SERIAL_PROJECT_WEIGHTS } from "./heavy-first-durations.js";
import { readResultsDurations } from "./heavy-first-sequencer.js";

/** The targeted portability job's shard count, the most a named-file run can take. */
export const PORTABILITY_SHARDS = 7;
/**
 * Recorded file time each shard is planned to hold. Files share a runner's two or three workers, so a full shard runs
 * for well under this, inside the job's time limit.
 */
export const SHARD_BUDGET_MS = 30 * 60_000;
/** Each platform's matrix label. */
export const PORTABILITY_RUNNERS = { Windows: "windows-latest", macOS: "macos-latest" } as const;
/** A platform with its own portability recording. */
export type PortabilityPlatform = keyof typeof PORTABILITY_RUNNERS;

/** One platform's plan. */
export interface PlatformShardPlan { readonly platform: PortabilityPlatform; readonly shards: number; readonly estimateMs: number }

const PACKAGE_PREFIX = "packages/arc-framework/";

function tierEstimate(file: string): number {
  const tier = /^__tests__\/(unit|integration|e2e)\//u.exec(file)?.[1] ?? "integration";
  return PROJECT_DURATION_ESTIMATES[tier] ?? 0;
}

/**
 * Weigh one package-relative file by its recorded duration under any project, scaled for a serial project, or by its
 * tier's estimate when the recording lacks it.
 * @param file - Package-relative test file
 * @param recorded - Recorded durations keyed by project and file
 * @returns Its planned weight in milliseconds
 */
export function fileWeight(file: string, recorded: ReadonlyMap<string, unknown>): number {
  let weight: number | undefined;
  for (const [key, duration] of recorded) {
    const split = key.indexOf(":");
    if (key.slice(split + 1) !== file || typeof duration !== "number" || !Number.isFinite(duration) || duration < 0) continue;
    const scaled = duration * (SERIAL_PROJECT_WEIGHTS[key.slice(0, split)] ?? 1);
    weight = Math.max(weight ?? 0, scaled);
  }
  return weight ?? tierEstimate(file);
}

/**
 * Plan one platform's shards: enough to keep each within the budget, at most the job's count, and never more than the
 * named files, so that no shard is left without a file.
 * @param files - Repository-relative test files as dispatched
 * @param recorded - The platform's recorded durations
 * @param platform - The platform planned
 * @returns The shard count and the estimate it rests on
 */
export function planPlatformShards(files: readonly string[], recorded: ReadonlyMap<string, unknown>,
  platform: PortabilityPlatform): PlatformShardPlan {
  const estimateMs = files.reduce((sum, file) => sum + fileWeight(file.startsWith(PACKAGE_PREFIX)
    ? file.slice(PACKAGE_PREFIX.length) : file, recorded), 0);
  const shards = Math.max(1, Math.min(PORTABILITY_SHARDS, files.length, Math.ceil(estimateMs / SHARD_BUDGET_MS)));
  return { platform, shards, estimateMs };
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

function platformRecording(directory: string, platform: PortabilityPlatform): ReadonlyMap<string, unknown> {
  // The same choice the targeted job makes: the platform's own recording once saved, the Linux integration one until then.
  const own = join(directory, platform, "portability.json");
  const path = existsSync(own) && statSync(own).size > 0 ? own : join(directory, "integration.json");
  return existsSync(path) ? readResultsDurations(readFileSync(path, "utf8")) : new Map();
}

function minutes(milliseconds: number): string { return (milliseconds / 60_000).toFixed(1); }

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const directory = process.argv[2];
  const output = process.env.GITHUB_OUTPUT;
  if (directory === undefined || output === undefined) throw new Error("A duration input directory and GITHUB_OUTPUT are required.");
  const files = (process.env.PORTABILITY_FILES ?? "").split(/\s+/u).filter((file) => file.length > 0);
  if (files.length === 0) throw new Error("No portability files supplied.");
  const plans = (Object.keys(PORTABILITY_RUNNERS) as PortabilityPlatform[])
    .map((platform) => planPlatformShards(files, platformRecording(directory, platform), platform));
  for (const plan of plans) {
    console.log(`${plan.platform}: ${String(files.length)} files, about ${minutes(plan.estimateMs)} min of recorded file time, `
      + `${String(plan.shards)} shards`);
    if (plan.estimateMs > PORTABILITY_SHARDS * SHARD_BUDGET_MS) {
      console.log(`::warning::${plan.platform} shards exceed their planned time and may reach the job's time limit; `
        + "dispatch fewer files, leaving to main's nightly run those already failing there.");
    }
  }
  appendFileSync(output, [...plans.map((plan) => `${plan.platform.toLowerCase()}=${String(plan.shards)}`),
    `exclude=${JSON.stringify(excludedShards(plans))}`, ""].join("\n"));
}
