/** Persisted frontline shapes and the facts needed to read them. */
import { z } from "zod";
import { SlugSchema } from "../../../kernel/schema/slug.js";
import { CanonicalDigestSchema } from "../../../kernel/schema/vocabulary.js";

/** The kind of work item a refusal names, where the work item is known. */
export type FrontlineReviewVehicle = "unit" | "Errand";

/** Stored frontline work needs a build that can carry it through its merge. */
export class FrontlineReviewWorkError extends Error {
  /**
   * @param findVehicle Looks up the vehicle of the work item the error was raised for, when the raiser knows the work
   * item but not its kind; a command's error boundary runs it once, before reporting.
   */
  constructor(public vehicle?: FrontlineReviewVehicle,
    private readonly findVehicle?: () => Promise<FrontlineReviewVehicle | undefined>) {
    super("This ARC version has no frontline review lane.");
    this.name = "FrontlineReviewWorkError";
  }

  /** Settle the vehicle from the raiser's lookup; a vehicle already set stands. */
  async completeVehicle(): Promise<void> {
    if (this.vehicle === undefined && this.findVehicle !== undefined) this.vehicle = await this.findVehicle();
  }

  get remedy(): { text: string } {
    const vehicle = this.vehicle ?? "unit";
    return {
      text: `This ${vehicle} has frontline review work, and this ARC version has no frontline lane. `
        + `Finish the ${vehicle}, through its merge, on an ARC version that has the lane.`,
    };
  }
}

/** Whether a saved policy request names the frontline lane, as its own lane or its ceiling override's. */
export function namesFrontlineLane(request: { lane: string; ceilingOverride?: { lane: string } } | undefined): boolean {
  return request?.lane === "frontline" || request?.ceilingOverride?.lane === "frontline";
}

/**
 * Whether a saved response request names review work this version cannot carry: the frontline lane, as its own lane or
 * its ceiling override's, or `coderabbit-cli` as an attempted or forced source. The live response parser refuses each.
 */
export function namesRetiredReviewWork(request: {
  lane: string; ceilingOverride?: { lane: string };
  attempts?: readonly { sourceId: string }[]; invocation?: { mode: string; sourceId?: string };
} | undefined): boolean {
  const { sourceId } = STORED_FRONTLINE_SOURCE_ELIGIBILITY;
  return namesFrontlineLane(request) || request?.invocation?.sourceId === sourceId
    || (request?.attempts ?? []).some(attempt => attempt.sourceId === sourceId);
}

export const StoredFrontlineDispositionBindingSchema = z.strictObject({
  operationId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u),
  sourceBindingId: CanonicalDigestSchema,
  outcomeDigest: CanonicalDigestSchema,
});

export const STORED_FRONTLINE_SOURCE_ELIGIBILITY = {
  sourceId: "coderabbit-cli",
  lanes: ["frontline"],
  scopes: ["whole-target"],
  requiresPullRequest: false,
} as const;

const StoredFrontlineOutcomeAdmissionSchema = z.strictObject({
  schemaVersion: z.literal(1),
  operationId: CanonicalDigestSchema,
  lineage: z.json(),
  target: z.json(),
  routing: z.json(),
  frontlineReview: z.object({ source: z.json() }).catchall(z.json()),
  logicalPass: z.int().positive(),
  retryGeneration: z.int().nonnegative(),
  maxPasses: z.int().positive(),
  policyVersion: CanonicalDigestSchema,
  requestedCoverage: z.literal("complete"),
});

/** Executable and portable admissions share the same stored producer coordinates. */
export const StoredFrontlineAdmissionSchema = StoredFrontlineOutcomeAdmissionSchema.extend({
  routing: z.looseObject({}),
  frontlineReview: z.looseObject({
    source: z.looseObject({ sourceId: z.string().min(1) }).nullable(),
  }),
});

/** Response coordinates with shared target and member schemas supplied by the reader. */
export const StoredFrontlineResponseBindingSchema = z.strictObject({
  candidate: z.strictObject({
    workUnit: SlugSchema,
    candidateId: CanonicalDigestSchema,
    target: z.looseObject({ kind: z.string() }),
  }),
  deliveryMember: z.looseObject({ workUnitId: z.string() }),
}).superRefine((binding, context) => {
  if (binding.candidate.workUnit !== binding.deliveryMember.workUnitId) {
    context.addIssue({
      code: "custom",
      path: ["deliveryMember", "workUnitId"],
      message: "must match the bound Candidate design unit",
    });
  }
  if (binding.candidate.target.kind !== "change-set") {
    context.addIssue({
      code: "custom",
      path: ["candidate", "target", "kind"],
      message: "must identify the root Candidate change set",
    });
  }
});

export const StoredFrontlineOutcomeBindingSchema = z.strictObject({
  admission: StoredFrontlineOutcomeAdmissionSchema,
  outcomeDigest: CanonicalDigestSchema,
  sourceBindingId: CanonicalDigestSchema,
  executableIdentity: z.strictObject({
    digest: CanonicalDigestSchema,
    qualifiedVersion: z.string(),
  }).nullable(),
  reason: z.object({
    class: z.string(),
    detail: z.string().trim().min(1).max(400).optional(),
  }).catchall(z.json()).nullable(),
  responseBinding: z.record(z.string(), z.json()).optional(),
});

const StoredFrontlineResolveSourceIdSchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u);
const StoredFrontlineResolveInvocationSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("inherit"), sourceId: StoredFrontlineResolveSourceIdSchema.optional() }),
  z.strictObject({ mode: z.literal("force"), sourceId: StoredFrontlineResolveSourceIdSchema.optional() }),
  z.strictObject({ mode: z.literal("skip") }),
]);

/** Saved resolver input, with shared coordinate and ceiling schemas supplied by the boundary. */
export const StoredFrontlineResolveRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  changeSet: z.unknown(),
  invocation: StoredFrontlineResolveInvocationSchema,
  policyJudgment: z.strictObject({ ceilingOverride: z.looseObject({}).optional() }).readonly().optional(),
  target: z.looseObject({ kind: z.string() }),
  vehicle: z.looseObject({ kind: z.literal("delivery-member") }).optional(),
}).superRefine((request, context) => {
  if ((request.target.kind === "delivery-member") !== (request.vehicle !== undefined)) {
    context.addIssue({
      code: "custom",
      path: ["vehicle"],
      message: "frontline delivery targets require one exact member vehicle",
    });
  }
});
