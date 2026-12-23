/**
 * a clean criteria read returned to the publication ask, before the ask's approval writes its record.
 *
 * where no look leaves anything to decide, the publication ask is the first ask after the criteria read returns, so
 * its result ends there: closure at that ask reads the read as ending, and the act the ask approves records it under
 * the Owner's approval before it closes verification and publishes.
 *
 * @module
 */
import { listAdversarialPasses } from "../scripts/review-gate/runtime/adversarial-record-command.js";
import type { ReturnedCriteriaResult } from "../scripts/review-gate/core/adversarial-record-schema.js";
import { reviewContinuation, type ReviewContinuation } from "../scripts/review-gate/core/review-continuation.js";
import type { ReviewClosure } from "../scripts/review-gate/review-closure-schema.js";
import { spineRemedy } from "../scripts/integration/spine-refusal.js";
import type { Store } from "../lib/store/contract.js";
import type { OwnerIdentity } from "../lib/store/identity.js";

/** closure with the returned read's unfinished blocker taken as ending at this ask */
export function withoutReturnedRead(closure: ReviewClosure, returned?: ReturnedCriteriaResult): ReviewClosure {
  if (returned === undefined) return closure;
  return { ...closure, blockers: closure.blockers.filter(blocker =>
    blocker.kind !== "criteria-read-unfinished" || blocker.launchId !== returned.launchId) };
}

/** admit a returned result only for this unit's unfinished criteria read, or one whose record already answers it */
export async function admitReturnedCriteria(input: { store: Store; owner: OwnerIdentity; returnedCriteria?: ReturnedCriteriaResult },
  closure: ReviewClosure) {
  const returned = input.returnedCriteria;
  if (returned === undefined
    || closure.blockers.some(blocker => blocker.kind === "criteria-read-unfinished" && blocker.launchId === returned.launchId)) {
    return { status: "admitted" as const, closure: withoutReturnedRead(closure, returned) };
  }
  const recorded = (await listAdversarialPasses(input.store, input.owner, "criteria"))
    .some(({ pass }) => "launchId" in pass && pass.launchId === returned.launchId);
  if (recorded) return { status: "admitted" as const, closure };
  const workUnit = input.owner.name;
  const message = `Criteria launch ${returned.launchId} has no unfinished criteria read of design unit ${workUnit}.`;
  return { status: "refused" as const, envelope: { schemaVersion: 1, mode: "review-pre-publication", diagnostics: [],
    error: { code: "invalid-input" as const, message }, closure,
    remedy: spineRemedy(message, "Return the result of the launch whose criteria read is unfinished, or omit --criteria-result",
      ["arc", "review", "pre-publication", workUnit]) } };
}

/** the act the publication ask's approval runs: record the returned read, close verification and publish */
export function publicationCriteriaAct(workUnit: string, returned: ReturnedCriteriaResult): ReviewContinuation {
  return reviewContinuation({ invariant: "The criteria read returned clean to this ask; the approval of publication records it.",
    correction: "On the Owner's approval, record it, close verification and publish",
    argv: ["arc", "publish", workUnit, "--json", "--criteria-result", "-"], stdin: returned,
    supply: [{ path: ["approval", "approvedBy"], detail: "The active Owner's identity, who approved publication." },
      { path: ["approval", "approvedAt"], detail: "When the Owner approved publication, as an ISO 8601 time." }] });
}
