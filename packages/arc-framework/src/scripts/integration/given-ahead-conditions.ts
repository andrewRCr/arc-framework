/** the conditions a change and its host have to meet before a merge given ahead is sent, each judged from a result that was read */

import type { z } from "zod";
import { matchesGlob } from "../../lib/change-facts.js";
import type { InFlightOverlapRead } from "../../lib/errand/store-overlap.js";
import type { CanonicalDigest } from "../../lib/kernel/index.js";
import type { ChangeRangeResult } from "../../lib/merge-given-ahead/change-range.js";
import type { GivenAheadSettings } from "../../lib/merge-given-ahead/settings.js";
import type { MergeEvidenceSchema } from "../../lib/store/kinds/autonomy-log/merge-entries.js";
import type { RequiredCheck, RequiredChecksObservationResult } from "../review-gate/checks-await.js";
import { listFew, readForHold, type HostHoldFinding } from "../review-gate/host-hold.js";
import type { HostReviewStatus } from "../review-gate/host-review.js";
import type { MergeMethod, MergeMethodResolveResult } from "../review-gate/merge-method.js";
import type { ReviewClosure } from "../review-gate/review-closure-schema.js";
import type { ErrandMergeFinalPlan } from "./errand-merge.js";
import { forbidsMethod } from "./merge-approval-measure.js";

/** the merge a person was shown when they were asked to give it ahead */
export interface ShownMerge {
  readonly termsDigest: CanonicalDigest;
  readonly baseBranch: string;
  readonly method: MergeMethod;
  readonly policyFingerprint: CanonicalDigest;
}

/** what the merge command has read by the time it would send the merge, beside what the person was shown */
export interface GivenAheadInput {
  readonly shown: ShownMerge;
  readonly plan: Pick<Extract<ErrandMergeFinalPlan, { status: "available" }>, "target" | "baseOid" | "baseBranch">;
  readonly method: Pick<Extract<MergeMethodResolveResult, { state: "validated" }>, "state" | "method" | "policyFingerprint">
    | Extract<MergeMethodResolveResult, { state: "blocked" }>;
  /** whether the project names any review source, since a closure raises nothing for a pass still owed where none is */
  readonly reviewConfigured: boolean;
  readonly closure: ReviewClosure | undefined;
  /** the check reading the host's answer went by */
  readonly checks: RequiredChecksObservationResult | undefined;
}

/** the reads that only these conditions need. one that throws is answered as a read that failed. */
export interface GivenAheadPorts {
  readSettings(baseOid: string): Promise<GivenAheadSettings>;
  readChange(baseOid: string, headSha: string): Promise<ChangeRangeResult>;
  /** the checks the branch's own rules require, by name */
  readRequiredChecks(repository: string, baseRef: string): Promise<readonly string[]>;
  readHostReview(repository: string, pullRequest: number): Promise<HostReviewStatus>;
  /** fetches first, and compares exactly these paths */
  readOverlap(baseBranch: string, paths: readonly string[]): Promise<InFlightOverlapRead>;
}

/** one condition's answer: `evidence` is for a record of the merge, `reason` for a caller and the sentences for a person */
export type ConditionAnswer<Evidence, Failed extends string, Unread extends string> =
  | { readonly state: "passed"; readonly evidence: Evidence }
  | { readonly state: "failed"; readonly reason: Failed; readonly detail: string }
  | { readonly state: "unread"; readonly reason: Unread; readonly detail: string; readonly repair: string };

type MergeEvidence = z.infer<typeof MergeEvidenceSchema>;
type RangeFailure = "no-single-merge-base" | "range-unreadable";
/** why a change is not judged: nothing says which paths or how many lines it may hold */
type TermsMissing = "step-off" | "settings-unread";

/** every condition with its answer, whatever the others answered */
export interface GivenAheadConditions {
  readonly settings: ConditionAnswer<MergeEvidence["settings"], "base-branch-changed" | "step-off" | "terms-changed", "settings-unread">;
  readonly method: ConditionAnswer<MergeEvidence["method"], "method-not-allowed" | "method-changed" | "policy-changed", "policy-unread">;
  readonly paths: ConditionAnswer<MergeEvidence["paths"], "path-excluded" | RangeFailure, TermsMissing>;
  readonly size: ConditionAnswer<MergeEvidence["size"], "too-many-lines" | "size-unknown" | RangeFailure, TermsMissing>;
  readonly review: ConditionAnswer<MergeEvidence["review"], "review-off" | "no-closure" | "accepted-stop" | "no-complete-pass", "review-open">;
  readonly checks: ConditionAnswer<MergeEvidence["checks"], "none-required" | "check-failed" | "none-succeeded",
    "checks-pending" | "checks-unreported" | "checks-unavailable" | "checks-of-another-target" | "checks-disagree" | "rules-unread">;
  readonly hostReview: ConditionAnswer<MergeEvidence["hostReview"], "approval-required" | "changes-requested", "host-review-unread">;
  readonly overlap: ConditionAnswer<MergeEvidence["overlap"], "overlap" | "overlap-incomplete" | "overlap-unavailable",
    "fetch-failed" | "change-unread">;
}

/** the answers, and what a record of the merge holds for each condition, which exists only where every one passed */
export interface GivenAheadResult {
  readonly conditions: GivenAheadConditions;
  readonly evidence?: MergeEvidence;
}

/** a read's value, or null with what went wrong */
type Read<T> = Awaited<ReturnType<typeof readForHold<T>>>;
type Change = Extract<ChangeRangeResult, { kind: "read" }>;
type Terms = Extract<GivenAheadSettings, { state: "on" }>;
type Answers = GivenAheadConditions;

const TRY_AGAIN = "then try the merge again.";
const SETTINGS_REPAIR = `Make sure this clone holds the base branch's latest commit and can read its settings, ${TRY_AGAIN}`;

function passed<Evidence>(evidence: Evidence) {
  return { state: "passed", evidence } as const;
}

function failed<Reason extends string>(reason: Reason, detail: string) {
  return { state: "failed", reason, detail } as const;
}

function unread<Reason extends string>(reason: Reason, detail: string, repair: string) {
  return { state: "unread", reason, detail, repair } as const;
}

const nameFew = (names: readonly string[]): string => listFew(names, count => `and ${count} more`).join(", ");

function judgeSettings({ shown, plan: { baseOid, baseBranch } }: GivenAheadInput, settings: GivenAheadSettings): Answers["settings"] {
  if (baseBranch !== shown.baseBranch) {
    return failed("base-branch-changed", `The merge was shown with ${shown.baseBranch} as its base branch, and its plan fetched ${baseBranch}.`);
  }
  if (settings.state === "off") return failed("step-off", `${baseBranch} does not let a merge be given ahead: ${settings.reason}.`);
  if (settings.state === "unread") return unread("settings-unread", settings.reason, SETTINGS_REPAIR);
  if (settings.termsDigest === shown.termsDigest) return passed(baseOid);
  return failed("terms-changed", "The excluded paths or the line limit changed since the merge was shown. "
    + `${baseBranch} now excludes ${nameFew(settings.excludedPaths) || "no path"} and takes at most ${settings.maxLines} lines.`);
}

function judgeMethod({ shown, method: resolved, plan: { target: { baseRef } } }: GivenAheadInput): Answers["method"] {
  if (resolved.state === "blocked") {
    const { configuredMethod, detail } = resolved;
    return forbidsMethod(resolved)
      ? failed("method-not-allowed", [`${baseRef} does not allow the merge method ${configuredMethod ?? shown.method}.`, detail].filter(Boolean).join(" "))
      : unread("policy-unread", detail ?? "The merge methods the host allows could not be read.", `Make sure the host can be reached, ${TRY_AGAIN}`);
  }
  const { method, policyFingerprint } = resolved;
  if (method !== shown.method) return failed("method-changed", `The merge was shown with the method ${shown.method}, and it would now be made with ${method}.`);
  return policyFingerprint === shown.policyFingerprint ? passed(policyFingerprint)
    : failed("policy-changed", `The host's rules for merge methods changed since the merge was shown, though they still allow ${method}.`);
}

/** judge a change that was read by terms that were read, and say which of the two is missing otherwise */
function judgeChange<Reason extends string>(settings: GivenAheadSettings, change: Read<ChangeRangeResult>,
  judge: (change: Change, terms: Terms) => ConditionAnswer<number, Reason, never>): ConditionAnswer<number, Reason | RangeFailure, TermsMissing> {
  if (settings.state !== "on") {
    return unread(settings.state === "off" ? "step-off" : "settings-unread", `Nothing says what the change may hold. ${settings.reason}`,
      settings.state === "off" ? `Turn the step on at the base branch, ${TRY_AGAIN}` : SETTINGS_REPAIR);
  }
  if (change.value === null) return failed("range-unreadable", change.unread.join(" "));
  if (change.value.kind === "read") return judge(change.value, settings);
  return failed("no-single-merge-base", change.value.reason === "unrelated" ? "The change shares no commit with its base, so what it changes can't be told."
    : "The change and its base have more than one merge base, so what it changes can't be told.");
}

function judgePaths({ paths }: Change, { excludedPaths }: Terms) {
  const excluded = paths.filter(path => excludedPaths.some(pattern => matchesGlob(path, pattern)));
  return excluded.length === 0 ? passed(paths.length)
    : failed("path-excluded", `The change holds paths that no merge given ahead may take: ${nameFew(excluded)}.`);
}

function judgeSize({ size }: Change, { maxLines }: Terms) {
  if (size.kind === "unknown") return failed("size-unknown", `How many lines the change holds can't be told (${size.reason}).`);
  const { lines } = size.metrics;
  return lines <= maxLines ? passed(lines)
    : failed("too-many-lines", `The change holds ${lines} changed lines, and a merge given ahead takes at most ${maxLines}.`);
}

function judgeReview({ reviewConfigured, closure }: GivenAheadInput): Answers["review"] {
  if (!reviewConfigured) return failed("review-off", "The project names no review source in review.standard_sources, so nothing reviewed the change.");
  if (closure === undefined) return failed("no-closure", "ARC has no review record to go by for this change.");
  const { blockers: [blocker], acceptedStop, codeBar } = closure;
  if (blocker !== undefined) return unread("review-open", `Review still holds the merge (${nameFew(closure.blockers.map(({ kind }) => kind))}).`, blocker.remedy);
  // a stop is usually why no pass is credited, so it is named before the missing pass
  if (acceptedStop?.kind === "holds") return failed("accepted-stop", "A person accepted a stop of the review, which does not count as a complete pass.");
  return codeBar === undefined ? failed("no-complete-pass", "Review credits no complete pass as covering this head.")
    : passed(codeBar.completeProducerId);
}

const namesOf = (checks: readonly RequiredCheck[], wanted: RequiredCheck["state"]): string =>
  nameFew(checks.filter(({ state }) => state === wanted).map(({ name }) => name));

/** the pull request and head a reading is about, as it found them */
function describeReadTarget(reading: RequiredChecksObservationResult): string {
  const repository = reading.state === "target-mismatch" ? reading.actualRepository : reading.repository;
  return `${repository}#${reading.pullRequest} at ${reading.state === "stale-target" ? reading.actualHeadSha : reading.headSha}`;
}

/** judge the reading the merge goes by, and never the host's own answer, which also lets by a check that was skipped */
function judgeCheckReading({ checks: reading, plan: { target } }: GivenAheadInput, required: readonly string[]): Answers["checks"] {
  const readAgain = `Make sure the host can be reached, ${TRY_AGAIN}`, wait = `Wait for the checks to finish, ${TRY_AGAIN}`;
  if (reading === undefined) return unread("checks-unavailable", "No reading of the checks was kept.", readAgain);
  const read = describeReadTarget(reading), merged = `${target.repository}#${target.pullRequest} at ${target.headSha}`;
  if (reading.state === "stale-target" || reading.state === "target-mismatch" || read.toLowerCase() !== merged.toLowerCase()) {
    return unread("checks-of-another-target", `The checks were read for ${read}, and the merge is of ${merged}.`,
      `Make sure the pull request is at the head to be merged, ${TRY_AGAIN}`);
  }
  switch (reading.state) {
    case "failed": return failed("check-failed", `A required check failed: ${namesOf(reading.checks, "failed")}.`);
    case "green": return reading.succeeded !== undefined && reading.succeeded.length > 0 ? passed(reading.succeeded.length)
      : failed("none-succeeded", "No required check ran and succeeded on this head. One that was skipped does not count.");
    case "pending": return unread("checks-pending", `A required check has not finished: ${namesOf(reading.checks, "pending") || "none has reported"}.`, wait);
    case "unreported": return unread("checks-unreported", reading.detail, wait);
    case "unavailable": return unread("checks-unavailable", reading.detail, readAgain);
    case "not-required":
      return unread("checks-disagree", `The checks were read as if none is required, and ${target.baseRef} requires ${nameFew(required)}.`, readAgain);
  }
}

function judgeChecks(input: GivenAheadInput, required: Read<readonly string[]>): Answers["checks"] {
  if (required.value?.length === 0) return failed("none-required", `${input.plan.target.baseRef} requires no check, so nothing has to pass before the merge.`);
  const answer = judgeCheckReading(input, required.value ?? []);
  // a failure stands without the rules, since reading them would not save the merge
  return answer.state === "failed" || required.value !== null ? answer
    : unread("rules-unread", required.unread.join(" "), `Make sure the host can be reached, ${TRY_AGAIN}`);
}

function judgeHostReview(review: HostReviewStatus): Answers["hostReview"] {
  switch (review.state) {
    case "clear": return passed(0);
    case "approval-required": return failed(review.state, "A review is required on the host, and none approves the pull request yet.");
    case "changes-requested":
      return failed(review.state, `A review on the host asks for changes (${nameFew(review.blockingReviews.map(({ author }) => author)) || "no reviewer named"}).`);
    case "unavailable": return unread("host-review-unread", review.detail, `Make sure the host can be reached, ${TRY_AGAIN}`);
  }
}

/**
 * judge the two conditions that the host's own answer can fail, from what it holds the merge for. a check that has not
 * finished and an open review thread fail neither.
 */
export function judgeHostFindings(findings: readonly HostHoldFinding[]): Partial<Pick<Answers, "checks" | "hostReview">> {
  const failedChecks = findings.flatMap(finding => finding.kind === "check-failed" ? [finding.check] : []);
  const [review] = findings.flatMap((finding): HostReviewStatus[] => finding.kind === "review-required" ? [{ state: "approval-required" }]
    : finding.kind === "changes-requested" ? [{ state: finding.kind, blockingReviews: finding.blockingReviews }] : []);
  return {
    // the host can hold the merge for a run that no rule requires, so this does not call the check a required one
    ...(failedChecks.length === 0 ? {} : { checks: failed("check-failed", `A check failed on this head: ${namesOf(failedChecks, "failed")}.`) }),
    ...(review === undefined ? {} : { hostReview: judgeHostReview(review) }),
  };
}

/** judge the comparison with other work, which is null where the change's own paths are not known */
function judgeOverlap(read: Read<InFlightOverlapRead> | null): Answers["overlap"] {
  if (read === null) {
    return unread("change-unread", "Other work was not compared, since the paths the change holds are not known.",
      `Clear what keeps the change's paths from being read, ${TRY_AGAIN}`);
  }
  if (read.value === null) return failed("overlap-unavailable", read.unread.join(" "));
  const { value: answer } = read, { fetch } = answer;
  // work that was found overlaps whatever the fetch would have added
  if (answer.state === "overlap") {
    return failed("overlap", `Other work in flight changes the same paths: ${answer.overlaps.map(({ workItem, paths }) => `${workItem} (${nameFew(paths)})`).join("; ")}.`);
  }
  if (fetch.status === "failed") {
    return unread("fetch-failed", `The branches of other work could not be fetched. ${fetch.detail}`, `Make sure the code remote can be reached, ${TRY_AGAIN}`);
  }
  switch (answer.state) {
    case "clean": return fetch.status === "done" ? passed(answer.items)
      : failed("overlap-incomplete", "The branches of other work were not fetched first, so newer work may be missing.");
    case "incomplete": return failed("overlap-incomplete", `Part of the other work could not be read. ${listFew(answer.missing.map(({ detail }) => detail),
      count => `And ${count} more.`).join(" ")}`);
    case "unavailable": return failed("overlap-unavailable", answer.detail);
  }
}

/** what a record of the merge holds, where every condition passed */
function composeEvidence({ settings, method, paths, size, review, checks, hostReview, overlap }: Answers): MergeEvidence | undefined {
  if (settings.state !== "passed" || method.state !== "passed" || paths.state !== "passed" || size.state !== "passed"
    || review.state !== "passed" || checks.state !== "passed" || hostReview.state !== "passed" || overlap.state !== "passed") return undefined;
  return { settings: settings.evidence, method: method.evidence, paths: paths.evidence, size: size.evidence, review: review.evidence,
    checks: checks.evidence, hostReview: hostReview.evidence, overlap: overlap.evidence };
}

/**
 * answer every condition about a change and its host, at the plan's exact base and head
 *
 * a condition that fails or can't be read never stops another from being answered, and none passes without a result that was
 * read. nothing here knows who gave the merge ahead or where that is recorded.
 * @param input - what the person was shown, and what the merge command has already read
 * @param ports - the reads that only these conditions need
 * @returns every condition's answer, with the evidence of the whole where all of them passed
 */
export async function checkGivenAheadConditions(input: GivenAheadInput, ports: GivenAheadPorts): Promise<GivenAheadResult> {
  const { target: { repository, pullRequest, baseRef, headSha }, baseOid, baseBranch } = input.plan;
  const changeRead = readForHold("the change", () => ports.readChange(baseOid, headSha));
  const [settingsRead, required, hostReview, change, overlap] = await Promise.all([
    readForHold("the base branch's settings", () => ports.readSettings(baseOid)),
    readForHold("the checks the base branch requires", () => ports.readRequiredChecks(repository, baseRef)),
    readForHold("the host's review", () => ports.readHostReview(repository, pullRequest)),
    changeRead,
    // other work is compared with the change's own paths, so that read waits for them
    changeRead.then(({ value }) => value?.kind === "read"
      ? readForHold("the other work in flight", () => ports.readOverlap(baseBranch, value.paths)) : null),
  ]);
  const settings: GivenAheadSettings = settingsRead.value ?? { state: "unread", reason: settingsRead.unread.join(" ") };
  const conditions: GivenAheadConditions = {
    settings: judgeSettings(input, settings),
    method: judgeMethod(input),
    paths: judgeChange(settings, change, judgePaths),
    size: judgeChange(settings, change, judgeSize),
    review: judgeReview(input),
    checks: judgeChecks(input, required),
    hostReview: judgeHostReview(hostReview.value ?? { state: "unavailable", detail: hostReview.unread.join(" ") }),
    overlap: judgeOverlap(overlap),
  };
  const evidence = composeEvidence(conditions);
  return { conditions, ...(evidence === undefined ? {} : { evidence }) };
}
