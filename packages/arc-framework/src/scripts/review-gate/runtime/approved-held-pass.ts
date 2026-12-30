/**
 * the complete pass that an approval of fixes takes, held for the change.
 *
 * an Errand and a design unit without a delivery plan hold the Owner's choice as an additional complete pass, which every
 * later step and session reads from the store, so the approval stores no grant bound to its fix. A stack member holds no
 * such pass, and its approval keeps that grant.
 *
 * @module
 */
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";
import { readHeldAdditionalPass } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { currentApprovedDispositionNode } from "../core/advisory-records.js";
import type { ReviewResult } from "../core/review-result.js";
import { sameAdditionalPassBasis, type HeldAdditionalPassBasis } from "../policy/review-additional-pass.js";
import type { ReviewPolicyCommandRequest } from "../policy/review-policy-driver.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";
import { answeredPassHold, type NativeExtraPassInput } from "./native-extra-pass.js";
import type { RespondCommandDependencies, RespondRequest } from "./respond-command.js";

type Approval = Extract<RespondRequest, { dispositions: unknown }>;
/** the pass an approval takes: its approver, the count it exhausts and the pass it names next */
type TakenPass = NonNullable<Approval["conditionalNextPassAuthorization"]>;

/** record the pass a look's answer takes for its change; nothing where the change holds none */
export type ReadAnsweredPassHold = (result: ReviewResult, target: ReviewPolicyCommandRequest["target"], pass: TakenPass) =>
  Promise<(() => Promise<void>) | undefined>;

/** bind the hold to the selected checkout and its stored decisions */
export function answeredPassHoldReader(input: ReviewInvocationInput, facts: NativeExtraPassInput["facts"] | undefined): ReadAnsweredPassHold {
  return async ({ repositoryId, producerId, target, admission }, policyTarget, { authorizedBy, exhaustedPassCount, nextPass }) =>
    facts === undefined ? undefined : answeredPassHold(input, { facts, repositoryId, lane: "standard", policyTarget, actor: authorizedBy,
      subject: { lineage: admission.lineage, headSha: target.headSha, subjectDigest: target.targetId },
      completedPasses: exhaustedPassCount, nextLogicalPass: nextPass }, producerId);
}

/** whether a pass the Owner took before this look's ask is still owed; the ask's own reply recovers the offer it answered */
export async function readPassHeldBefore({ store, workItem: owner }: ReviewInvocationInput & ReviewInvocationContext, result: ReviewResult):
Promise<{ passHeld?: true }> {
  const held = owner === undefined ? undefined : await readHeldAdditionalPass({ store, owner, repositoryId: result.repositoryId });
  const basis = held?.value.choice.basis;
  return basis === undefined || (basis.kind === "producer" && basis.producerId === result.producerId) ? {} : { passHeld: true };
}

/** whether the Owner's choice of a pass after this look or stop is stored for the change, spent or not */
export async function isPassChoiceStored({ store, owner, repositoryId }: { store: Store; owner: OwnerIdentity; repositoryId: string },
  basis: HeldAdditionalPassBasis | undefined): Promise<boolean> {
  const listing = await createReviewDecisionPort(store, owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  return listing.records.some(({ value: { choice } }) => choice.kind === "held-additional-pass" && choice.repositoryId === repositoryId
    && sameAdditionalPassBasis(choice.basis, basis));
}

const LATE_HELD_PASS_REMEDY = "This approval is pending without an additional complete pass. Send the first answer again to finish the "
  + "approval, then make its fixes. Choose the extra pass at the next review or landing question.";

/** read the refusal when a replay would add a held pass to a pending approval */
export async function readLateHeldPassRemedy(request: Approval, result: ReviewResult,
  dependencies: Pick<RespondCommandDependencies, "dispositionStore" | "readAnsweredPassHold">):
Promise<string | undefined> {
  const pass = request.conditionalNextPassAuthorization;
  if (pass === undefined || dependencies.readAnsweredPassHold === undefined) return undefined;
  const record = await dependencies.dispositionStore.readDispositionRecord(result.producerId);
  if (record === null || record.currentDispositionSetId !== request.dispositions.dispositionSet.dispositionSetId) return undefined;
  const node = currentApprovedDispositionNode(record);
  if (node.policyProjectionPending !== true || node.heldPassPending === true) return undefined;
  return await dependencies.readAnsweredPassHold(result, request.policyRequest.target, pass) === undefined
    ? undefined : LATE_HELD_PASS_REMEDY;
}

/**
 * read the refusal of a pass taken without a grant, which only a change that holds one can store and only within the limit.
 *
 * the limit counts complete passes alone, while the pass names the count of every read before it, fix checks included.
 */
export async function readUngrantedPassRemedy(request: Approval, result: ReviewResult, completePasses: number,
  dependencies: Pick<RespondCommandDependencies, "readConfiguredLanePolicy" | "readAnsweredPassHold">): Promise<string | undefined> {
  const { conditionalNextPassAuthorization: pass, policyRequest: { ceilingOverride, lane, target } } = request;
  if (pass === undefined || ceilingOverride !== undefined) return undefined;
  const { maxPasses } = await dependencies.readConfiguredLanePolicy(lane);
  const { exhaustedPassCount, nextPass } = pass;
  if (completePasses >= maxPasses) {
    return `Another complete review is past the limit of ${maxPasses}, which the approval has to grant. Send it again with `
      + `policyRequest.ceilingOverride set to ${JSON.stringify({ target, lane, exhaustedPassCount, nextPass })}.`;
  }
  return await dependencies.readAnsweredPassHold?.(result, target, pass) === undefined
    ? "This change cannot store another complete review chosen within the limit. Send the approval again without "
      + "conditionalNextPassAuthorization, then ask for complete coverage when you start the next review." : undefined;
}

/**
 * settle an approval, holding for the change the complete pass it takes.
 *
 * @param request - The approval, with the Owner's choice of the pass where it takes one.
 * @param result - The look the approval answers.
 * @param read - Reads whether this change holds such a pass, and how it is recorded.
 * @param settle - Settles the approval, holding the pass before releasing its fixes.
 */
export async function settleHoldingPass<Settled>(request: Approval, result: ReviewResult,
  read: ReadAnsweredPassHold | undefined, settle: (approval: Approval, hold?: () => Promise<void>) => Promise<Settled>): Promise<Settled> {
  const { conditionalNextPassAuthorization: pass, ...approval } = request;
  const hold = pass === undefined ? undefined : await read?.(result, request.policyRequest.target, pass);
  if (hold === undefined) return settle(request);
  const { ceilingOverride, ...policyRequest } = request.policyRequest;
  void ceilingOverride;
  return settle({ ...approval, policyRequest }, hold);
}
