/** explain a held merge from the evidence ARC can read */

import type { BranchRules, BranchRulesPort } from "./branch-rules.js";
import {
  HEAD_CHECKS_NOT_REPORTED,
  observeRequiredChecks,
  type RequiredChecksObservationResult,
  type RequiredChecksPort,
} from "./checks-await.js";
import { HostHoldFindingSchema, type HostHoldFinding } from "./host-hold-finding.js";
import {
  RECOMPUTATION_PAUSE_MS,
  type HostMergeReading,
  type HostMergeTarget,
  type HostMergeVerdictPort,
} from "./host-merge-verdict.js";
import { readHostReview, type HostReviewPort, type HostReviewStatus } from "./host-review.js";

export { HostHoldFindingSchema };
export type { HostHoldFinding };

/** read open review threads and their first comment's URL, if available */
export interface OpenThreadsPort {
  readOpen(repository: string, pullRequest: number, signal: AbortSignal): Promise<{ url: string | null }[]>;
}

/** host evidence and time boundaries for explaining a hold */
export interface HostHoldPorts {
  checks: RequiredChecksPort;
  review: HostReviewPort;
  rules: BranchRulesPort;
  threads: OpenThreadsPort;
  verdict: HostMergeVerdictPort;
  wait(milliseconds: number, signal: AbortSignal): Promise<void>;
}

interface HoldInput {
  target: HostMergeTarget & { baseRef: string };
  draft: boolean;
  lockLifted: boolean;
}

type Explained = {
  kind: "explained";
  effect: "stop" | "wait" | "retry";
  findings: HostHoldFinding[];
  unread: string[];
  otherRules: string[];
  detail: string;
};

type MovedChecks = Extract<RequiredChecksObservationResult, { state: "stale-target" | "target-mismatch" }>;
type CurrentChecks = Exclude<RequiredChecksObservationResult, MovedChecks>;
type HoldExplanation = Explained
  | { kind: "target-moved"; checks: MovedChecks }
  | { kind: "verdict-changed"; reading: HostMergeReading; checks: CurrentChecks; rules: BranchRules | null };

/** say what a check reading could not read */
export function unreadChecks(reading: CurrentChecks): string[] {
  return reading.state === "unavailable" ? [reading.detail] : [];
}

/** make one read, and return what went wrong as unread evidence in place of a failure */
export async function readForHold<T>(label: string, read: () => Promise<T>): Promise<{ value: T | null; unread: string[] }> {
  try {
    return { value: await read(), unread: [] };
  } catch (error) {
    const detail = (error instanceof Error ? error.message : String(error)).trim();
    return { value: null, unread: [`Could not read ${label}. ${detail}`.trimEnd()] };
  }
}

/** the checks in one reading that failed or have not finished */
export function checkFindings(reading: RequiredChecksObservationResult): HostHoldFinding[] {
  if (reading.state !== "failed" && reading.state !== "pending") return [];
  if (reading.state === "pending" && reading.checks.length === 0) return [{ kind: "check-unfinished", check: null }];

  return reading.checks.flatMap((check): HostHoldFinding[] => {
    switch (check.state) {
      case "failed": return [{ kind: "check-failed", check }];
      case "pending": return [{ kind: "check-unfinished", check }];
      case "green": return [];
    }
  });
}

function reviewFindings(review: HostReviewStatus): HostHoldFinding[] {
  switch (review.state) {
    case "approval-required": return [{ kind: "review-required" }];
    case "changes-requested": return [{ kind: "changes-requested", blockingReviews: review.blockingReviews }];
    case "clear":
    case "unavailable":
      return [];
  }
}

// review and thread findings must survive when a long list of checks is cut short
const findingOrder: Record<HostHoldFinding["kind"], number> = {
  "review-required": 0, "changes-requested": 0, "threads-open": 1, "check-failed": 2, "check-unfinished": 3,
};

/** how many of one kind a text lists before it says how many more there are */
const LISTED = 5;

/** list the first few and say how many more there are, so a long list leaves room for what to do next */
export function listFew(items: readonly string[], more: (count: number) => string): string[] {
  const left = items.length - LISTED;
  return left > 0 ? [...items.slice(0, LISTED), more(left)] : [...items];
}

function describeFinding(finding: HostHoldFinding): string {
  switch (finding.kind) {
    case "check-unfinished":
      return finding.check === null ? HEAD_CHECKS_NOT_REPORTED : `Check ${finding.check.name} is unfinished.`;
    case "check-failed":
      return `Check ${finding.check.name} failed. Fix the failure and rerun the check.`;
    case "review-required":
      return "A review is required. Get approval on the pull request.";
    case "changes-requested": {
      const authors = listFew(finding.blockingReviews.map(({ author }) => author), count => `and ${count} more`).join(", ");
      const who = authors ? ` by ${authors}` : "";
      return `Changes requested${who}. Address the feedback and ask for another review.`;
    }
    case "threads-open": {
      const noun = finding.count === 1 ? "thread" : "threads";
      const urls = listFew(finding.urls.filter((url) => url !== null), count => `and ${count} more.`).join(" ");
      return [`Resolve ${finding.count} open review ${noun} on the pull request.`, urls].filter(Boolean).join(" ");
    }
  }
}

function describeFindings(findings: readonly HostHoldFinding[]): string[] {
  const describe = (matches: (kind: HostHoldFinding["kind"]) => boolean) =>
    findings.filter(({ kind }) => matches(kind)).map(describeFinding);
  return [
    ...describe((kind) => kind !== "check-failed" && kind !== "check-unfinished"),
    ...listFew(describe((kind) => kind === "check-failed"), count => `${count} more ${count === 1 ? "check" : "checks"} failed.`),
    ...listFew(describe((kind) => kind === "check-unfinished"),
      count => `${count} more ${count === 1 ? "check is" : "checks are"} unfinished.`),
  ];
}

function holdEffect(findings: HostHoldFinding[], unread: string[]): Explained["effect"] | null {
  if (findings.some(({ kind }) => kind !== "check-unfinished")) return "stop";
  if (unread.length > 0) return "retry";
  return findings.length > 0 ? "wait" : null;
}

/** say what was found and what could not be read, then what to do next */
export function describeHold(
  findings: HostHoldFinding[], unread: string[], effect: Explained["effect"], draftOrLifted: boolean,
): string {
  const details = [...describeFindings(findings), ...unread];
  if (effect === "wait") details.push("Wait for the checks to finish, then continue.");
  if (draftOrLifted && findings.some(({ kind }) => kind === "check-unfinished")) {
    details.push("If one runs only on a ready pull request, or starts again when it is marked ready, "
      + "mark the pull request ready on GitHub, let the checks finish, and continue.");
  }
  if (effect === "retry") details.push("Retry reading the host evidence.");
  return details.join(" ");
}

async function rereadUnexplainedHold(
  target: HoldInput["target"], rules: BranchRules | null, checks: CurrentChecks, ports: HostHoldPorts, signal: AbortSignal,
): Promise<HoldExplanation> {
  await ports.wait(RECOMPUTATION_PAUSE_MS, signal);
  const reading = await ports.verdict.read(target, signal);
  if (reading.state !== "read" || reading.verdict !== "held") return { kind: "verdict-changed", reading, checks, rules };

  const otherRules = rules?.otherRules ?? [];
  const detail = [
    "The host still holds the merge, and ARC could not find what holds it.",
    ...(otherRules.length > 0 ? [`Possible causes include ${otherRules.join(", ")}.`] : []),
    ...(rules?.requiredStatusCheck === "none" ? [] : ["A check ARC reads as passed may not satisfy the branch's rule."]),
    "Check the branch rules on the host.",
  ].join(" ");
  return { kind: "explained", effect: "stop", findings: [], unread: [], otherRules, detail };
}

/** read the evidence behind a held verdict and say what needs to happen next */
export async function explainHostHold(
  { target, draft, lockLifted }: HoldInput, ports: HostHoldPorts, signal: AbortSignal,
): Promise<HoldExplanation> {
  const { repository, pullRequest, headSha, baseRef } = target;
  const [checks, review, rules] = await Promise.all([
    observeRequiredChecks({ repository, pullRequest, headSha }, { port: ports.checks, signal }),
    readHostReview(ports.review, repository, pullRequest, signal),
    readForHold("branch rules", () => ports.rules.read(repository, baseRef, signal)),
  ]);
  if (checks.state === "stale-target" || checks.state === "target-mismatch") return { kind: "target-moved", checks };
  const { value: threads, unread: threadUnread } = rules.value?.threadsMustBeResolved === true
    ? await readForHold("review threads", () => ports.threads.readOpen(repository, pullRequest, signal))
    : { value: null, unread: [] };
  // the host holds a merge over checks only where the branch requires one, so other runs explain nothing here
  const checksExplain = rules.value?.requiredStatusCheck !== "none";
  const findings = [...(checksExplain ? checkFindings(checks) : []), ...reviewFindings(review)];
  if (threads !== null && threads.length > 0) {
    findings.push({ kind: "threads-open", urls: threads.map(({ url }) => url), count: threads.length });
  }
  findings.sort((first, second) => findingOrder[first.kind] - findingOrder[second.kind]);
  const unread = [
    ...(checksExplain ? unreadChecks(checks) : []),
    ...(review.state === "unavailable" ? [`Could not read the host review. ${review.detail}`] : []),
    ...rules.unread,
    ...(rules.value?.unread ?? []),
    ...threadUnread,
  ];
  const effect = holdEffect(findings, unread);
  if (effect === null) return rereadUnexplainedHold(target, rules.value, checks, ports, signal);
  const detail = describeHold(findings, unread, effect, draft || lockLifted);
  return { kind: "explained", effect, findings, unread, otherRules: [], detail };
}
