/** explain a held merge from the evidence ARC can read */

import { z } from "zod";

import type { BranchRules, BranchRulesPort } from "./branch-rules.js";
import {
  HEAD_CHECKS_NOT_REPORTED,
  observeRequiredChecks,
  RequiredCheckSchema,
  type RequiredChecksObservationResult,
  type RequiredChecksPort,
} from "./checks-await.js";
import {
  RECOMPUTATION_PAUSE_MS,
  type HostMergeReading,
  type HostMergeTarget,
  type HostMergeVerdictPort,
} from "./host-merge-verdict.js";
import {
  HostBlockingReviewSchema,
  readHostReview,
  type HostReviewPort,
  type HostReviewStatus,
} from "./host-review.js";

/** evidence that explains why the host may hold a merge */
export const HostHoldFindingSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("check-unfinished"), check: RequiredCheckSchema.nullable() }),
  z.strictObject({ kind: z.literal("check-failed"), check: RequiredCheckSchema }),
  z.strictObject({ kind: z.literal("review-required") }),
  z.strictObject({ kind: z.literal("changes-requested"), blockingReviews: z.array(HostBlockingReviewSchema) }),
  z.strictObject({ kind: z.literal("threads-open"), urls: z.array(z.string().nullable()), count: z.number().int().positive() }),
]);

/** evidence that explains why the host may hold a merge */
export type HostHoldFinding = z.infer<typeof HostHoldFindingSchema>;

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

type HoldExplanation = Explained | { kind: "verdict-changed"; reading: HostMergeReading };

/** say what a check reading could not read, or that it is about another target */
export function unreadChecks(reading: RequiredChecksObservationResult): string[] {
  switch (reading.state) {
    case "unavailable": return [reading.detail];
    case "stale-target": return [`Could not read required checks. The host reported a different head (${reading.actualHeadSha}).`];
    case "target-mismatch": return [`Could not read required checks. The host reported a different repository (${reading.actualRepository}).`];
    case "pending":
    case "green":
    case "failed":
    case "not-required":
    case "unreported":
      return [];
  }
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

function describeFinding(finding: HostHoldFinding): string {
  switch (finding.kind) {
    case "check-unfinished":
      return finding.check === null ? HEAD_CHECKS_NOT_REPORTED : `Check ${finding.check.name} is unfinished.`;
    case "check-failed":
      return `Check ${finding.check.name} failed. Fix the failure and rerun the check.`;
    case "review-required":
      return "A review is required. Get approval on the pull request.";
    case "changes-requested": {
      const authors = finding.blockingReviews.map(({ author }) => author).join(", ");
      const who = authors ? ` by ${authors}` : "";
      return `Changes requested${who}. Address the feedback and ask for another review.`;
    }
    case "threads-open": {
      const noun = finding.count === 1 ? "thread" : "threads";
      const urls = finding.urls.filter((url) => url !== null).join(" ");
      return [`Resolve ${finding.count} open review ${noun} on the pull request.`, urls].filter(Boolean).join(" ");
    }
  }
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
  const details = [...findings.map(describeFinding), ...unread];
  if (effect === "wait") details.push("Wait for the checks to finish, then continue.");
  if (draftOrLifted && findings.some(({ kind }) => kind === "check-unfinished")) {
    details.push("If one runs only on a ready pull request, or starts again when it is marked ready, "
      + "mark the pull request ready on GitHub, let the checks finish, and continue.");
  }
  if (effect === "retry") details.push("Retry reading the host evidence.");
  return details.join(" ");
}

async function rereadUnexplainedHold(
  target: HoldInput["target"], rules: BranchRules | null, ports: HostHoldPorts, signal: AbortSignal,
): Promise<HoldExplanation> {
  await ports.wait(RECOMPUTATION_PAUSE_MS, signal);
  const reading = await ports.verdict.read(target, signal);
  if (reading.state !== "read" || reading.verdict !== "held") return { kind: "verdict-changed", reading };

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
  const { value: threads, unread: threadUnread } = rules.value?.threadsMustBeResolved === true
    ? await readForHold("review threads", () => ports.threads.readOpen(repository, pullRequest, signal))
    : { value: null, unread: [] };
  // the host holds a merge over checks only where the branch requires one, so other runs explain nothing here
  const checksExplain = rules.value?.requiredStatusCheck !== "none";
  const findings = [...(checksExplain ? checkFindings(checks) : []), ...reviewFindings(review)];
  if (threads !== null && threads.length > 0) {
    findings.push({ kind: "threads-open", urls: threads.map(({ url }) => url), count: threads.length });
  }
  const unread = [
    ...(checksExplain ? unreadChecks(checks) : []),
    ...(review.state === "unavailable" ? [`Could not read the host review. ${review.detail}`] : []),
    ...rules.unread,
    ...(rules.value?.unread ?? []),
    ...threadUnread,
  ];
  const effect = holdEffect(findings, unread);
  if (effect === null) return rereadUnexplainedHold(target, rules.value, ports, signal);
  const detail = describeHold(findings, unread, effect, draft || lockLifted);
  return { kind: "explained", effect, findings, unread, otherRules: [], detail };
}
