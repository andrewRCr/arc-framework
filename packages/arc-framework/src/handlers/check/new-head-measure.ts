/**
 * the elapsed time of one `arc check new-head` invocation, as its result carries it.
 *
 * the time runs from the command's entry to its result. it is named with the tree the request checked and what the
 * invocation did there, so a run, a replay of earlier passes and a request that ran nothing stay apart. this command
 * reads no host run, so it states no match: the checkpoint and the Errand merge state the tree each host run
 * exercised, and a landing report joins the two by tree.
 *
 * @module
 */
import type { CanonicalDigest } from "../../lib/kernel/index.js";
import { landingMeasureIdentity } from "../../lib/landing-measure.js";
import type { DeclaredCheckResult, RunDeclaredChecksResult } from "./run.js";

const MEASURE = "new-head-check-elapsed";
const FRAME = {
  measure: MEASURE, producer: "arc check new-head", event: "invocation entry to result", units: "milliseconds",
} as const;

/** what the invocation did on its tree, read from every check's outcome */
export type NewHeadCheckOutcome = "ran" | "partly reused" | "reused" | "failed" | "couldn't run" | "none selected"
  | "none declared";

/** why this result states no host run match, and whether its tree is one a landing report can join by */
export interface HostRunMatch {
  match: "unknown" | "skipped";
  reason: string;
}

type Frame = typeof FRAME & { identity: CanonicalDigest };

/** the elapsed time an `arc check new-head` result carries, or why it could not be taken */
export type NewHeadElapsed = (Frame & {
  status: "observed";
  value: number;
  from: string;
  tree: string;
  outcome: NewHeadCheckOutcome;
  /** whether a check executed in this invocation, so its time is check time rather than a lookup's */
  counted: boolean;
  hostRun: HostRunMatch;
}) | (Frame & { status: "unavailable"; reason: string });

type CheckResult = Extract<RunDeclaredChecksResult, { kind: "result" }>["result"];

const EXECUTED: ReadonlySet<DeclaredCheckResult["outcome"]> = new Set(["passed", "failed", "no evidence"]);

function checkOutcome(result: CheckResult): NewHeadCheckOutcome {
  if (result.status === "none declared") return "none declared";
  const outcomes = new Set(result.checks.map(check => check.outcome));
  if (outcomes.has("couldn't run")) return "couldn't run";
  if (outcomes.has("failed") || outcomes.has("no evidence")) return "failed";
  if (outcomes.has("passed")) return outcomes.has("reused") ? "partly reused" : "ran";
  return outcomes.has("reused") ? "reused" : "none selected";
}

const JOINS: HostRunMatch = { match: "unknown", reason: "This command reads no host run. The checkpoint and the Errand merge "
  + "state the tree each host run exercised, and a landing report joins this time to a run by this tree." };
const DIVERGES: HostRunMatch = { match: "unknown", reason: "A check read worktree inputs that differ from the checked tree, "
  + "so no host run joins this time by that tree." };
const SKIPPED: HostRunMatch = { match: "skipped", reason: "No check ran, so there is no check time to join to a host run." };

/**
 * the elapsed time a new-head result carries; a dry run runs no check and carries none
 *
 * @param input - the time from the command's entry to its result, and the result it reached
 */
export function newHeadElapsed(input: { elapsedMs: number; dryRun: boolean; result: CheckResult }): NewHeadElapsed | undefined {
  const { result } = input;
  if (input.dryRun) return undefined;
  const identity = landingMeasureIdentity(MEASURE, { from: result.base ?? null, tree: result.tree ?? null });
  if (result.base === undefined || result.tree === undefined) {
    return { ...FRAME, identity, status: "unavailable", reason: "The request resolved no base or tree to name the time by." };
  }
  const counted = result.checks.some(check => EXECUTED.has(check.outcome));
  const divergent = result.checks.some(check => (check.divergent?.length ?? 0) > 0);
  return {
    ...FRAME, identity, status: "observed", value: Math.round(Math.max(0, input.elapsedMs)), from: result.base, tree: result.tree,
    outcome: checkOutcome(result), counted,
    hostRun: !counted ? SKIPPED : divergent ? DIVERGES : JOINS,
  };
}
