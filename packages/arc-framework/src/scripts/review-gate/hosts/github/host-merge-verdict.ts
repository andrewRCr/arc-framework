/** GitHub's merge verdict for one exact pull request */

import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";

import { GitObjectIdSchema } from "../../core/gate-contract-v2-schema.js";
import {
  RECOMPUTATION_PAUSE_MS,
  type HostMergeReading,
  type HostMergeTarget,
  type HostMergeVerdict,
  type HostMergeVerdictPort,
} from "../../host-merge-verdict.js";
import { runGhRead, type HostedProcessRunner } from "../../hosted/gh-process.js";
import { MAX_PULL_READS } from "./merge-observation.js";

const PullCoordinatesSchema = z.object({
  number: z.number().int().positive(),
  head: z.object({ sha: GitObjectIdSchema }),
  base: z.object({ ref: z.string().min(1) }),
});

const PullVerdictSchema = z.object({
  mergeable_state: z.string(),
  draft: z.boolean(),
  rebaseable: z.boolean().nullable(),
});

type TargetMismatch = Extract<HostMergeReading, { state: "target-mismatch" }>;

function targetDifference(
  target: HostMergeTarget,
  actual: TargetMismatch["actual"],
): TargetMismatch["difference"] | null {
  if (actual.pullRequest !== target.pullRequest) return "change-request";
  if (actual.headSha !== target.headSha) return "head";
  if (target.baseRef !== undefined && actual.baseRef !== target.baseRef) return "base-ref";
  return null;
}

function githubVerdict(value: string): HostMergeVerdict {
  switch (value) {
    case "clean":
    case "unstable":
    case "has_hooks":
      return "allowed";
    case "blocked":
      return "held";
    case "behind":
      return "behind";
    case "dirty":
      return "conflicted";
    case "unknown":
      return "pending";
    default:
      return "unrecognized";
  }
}

function readPullVerdict(stdout: string, target: HostMergeTarget): HostMergeReading {
  const payload: unknown = JSON.parse(stdout);
  const pull = PullCoordinatesSchema.parse(payload);
  const actual = { pullRequest: pull.number, headSha: pull.head.sha, baseRef: pull.base.ref };
  const difference = targetDifference(target, actual);
  if (difference !== null) return { state: "target-mismatch", difference, actual };

  const { mergeable_state: hostValue, draft, rebaseable } = PullVerdictSchema.parse(payload);
  const verdict = githubVerdict(hostValue);
  const facts = { state: "read", draft, rebaseable, baseRef: actual.baseRef } as const;
  if (verdict === "unrecognized") return { ...facts, verdict, hostValue };
  if (verdict === "pending") return { ...facts, verdict, detail: "GitHub is still computing mergeability." };
  return { ...facts, verdict };
}

function unavailableDetail(error: unknown): string {
  if (error instanceof SyntaxError) return "GitHub returned malformed pull request JSON.";
  if (error instanceof z.ZodError) return "GitHub returned incomplete pull request data.";
  const detail = error instanceof Error ? error.message : String(error);
  return detail.replace(/\s+/gu, " ").trim().slice(0, 1_024) || "The GitHub pull request could not be read.";
}

/** create the GitHub port that reads a pull request's merge verdict */
export function createGhHostMergeVerdictPort(
  runner: HostedProcessRunner,
  overrides: { wait?: (milliseconds: number, signal: AbortSignal) => Promise<void> } = {},
): HostMergeVerdictPort {
  const wait = overrides.wait ?? ((milliseconds, signal) => delay(milliseconds, undefined, { signal }));
  return {
    async read(target, signal) {
      const args = ["api", `repos/${target.repository}/pulls/${target.pullRequest}`];
      try {
        for (let attempt = 1; ; attempt += 1) {
          const { stdout } = await runGhRead(runner, "GitHub pull request read", args, { signal });
          signal.throwIfAborted();
          const reading = readPullVerdict(stdout, target);
          if (reading.state !== "read" || reading.verdict !== "pending" || attempt === MAX_PULL_READS) {
            return reading;
          }
          await wait(RECOMPUTATION_PAUSE_MS, signal);
        }
      } catch (error) {
        signal.throwIfAborted();
        return { state: "read", verdict: "pending", draft: null, rebaseable: null, baseRef: null,
          detail: unavailableDetail(error) };
      }
    },
  };
}
