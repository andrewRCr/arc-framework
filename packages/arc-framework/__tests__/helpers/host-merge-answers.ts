/** the host's answers on an approved merge, with what each result says about it, for both merge commands */
import type { BranchRules } from "../../src/scripts/review-gate/branch-rules.js";
import type { RequiredCheck, RequiredChecksObservationResult } from "../../src/scripts/review-gate/checks-await.js";
import type { HostHoldPorts } from "../../src/scripts/review-gate/host-hold.js";
import { allowed, facts, HEAD, type Arranged, type Reading } from "./approved-merge.js";
import { checkReading } from "./integration-checkpoint.js";

export const held: Reading = { ...facts, verdict: "held" };
export const behind: Reading = { ...facts, verdict: "behind" };
const rules: BranchRules = { requiredStatusCheck: "named", threadsMustBeResolved: false, mergeQueue: false,
  mergeMethods: { merge: true, rebase: true, squash: true }, otherRules: [], unread: [] };
export const branchRules = (overrides: Partial<BranchRules>): Partial<HostHoldPorts> => ({ rules: { read: async () => ({ ...rules, ...overrides }) } });
export const namesNoCheck = branchRules({ requiredStatusCheck: "none" });

export const green: RequiredCheck = { name: "CI", state: "green" }, running: RequiredCheck = { name: "CI", state: "pending" };
const failedRun: RequiredCheck = { name: "CI", state: "failed", witness: { repository: "owner/repo", pullRequest: 42, headSha: HEAD,
  event: "pull_request", runId: 151, workflowId: 73, attempt: 2 } };
export const observed = { schemaVersion: 1, mode: "review-checks-observe", repository: "owner/repo", pullRequest: 42, headSha: HEAD } as const;
export const unavailable: Extract<RequiredChecksObservationResult, { state: "unavailable" }> = { ...observed, state: "unavailable", nextAction: "retry", cause: "deadline",
  detail: "Required-check evidence was unavailable: the read timed out.", checks: [], diagnosticFailures: [] };

/** a host whose reads explain a hold: nothing holds it but what a case changes */
export function explaining(overrides: Partial<HostHoldPorts> = {}, checks: RequiredCheck[] = [green]): Partial<HostHoldPorts> {
  return {
    checks: { emptyRollupRequiresReport: true, resolveRepository: async () => "owner/repo", readHead: async () => HEAD,
      readRequiredChecks: async () => checks, readObservedChecks: async () => [] },
    review: { read: async () => ({ state: "clear" }) },
    ...branchRules({}),
    ...overrides,
  };
}
export const missingReview = explaining({ review: { read: async () => ({ state: "approval-required" }) } });

export const crowdedHold = explaining({
  review: { read: async () => ({ state: "approval-required" }) },
  ...branchRules({ threadsMustBeResolved: true }),
  threads: { readOpen: async () => [{ url: null }] },
}, Array.from({ length: 80 }, (_, index) => ({
  name: `Build and test all changed packages on runner ${index + 1}`, state: "pending",
})));

export const latePolicyStops: { name: string; arranged: Pick<Arranged, "checks" | "ports" | "verdict">; says: string }[] = [
  { name: "a method forbidden when the checks are weighed",
    arranged: { checks: () => checkReading("pending"), ports: branchRules({ mergeMethods: { ...rules.mergeMethods, merge: false } }) },
    says: "no longer allows this merge method" },
  { name: "a queue found while explaining a hold that clears",
    arranged: { verdict: ({ verdicts }) => verdicts === 1 ? held : allowed, ports: explaining(branchRules({ mergeQueue: true })) },
    says: "merges through a queue" },
];

export const nothingFound = { findings: [], unread: [], otherRules: [] };

/** an answer that holds the merge, with what the result says about it */
export interface Stop {
  name: string;
  arranged: Arranged & { reading: Reading };
  /** where only the read before the lock is lifted can meet it */
  firstReadOnly?: true;
  expected: { nextAction: "retry" | "stop"; reason: string };
  evidence: object;
  says: string[];
}

export const stops: Stop[] = [
  { name: "a required check that failed", arranged: { reading: held, ports: explaining({}, [failedRun]) },
    expected: { nextAction: "retry", reason: "host-rules-unmet" },
    evidence: { verdict: "held", ...nothingFound, findings: [{ kind: "check-failed", check: failedRun }] },
    says: ["Check CI failed.", "run 151, attempt 2"] },
  { name: "a missing review", arranged: { reading: held, ports: missingReview },
    expected: { nextAction: "retry", reason: "host-rules-unmet" },
    evidence: { verdict: "held", ...nothingFound, findings: [{ kind: "review-required" }] },
    says: ["A review is required.", "can merge the pull request on GitHub", "Mark it ready there first"] },
  { name: "a missing review beside an unfinished check", arranged: { reading: held,
    ports: explaining({ review: { read: async () => ({ state: "approval-required" }) } }, [running]) },
    expected: { nextAction: "retry", reason: "host-rules-unmet" },
    evidence: { verdict: "held", ...nothingFound, findings: [{ kind: "review-required" }, { kind: "check-unfinished", check: running }] },
    says: ["Check CI is unfinished.", "A review is required."] },
  { name: "a rule ARC does not read", arranged: { reading: held, ports: explaining(branchRules({ otherRules: ["required signatures"] })) },
    expected: { nextAction: "retry", reason: "host-rules-unmet" },
    evidence: { verdict: "held", ...nothingFound, otherRules: ["required signatures"] }, says: ["required signatures"] },
  { name: "a failed run of its own", firstReadOnly: true,
    arranged: { reading: allowed, ports: namesNoCheck, checks: () => checkReading("failed", [failedRun]) },
    expected: { nextAction: "retry", reason: "checks-failed" },
    evidence: { verdict: "allowed", ...nothingFound, findings: [{ kind: "check-failed", check: failedRun }] },
    says: ["Check CI failed.", "run 151, attempt 2"] },
  { name: "a draft with no lock", firstReadOnly: true, arranged: { reading: { ...allowed, draft: true }, lock: "none" },
    expected: { nextAction: "retry", reason: "pull-request-draft" }, evidence: { verdict: "allowed", ...nothingFound },
    says: ["still a draft", "Mark it ready for review on GitHub."] },
  { name: "a state ARC does not know", arranged: { reading: { ...facts, verdict: "unrecognized", hostValue: "new-host-state" } },
    expected: { nextAction: "stop", reason: "host-state-unrecognized" }, evidence: { verdict: "unrecognized", ...nothingFound },
    says: ["\"new-host-state\"", "Check the pull request on GitHub"] },
  { name: "a head it cannot rebase", arranged: { reading: { ...allowed, rebaseable: false }, method: "rebase" },
    expected: { nextAction: "stop", reason: "rebase-unavailable" }, evidence: { verdict: "allowed", ...nothingFound },
    says: ["cannot rebase this head", "`merge.strategy`"] },
  { name: "a verdict still being computed", arranged: { reading: { ...facts, verdict: "pending", detail: "GitHub is still computing." } },
    expected: { nextAction: "retry", reason: "host-pending" }, evidence: { verdict: "pending", ...nothingFound },
    says: ["GitHub is still computing."] },
  { name: "a conflict the base merge test did not find", arranged: { reading: { ...facts, verdict: "conflicted" } },
    expected: { nextAction: "retry", reason: "host-pending" }, evidence: { verdict: "conflicted", ...nothingFound }, says: ["merge conflict"] },
  { name: "a hold it could not explain in full", arranged: { reading: held,
    ports: explaining({ review: { read: async () => { throw new Error("Review service unavailable."); } } }) },
    expected: { nextAction: "retry", reason: "host-pending" },
    evidence: { verdict: "held", ...nothingFound, unread: ["Could not read the host review. Review service unavailable."] },
    says: ["Could not read the host review. Review service unavailable."] },
  { name: "a behind head that already contains the base", arranged: { reading: behind, headContainsBase: true },
    expected: { nextAction: "retry", reason: "host-pending" }, evidence: { verdict: "behind", ...nothingFound },
    says: ["already contains the base"] },
  { name: "rules it could not read while a check runs", firstReadOnly: true, arranged: { reading: allowed, checks: () => checkReading("pending"),
    ports: { rules: { read: async () => { throw new Error("Rules service unavailable."); } } } },
    expected: { nextAction: "retry", reason: "host-pending" },
    evidence: { verdict: "allowed", ...nothingFound, unread: ["Could not read branch rules. Rules service unavailable."] },
    says: ["Rules service unavailable."] },
];
