/**
 * what `arc review pre-publication` prints for a design unit reviewed on its own branch.
 *
 * it answers in the vocabulary an Errand's `arc review resolve` answers its act in: `closure-open / finish-review`
 * while review at this head is not closed, and `act-ready` once it is, with the act as the next action. The stored
 * boundary's locus, reservation and readiness binding are carried as the vehicle's facts; publishing a design unit
 * before its push is the vehicle's own act, `act-ready / publish`.
 *
 * @module
 */
import { z } from "zod";
import { SingletonPublicationBoundarySchema } from "../../../lib/store/kinds/review/integration-boundary/singleton.js";
import { VerificationTaskProjectionSchema } from "../../../lib/work-unit/verification-task.js";
import { ReviewCommandDiagnosticSchema } from "../core/review-command-diagnostic.js";
import { ReviewContinuationSchema, reviewContinuation, type ReviewContinuation } from "../core/review-continuation.js";
import { ReviewClosureSchema } from "../review-closure-schema.js";
import { SpineRemedySchema } from "../../integration/spine-refusal.js";
import { ReviewResolveEnvelopeSchema } from "./review-policy-driver.js";
import { LandingReadsSchema } from "../runtime/landing-reads.js";

const [pending, ready, claimed] = SingletonPublicationBoundarySchema.options;
const ResultFields = {
  policy: ReviewResolveEnvelopeSchema.nullable(),
  closure: ReviewClosureSchema,
  diagnostics: z.array(ReviewCommandDiagnosticSchema).optional(),
};
const PublicationFields = { ...ResultFields, policy: z.null(), verificationTask: VerificationTaskProjectionSchema,
  /** the marks and both reads' results the publication ask shows, null where no launch reached the unit */
  landingReads: LandingReadsSchema.nullable() };

export const SingletonPrePublicationResultSchema = z.union([
  pending.omit({ nextAction: true }).extend({ ...ResultFields,
    state: z.literal("closure-open"), nextAction: z.literal("finish-review"), continuation: ReviewContinuationSchema,
    retry: ReviewContinuationSchema.optional()
      .describe("The re-entry to run once the continuation's own step is done, where the continuation is not that re-entry") }),
  ready.omit({ nextAction: true }).extend({ ...PublicationFields,
    state: z.literal("act-ready"), nextAction: z.literal("publish"), continuation: ReviewContinuationSchema }),
  claimed.omit({ nextAction: true }).extend({ ...PublicationFields,
    state: z.literal("act-ready"), nextAction: z.literal("push"), continuation: SpineRemedySchema }),
]);
export type SingletonPrePublicationResult = z.infer<typeof SingletonPrePublicationResultSchema>;

const RESUME_LIFETIME = "It replays this call's self-review, change-set and lane judgments; compose fresh ones once they no "
  + "longer describe the change.";

/** the stored boundary's facts a composed result spreads, enough to name its re-entry */
const ComposedBoundarySchema = z.looseObject({
  locus: z.enum(["review-pending", "publication-ready", "publication-claimed"]),
  workUnit: z.string().min(1),
  nextAction: z.looseObject({ command: z.string().min(1), interactionText: z.string().min(1) }),
});
type ComposedBoundary = z.infer<typeof ComposedBoundarySchema>;

/** the re-entry the stored boundary names, as argv with its replay token */
function reentry({ workUnit, nextAction }: ComposedBoundary): ReviewContinuation {
  const argv = nextAction.command.split(" ");
  const token = argv[5];
  if (argv.length !== 6 || argv.slice(0, 5).join(" ") !== `arc review pre-publication ${workUnit} --resume` || token === undefined) {
    throw new Error("The pending boundary's re-entry is not a pre-publication replay.");
  }
  return reviewContinuation({ invariant: nextAction.interactionText.replace(/, then re-enter\.$/u, "."),
    correction: "Then re-enter pre-publication", argv, reference: { value: token, lifetime: RESUME_LIFETIME } });
}

/**
 * print a composed singleton result in the shared vocabulary, carrying the stored boundary as the vehicle's facts.
 *
 * a refusal carries no boundary and prints as composed.
 */
export function projectSingletonPrePublicationResult(envelope: object): object {
  const composed = ComposedBoundarySchema.safeParse(envelope);
  if (!composed.success) return envelope;
  const { nextAction: stored, ...facts } = composed.data;
  void stored;
  // a read or launch the head still owes, and an act that records a returned criteria read, each name their own input
  const carried = ReviewContinuationSchema.safeParse(composed.data.continuation);
  if (composed.data.locus === "review-pending") {
    const back = reentry(composed.data);
    return SingletonPrePublicationResultSchema.parse({ ...facts, state: "closure-open", nextAction: "finish-review",
      ...(carried.success ? { continuation: carried.data, retry: back } : { continuation: back }) });
  }
  if (composed.data.locus === "publication-ready") {
    return SingletonPrePublicationResultSchema.parse({ ...facts, state: "act-ready", nextAction: "publish",
      continuation: carried.success ? carried.data : reviewContinuation({ invariant: "Review is closed for publication at this head.",
        correction: "Publish the design unit", argv: ["arc", "publish", composed.data.workUnit, "--json"] }) });
  }
  return SingletonPrePublicationResultSchema.parse({ ...facts, state: "act-ready", nextAction: "push" });
}
