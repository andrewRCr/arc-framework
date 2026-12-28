/**
 * the complete pass past the ceiling that an approval of fixes takes, held for the change.
 *
 * an Errand and a design unit without a delivery plan hold the Owner's choice as an additional complete pass, which every
 * later step and session reads from the store, so the approval stores no grant bound to its fix. A stack member holds no
 * such pass, and its approval keeps that grant.
 *
 * @module
 */
import { readHeldAdditionalPass } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";
import { currentApprovedDispositionNode } from "../core/advisory-records.js";
import type { ReviewResult } from "../core/review-result.js";
import type { ReviewPolicyCommandRequest } from "../policy/review-policy-driver.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";
import { answeredPassHold, type NativeExtraPassInput } from "./native-extra-pass.js";
import { lateHeldPassRemedy } from "./response-report.js";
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

/** read the refusal when a replay would add a held pass to a pending approval */
export async function readLateHeldPassRemedy(request: Approval, result: ReviewResult,
  dependencies: Pick<RespondCommandDependencies, "dispositionStore" | "readAnsweredPassHold" | "readPublishedSingleton" | "readProposalHostedFacts">):
Promise<string | undefined> {
  const pass = request.conditionalNextPassAuthorization;
  if (pass === undefined || dependencies.readAnsweredPassHold === undefined) return undefined;
  const record = await dependencies.dispositionStore.readDispositionRecord(result.producerId);
  if (record === null || record.currentDispositionSetId !== request.dispositions.dispositionSet.dispositionSetId) return undefined;
  const node = currentApprovedDispositionNode(record);
  if (node.policyProjectionPending !== true || node.heldPassPending === true) return undefined;
  if (await dependencies.readAnsweredPassHold(result, request.policyRequest.target, pass) === undefined) return undefined;
  const published = request.policyRequest.target.pullRequest !== null || await dependencies.readPublishedSingleton?.(result) === true;
  const hosted = result.kind === "hosted" ? await dependencies.readProposalHostedFacts?.(result) : undefined;
  return lateHeldPassRemedy(result, published, hosted);
}

/**
 * settle an approval, holding for the change the pass past the ceiling it takes.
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
