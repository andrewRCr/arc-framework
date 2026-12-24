/** read how long each full-portability shard job took to set up, from its job log through GitHub CLI */

import { execFileSync } from "node:child_process";
import { z } from "zod";
import type { DerivationPlatform } from "../../lib/time-limit-derivation/artifacts.js";

const runId = z.string().regex(/^[1-9]\d*$/u);
const apiJob = z.object({ id: z.number().int().positive(), name: z.string(), status: z.string() });
const shardJob = /^Full portability \((windows|macos|ubuntu)-latest, \d+\/\d+\)$/u;
const runnerPlatforms = { windows: "Windows", macos: "macOS", ubuntu: "Linux" } as const;
const timestamp = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?Z /u;
// setup runs from `npm ci` through setup, build and the duration input to the test step, as the shard action orders it
const setupStart = "##[group]Run npm ci";
const testStart = "##[group]Run npm run test:full";

/** one shard job's setup, from the start of `npm ci` to the start of the test step */
export interface ObservedSetup {
  readonly platform: DerivationPlatform;
  readonly job: string;
  readonly setupMs: number;
}

function gh(args: readonly string[]): string {
  return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

function groupStart(log: string, group: string): number | undefined {
  for (const line of log.split("\n")) {
    const match = timestamp.exec(line);
    if (match === null || !line.slice(match[0].length).startsWith(group)) continue;
    const milliseconds = (match[2] ?? "").slice(0, 3).padEnd(3, "0");
    return Date.parse(`${match[1]}.${milliseconds}Z`);
  }
  return undefined;
}

function jobSetup(id: number, name: string, platform: DerivationPlatform): ObservedSetup {
  const log = gh(["api", `repos/{owner}/{repo}/actions/jobs/${id}/logs`]);
  const start = groupStart(log, setupStart);
  const end = groupStart(log, testStart);
  if (start === undefined || end === undefined || end < start) {
    throw new Error(`Job "${name}" (${id}) has no npm ci step followed by a test step in its log. Pass a run whose shard jobs ran the full-portability shard action.`);
  }
  return { platform, job: name, setupMs: end - start };
}

/**
 * read every completed shard job's setup on the platforms asked for
 * @param id - a full-portability run whose shard jobs ran the shard action
 */
export function readSetups(id: string, platforms: readonly DerivationPlatform[]): ObservedSetup[] {
  const pages = z.array(z.object({ jobs: z.array(apiJob) })).parse(JSON.parse(gh(["api",
    `repos/{owner}/{repo}/actions/runs/${runId.parse(id)}/jobs?per_page=100`, "--paginate", "--slurp"])) as unknown);
  return pages.flatMap(page => page.jobs).flatMap(({ id: job, name, status }) => {
    const runner = shardJob.exec(name)?.[1] as keyof typeof runnerPlatforms | undefined;
    const platform = runner === undefined ? undefined : runnerPlatforms[runner];
    if (platform === undefined || !platforms.includes(platform) || status !== "completed") return [];
    return [jobSetup(job, name, platform)];
  });
}
