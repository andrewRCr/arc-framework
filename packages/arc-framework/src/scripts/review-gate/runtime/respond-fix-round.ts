/**
 * the response's steps in a fix round, reached by the round's one reference.
 *
 * the reference names the approval; the approved disposition record it wrote holds the rest of the request, so the
 * caller adds only the judgment the step asks for, the verified fix's check result. A round that has ended, or one
 * whose fix is not yet checked at a moved head, refuses with the command that continues.
 *
 * @module
 */
import { z } from "zod";
import { AutonomyGenerationShape } from "../core/run-fields.js";
import { sameOwner } from "../../../lib/store/identity.js";
import { spineRemedy } from "../../integration/spine-refusal.js";
import { currentApprovedDispositionNode, type ApprovedDispositionRecord } from "../core/advisory-records.js";
import { fixCheckCommand } from "../core/fix-not-performed-envelope.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import { fixHeadEntry, parseReviewFixRound, ReviewFixRoundError, ReviewFixRoundReferenceSchema }
  from "../core/review-fix-round.js";
import type { ReviewResult } from "../core/review-result.js";
import { readLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import type { RespondCommandDependencies } from "./respond-command.js";
import { resolveReviewSourceInvocation } from "./source-invocation.js";

const RESPOND_ARGV = ["arc", "review", "respond", "-"] as const;
const RESOLVE_ARGV = ["arc", "review", "resolve", "-"] as const;
const LAUNCH_ARGV = ["arc", "review", "launch", "-"] as const;

export const RespondFixRoundRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  ...AutonomyGenerationShape,
  fixRound: ReviewFixRoundReferenceSchema,
  verifiedFix: z.strictObject({
    checkResult: z.unknown().describe("The JSON of arc check new-head at the committed fix head."),
  }).optional(),
  localCodeReaderUnavailable: z.literal(true).optional()
    .describe("Set where the local reader the fixes' read was approved with can no longer run; the decision returns to the Owner."),
});
export type RespondFixRoundRequest = z.infer<typeof RespondFixRoundRequestSchema>;

/** select the reference form before the source-bound request forms parse */
export function namesFixRound(request: unknown): boolean {
  return typeof request === "object" && request !== null && "fixRound" in request && !("source" in request);
}

/** the code source the round's approval answered */
export function fixRoundSource(request: RespondFixRoundRequest) {
  const { code, codeSource, ...round } = parseReviewFixRound(request.fixRound);
  // the reader can be lost after the approval too
  const localCodeReaderUnavailable = request.localCodeReaderUnavailable ?? round.localCodeReaderUnavailable;
  if (code !== undefined) return code.source;
  throw new ReviewFixRoundError("This fix round releases only criteria fixes, which the response does not record. "
    + "Commit the fixes and launch the bounded criteria read with the same fixRound and the author's marks.", spineRemedy(
    "A criteria fix round continues through its launch.",
    "Commit the fixes, then launch the bounded criteria read adding sizedAt and the author's marks", LAUNCH_ARGV,
    { schemaVersion: 1, purpose: "follow-up", fixRound: request.fixRound, ...(codeSource === undefined ? {} : { codeSource }),
      ...(localCodeReaderUnavailable === undefined ? {} : { localCodeReaderUnavailable }) }));
}

/**
 * refuse a round outside its owner's checkout, where its approval's records and fix head are not this checkout's.
 *
 * @returns the reason the round is not this checkout's, or nothing where it is
 */
async function foreignFixRound(fixRound: string, options: ReviewInvocationInput): Promise<string | undefined> {
  const round = parseReviewFixRound(fixRound);
  const input = { ...options, ...resolveReviewInvocation(options) };
  const [live, repositoryId] = await Promise.all([readLocalReviewLiveContext(input), input.projectId()]);
  const owner = live.workItem;
  if (owner !== undefined && sameOwner(owner, round.owner) && repositoryId === round.repositoryId) return undefined;
  const named = (identity: NonNullable<typeof owner>) => `${identity.name} (${"uid" in identity ? identity.uid ?? "" : identity.type})`;
  const here = owner === undefined ? "no work item" : named(owner);
  return `The fix round belongs to ${named(round.owner)} in project `
    + `${round.repositoryId}, and this checkout belongs to ${here} in project ${repositoryId}.`;
}

/** select the approval's own invocation for a round this checkout owns */
export async function selectFixRoundInvocation(request: RespondFixRoundRequest, options: ReviewInvocationInput):
Promise<ReviewInvocationInput> {
  const foreign = await foreignFixRound(request.fixRound, options);
  if (foreign !== undefined) {
    throw new ReviewFixRoundError(`${foreign} Run the same response in the owner's checkout.`, spineRemedy(
      "A fix round continues in its owner's checkout.", "In that checkout, run the same response", RESPOND_ARGV, request));
  }
  const source = fixRoundSource(request);
  const reference = source.kind === "hosted" ? source.attemptRef : source.receiptRef;
  return (await resolveReviewSourceInvocation(options, reference, source.kind)).invocation;
}

interface RoundSource { operationId: string; result: ReviewResult; target: ReviewTarget }
type Node = ReturnType<typeof currentApprovedDispositionNode>;

function endedRound(reason: string, entry: unknown): ReviewFixRoundError {
  return new ReviewFixRoundError(`This fix round has ended: ${reason}. Resolve the lane for its next step.`,
    spineRemedy("A fix round ends once its next look or stop records it.", "Resolve the lane", RESOLVE_ARGV, entry));
}

function approvedNode(record: ApprovedDispositionRecord | null, dispositionSetId: string, operationId: string):
{ record: ApprovedDispositionRecord; node: Node } {
  const node = record?.approvedDispositionLineage.find(entry =>
    entry.approvedDisposition.dispositionSet.dispositionSetId === dispositionSetId);
  if (record !== null && node !== undefined) return { record, node };
  throw new ReviewFixRoundError(`Review operation ${operationId} records no approval of set ${dispositionSetId}. `
    + "Supply the fixRound the approving response printed, unchanged.");
}

async function requireLiveRound(record: ApprovedDispositionRecord, node: Node, source: RoundSource,
  dependencies: RespondCommandDependencies): Promise<void> {
  const { dispositionSetId } = node.approvedDisposition.dispositionSet;
  const fixHead = (node.singletonFixResponse ?? node.errandFixResponse)?.newTarget.headSha;
  const policyRequest = node.responsePolicyRequest;
  const entry = fixHead === undefined ? policyRequest : fixHeadEntry(policyRequest, fixHead);
  if (record.currentDispositionSetId !== dispositionSetId) {
    throw endedRound(`approved set ${dispositionSetId} was superseded by ${record.currentDispositionSetId}`, entry);
  }
  if (await dependencies.isCodeFixWithdrawn?.(source.result, node.approvedDisposition.dispositionSet) === true) {
    throw endedRound(`the Owner's accepted stop withdrew approved set ${dispositionSetId}`, entry);
  }
  if (fixHead !== undefined && await dependencies.readLaunchedAt?.(source.result, fixHead) === true) {
    throw endedRound(`the next look launched at fix head ${fixHead}`, entry);
  }
}

/** a round without a check is only a replay of its release, which a moved head no longer is */
async function requireUnmovedApproval(request: RespondFixRoundRequest, source: RoundSource,
  dependencies: RespondCommandDependencies): Promise<void> {
  const confirmation = await dependencies.confirmTarget(source.target);
  if (confirmation.state !== "stale-target") return;
  const approvedHead = source.target.headSha;
  const check = fixCheckCommand(approvedHead);
  throw new ReviewFixRoundError(`The checkout moved from ${approvedHead} to ${confirmation.currentTarget.headSha} since the `
    + `approval, and the fix round carries no verified fix. At the committed fix head, run \`${check}\` and retry with its `
    + "JSON as verifiedFix.checkResult.", spineRemedy("A fix round's verified fix is checked at its committed head.",
    `Run \`${check}\`, then submit the round adding its JSON as verifiedFix.checkResult`, RESPOND_ARGV,
    { schemaVersion: 1, fixRound: request.fixRound }));
}

/**
 * the approved request the round's record holds, with the caller's check result.
 *
 * the approval's own policy request carries any ceiling override, whose conditional authorization the approver gave.
 */
export async function expandFixRound(request: RespondFixRoundRequest, source: RoundSource,
  dependencies: RespondCommandDependencies): Promise<unknown> {
  const { code } = parseReviewFixRound(request.fixRound);
  if (code === undefined) return fixRoundSource(request);
  const { record, node } = approvedNode(await dependencies.dispositionStore.readDispositionRecord(source.operationId),
    code.dispositionSetId, source.operationId);
  await requireLiveRound(record, node, source, dependencies);
  if (request.verifiedFix === undefined) await requireUnmovedApproval(request, source, dependencies);
  const policyRequest = node.responsePolicyRequest;
  const override = policyRequest.ceilingOverride;
  return { schemaVersion: 1, source: code.source, dispositions: node.approvedDisposition, policyRequest,
    ...(node.advisoryFixTags === undefined ? {} : { tags: node.advisoryFixTags }),
    ...(override === undefined ? {} : { conditionalNextPassAuthorization: {
      authorizedBy: node.approvedDisposition.approval.approvedBy,
      exhaustedPassCount: override.exhaustedPassCount, nextPass: override.nextPass } }),
    ...(request.verifiedFix === undefined ? {} : { verifiedFix: request.verifiedFix }) };
}
