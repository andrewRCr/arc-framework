/** Immutable envelopes for review choices outside Candidate selections. */
import { z } from "zod";
import { HeldAdditionalPassBasisSchema, ReviewPolicyTargetSchema } from "../../../../../scripts/review-gate/policy/review-additional-pass.js";
import { LaneSubjectLineageSchema } from "../../../../../scripts/review-gate/core/lane-admission.js";
import { GitObjectIdSchema, ReviewCanonicalDigestSchema, ReviewIdentifierSchema } from
  "../../../../../scripts/review-gate/core/gate-contract-v2-schema.js";
import { CompletedReviewPassCountSchema } from "../../../../../scripts/review-gate/core/review-pass.js";
import { AcceptedStopChoiceSchema } from "./accepted-stop-schema.js";
import { OwnerIdentitySchema } from "../../../identity.js";

const HeldAdditionalPassChoiceSchema = z.strictObject({
  kind: z.literal("held-additional-pass"),
  owner: OwnerIdentitySchema.refine(owner => owner.type === "work-item" && owner.uid !== undefined),
  repositoryId: ReviewIdentifierSchema,
  vehicle: z.enum(["singleton", "errand"]),
  generation: z.int().positive(),
  completedPasses: CompletedReviewPassCountSchema,
  basis: HeldAdditionalPassBasisSchema,
});

const OrdinaryTargetBindingSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("call-target") }),
  ReviewPolicyTargetSchema.unwrap().pick({ repository: true, pullRequest: true }).extend({ kind: z.literal("policy-target") }),
]);

const ExtraPassPreconditionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("ceiling"), targetBinding: OrdinaryTargetBindingSchema }),
  z.strictObject({ kind: z.literal("additional"), precedingProducerId: ReviewIdentifierSchema, targetBinding: OrdinaryTargetBindingSchema }),
  z.strictObject({ kind: z.literal("approved-fix"), repositoryId: ReviewIdentifierSchema,
    producerId: ReviewIdentifierSchema, dispositionSetId: ReviewCanonicalDigestSchema,
    originatingHeadSha: GitObjectIdSchema, exhaustedPassCount: CompletedReviewPassCountSchema }),
]);
const DecisionChoiceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("extra-pass"), passCount: CompletedReviewPassCountSchema.max(Number.MAX_SAFE_INTEGER - 1),
    precondition: ExtraPassPreconditionSchema }),
  z.strictObject({ kind: z.literal("terminus") }),
  AcceptedStopChoiceSchema,
  HeldAdditionalPassChoiceSchema,
  z.strictObject({ kind: z.literal("lane-skip") }),
  z.strictObject({ kind: z.literal("withdrawal"), decisionKey: ReviewCanonicalDigestSchema }),
  z.strictObject({ kind: z.literal("local-dispatch-cancelled"), operationId: ReviewIdentifierSchema,
    repositoryId: ReviewIdentifierSchema, requestId: ReviewCanonicalDigestSchema }),
  z.strictObject({ kind: z.literal("local-result-confirmed"), requestId: ReviewCanonicalDigestSchema,
    outcomeKey: ReviewIdentifierSchema }),
]);

const ReviewDecisionObjectSchema = z.strictObject({
  schemaVersion: z.literal(1),
  subject: z.strictObject({ lineage: LaneSubjectLineageSchema, headSha: GitObjectIdSchema.nullable(),
    subjectDigest: ReviewCanonicalDigestSchema.nullable() }),
  lane: z.enum(["frontline", "standard"]), choice: DecisionChoiceSchema,
  decidedBy: ReviewIdentifierSchema.nullable(), decidedAt: z.iso.datetime({ offset: true }).nullable(),
  basis: z.strictObject({ passCount: CompletedReviewPassCountSchema }).nullable(),
});
export type ReviewDecision = z.infer<typeof ReviewDecisionObjectSchema>;
const acceptedStopBasisMessage = "an accepted stop binds its exact head, pair, author and pass-count basis";
export const AcceptedStopDecisionSchema = ReviewDecisionObjectSchema.extend({
  lane: z.literal("standard"),
  subject: z.strictObject({
    lineage: z.strictObject({ kind: z.literal("head-bound"), vehicleKind: AcceptedStopChoiceSchema.shape.offer.shape.vehicle,
      vehicleIdentity: ReviewIdentifierSchema, headSha: GitObjectIdSchema }),
    headSha: GitObjectIdSchema, subjectDigest: z.null(),
  }),
  basis: ReviewDecisionObjectSchema.shape.basis.unwrap(),
  decidedBy: ReviewIdentifierSchema,
  decidedAt: ReviewDecisionObjectSchema.shape.decidedAt.unwrap(),
  choice: AcceptedStopChoiceSchema,
}).refine(value => bindsAcceptedStop(value, value.choice), acceptedStopBasisMessage);
export const ReviewDecisionSchema = ReviewDecisionObjectSchema.superRefine((value, context) => {
  const fail = (message: string) => { context.addIssue({ code: "custom", message }); };
  const choice = value.choice;
  if (choice.kind === "accepted-stop") {
    if (!bindsAcceptedStop(value, choice)) fail(acceptedStopBasisMessage);
    return;
  }
  if (choice.kind === "held-additional-pass" && (value.lane !== "standard" || value.decidedAt === null
    || value.decidedBy === null || value.subject.headSha === null || value.subject.subjectDigest !== null
    || value.subject.lineage.kind !== "head-bound" || value.subject.lineage.headSha !== value.subject.headSha
    || value.subject.lineage.vehicleKind !== choice.vehicle || choice.owner.type !== "work-item"
    || value.subject.lineage.vehicleIdentity !== choice.owner.uid)) {
    fail("a held additional pass binds the change's owner and the head of the Owner's choice");
  }
  if ((choice.kind === "terminus") !== (value.basis !== null)) fail("only a terminus carries a pass-count basis");
  if (choice.kind === "terminus" && (value.lane !== "standard"
    || (value.subject.lineage.kind === "candidate" && value.subject.headSha !== null))) {
    fail("a terminus binds the standard lane and a Candidate terminus carries no head");
  }
  if (choice.kind === "lane-skip" && value.lane !== "frontline") fail("only the frontline lane can be skipped");
  checkLocalCancellation(value, fail);
  if (choice.kind === "local-result-confirmed" && (value.lane !== "standard" || value.subject.headSha === null
    || value.subject.lineage.kind === "delivery-member" || value.decidedBy !== null || value.decidedAt === null
    || value.subject.subjectDigest !== null)) fail("a local result confirmation binds an observed ordinary review head");
  if (choice.kind === "extra-pass") checkExtraPassBasis(value, choice, fail);
});

function checkExtraPassBasis(value: ReviewDecision, choice: Extract<ReviewDecision["choice"], { kind: "extra-pass" }>,
  fail: (message: string) => void): void {
  const precondition = choice.precondition;
  if (precondition.kind === "additional" && value.lane !== "standard") fail("an additional pass belongs to the standard lane");
  if (precondition.kind === "approved-fix" && (value.decidedBy === null
    || value.subject.headSha !== precondition.originatingHeadSha || value.subject.subjectDigest !== null
    || choice.passCount !== precondition.exhaustedPassCount)) {
    fail("an approved-fix decision must retain its authorizer, originating head, and logical pass without a subject digest");
  }
}

/** whether the stop names this fix exactly once, so that its answers have one fix to belong to */
export function stopNamesFixOnce({ fixes, unaskedFixes = [] }: z.infer<typeof AcceptedStopChoiceSchema>["offer"], fixId: string): boolean {
  return [...fixes.flatMap(fix => fix.findingIds), ...unaskedFixes].filter(id => id === fixId).length === 1;
}

function bindsAcceptedStop(value: ReviewDecision, choice: z.infer<typeof AcceptedStopChoiceSchema>): boolean {
  const { lineage, headSha, subjectDigest } = value.subject;
  return value.lane === "standard" && value.decidedBy !== null && value.decidedAt !== null
    && lineage.kind === "head-bound" && lineage.vehicleKind === choice.offer.vehicle
    && lineage.headSha === headSha && headSha === choice.offer.pair.headSha && subjectDigest === null
    && choice.pair.headSha === headSha && choice.pair.diffBaseSha === choice.offer.pair.diffBaseSha
    && value.basis?.passCount === choice.offer.passCount
    && (choice.postPublicationFixes?.every(answer => stopNamesFixOnce(choice.offer, answer.fixId)) ?? true);
}

function checkLocalCancellation(value: ReviewDecision, fail: (message: string) => void): void {
  if (value.choice.kind !== "local-dispatch-cancelled") return;
  const { lineage, headSha, subjectDigest } = value.subject;
  if (value.lane !== "standard" || value.decidedBy !== null || value.decidedAt === null
    || headSha === null || subjectDigest !== null || lineage.kind === "delivery-member"
    || (lineage.kind === "head-bound" && lineage.headSha !== headSha)) {
    fail("a local cancellation binds the ordinary standard review admission at its exact head");
  }
}
