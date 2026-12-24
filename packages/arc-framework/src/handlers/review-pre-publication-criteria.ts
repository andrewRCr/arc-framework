/**
 * a clean criteria read returned to the publication ask, before the ask's approval writes its record.
 *
 * where no look leaves anything to decide, the publication ask is the first ask after the criteria read returns, so
 * its result ends there: closure at that ask reads the read as ending, and the act the ask approves records it under
 * the Owner's approval before it closes verification and publishes.
 *
 * @module
 */
import { listLiveReviewLaunches } from "../lib/store/kinds/review/launch/access.js";
import { listAdversarialPasses } from "../scripts/review-gate/runtime/adversarial-record-command.js";
import type { ReturnedCriteriaResult } from "../scripts/review-gate/core/adversarial-record-schema.js";
import { reviewContinuation, type ReviewContinuation } from "../scripts/review-gate/core/review-continuation.js";
import { LOCAL_READER_JUDGMENT } from "../scripts/review-gate/core/review-local-continuations.js";
import type { ReviewClosure } from "../scripts/review-gate/review-closure-schema.js";
import { spineRemedy } from "../scripts/integration/spine-refusal.js";
import type { Store } from "../lib/store/contract.js";
import type { OwnerIdentity } from "../lib/store/identity.js";

/**
 * closure with the returned read taken as ending at this ask: its unfinished blocker, and where its launch names the
 * criteria pass whose approved fixes it reads, that pass's owed fix read
 */
export function withoutReturnedRead(closure: ReviewClosure, returned?: ReturnedCriteriaResult, fixesOf?: number): ReviewClosure {
  if (returned === undefined) return closure;
  return { ...closure, blockers: closure.blockers.filter(blocker =>
    !(blocker.kind === "criteria-read-unfinished" && blocker.launchId === returned.launchId)
    && !(blocker.kind === "criteria-fix-read-owed" && blocker.pass === fixesOf)) };
}

/** the criteria pass whose approved fixes a launch's bounded criteria read reads, if it reads one */
async function readFixesOf(store: Store, owner: OwnerIdentity, launchId: string): Promise<number | undefined> {
  const launch = (await listLiveReviewLaunches(store, owner)).find(({ value }) => value.id === launchId)?.value;
  return launch !== undefined && "criteriaRead" in launch ? launch.criteriaRead?.fixesOf : undefined;
}

/** admit a returned result only for this unit's unfinished criteria read, or one whose record already answers it */
export async function admitReturnedCriteria(input: { store: Store; owner: OwnerIdentity; returnedCriteria?: ReturnedCriteriaResult },
  closure: ReviewClosure) {
  const returned = input.returnedCriteria;
  if (returned === undefined) return { status: "admitted" as const, closure, fixesOf: undefined };
  if (closure.blockers.some(blocker => blocker.kind === "criteria-read-unfinished" && blocker.launchId === returned.launchId)) {
    const fixesOf = await readFixesOf(input.store, input.owner, returned.launchId);
    return { status: "admitted" as const, closure: withoutReturnedRead(closure, returned, fixesOf), fixesOf, unrecorded: returned };
  }
  const recorded = (await listAdversarialPasses(input.store, input.owner, "criteria"))
    .some(({ pass }) => "launchId" in pass && pass.launchId === returned.launchId);
  if (recorded) return { status: "admitted" as const, closure, fixesOf: undefined };
  const workUnit = input.owner.name;
  const message = `Criteria launch ${returned.launchId} has no unfinished criteria read of design unit ${workUnit}.`;
  return { status: "refused" as const, envelope: { schemaVersion: 1, mode: "review-pre-publication", diagnostics: [],
    error: { code: "invalid-input" as const, message }, closure,
    remedy: spineRemedy(message, "Return the result of the launch whose criteria read is unfinished, or omit --criteria-result",
      ["arc", "review", "pre-publication", workUnit]) } };
}

/**
 * return an unfinished criteria read's result through the re-entry that replays the call's judgments; the session runs
 * the read's evaluator first where it has not run, since no command runs one
 */
export function criteriaReturnRemedy(reentry: readonly string[], blocker: { launchId: string; remedy: string }): ReviewContinuation {
  return reviewContinuation({ invariant: blocker.remedy, correction: "Return the criteria evaluator's result to the publication ask",
    argv: [...reentry, "--criteria-result", "-"], stdin: { schemaVersion: 1, launchId: blocker.launchId },
    supply: [{ path: ["rubric"], detail: "The rubric the criteria evaluator read under, as it returned it." },
      { path: ["pass"], detail: "The criteria pass's number and cap, as the evaluator returned them." },
      { path: ["stopReason"], detail: "Why the criteria read stopped, as the evaluator returned it." },
      { path: ["report"], detail: "The criteria evaluator's report." }] });
}

/**
 * propose the response to a criteria read that found something, which the clean return cannot carry.
 *
 * the read's launch identifies it, and the Owner's approval of the response writes its record; where the code read
 * also has findings, that read's own response carries these dispositions instead.
 *
 * @param blocker - The unfinished criteria read.
 * @param readsLocally - Whether the project configures a local reader, which the caller then judges for the fixes' code.
 */
export function criteriaFindingsRemedy(blocker: { launchId: string }, readsLocally: boolean): ReviewContinuation {
  return reviewContinuation({ invariant: "The criteria read reports findings, which the Owner disposes before publication.",
    correction: "Propose the response to them", argv: ["arc", "review", "respond", "-"],
    stdin: { schemaVersion: 1, source: { kind: "criteria", launchId: blocker.launchId } },
    supply: [
      { path: ["source", "record"], detail: "The criteria evaluator's result, as it returned it: rubric, pass, stopReason and report." },
      { path: ["source", "dispositions"], detail: "The author's proposed disposition for each finding the read reports." },
      { path: ["groups"], detail: "The groups the Owner answers by, each naming its findings; leave it out to offer one group." },
      ...(readsLocally ? [LOCAL_READER_JUDGMENT] : []),
    ] });
}

/** launch the bounded criteria read an approved criteria pass's performed fixes still owe */
export function criteriaFixReadRemedy(blocker: { pass: number; remedy: string }): ReviewContinuation {
  return reviewContinuation({ invariant: blocker.remedy, correction: "Launch the bounded criteria read of those fixes",
    argv: ["arc", "review", "launch", "-"], stdin: { schemaVersion: 1, purpose: "follow-up", criteriaFixesOf: blocker.pass },
    supply: [{ path: ["sizedAt"], detail: "The sizedAt binding `arc review changeset resolve` with forLaunch returns at this head." },
      { path: ["marks"], detail: "The author's marks for the criteria the fixes touched." }] });
}

/** the act the publication ask's approval runs: record the returned read, close verification and publish */
export function publicationCriteriaAct(workUnit: string, returned: ReturnedCriteriaResult): ReviewContinuation {
  return reviewContinuation({ invariant: "The criteria read returned clean to this ask; the approval of publication records it.",
    correction: "On the Owner's approval, record it, close verification and publish",
    argv: ["arc", "publish", workUnit, "--json", "--criteria-result", "-"], stdin: returned,
    supply: [{ path: ["approval", "approvedBy"], detail: "The active Owner's identity, who approved publication." },
      { path: ["approval", "approvedAt"], detail: "When the Owner approved publication, as an ISO 8601 time." }] });
}
