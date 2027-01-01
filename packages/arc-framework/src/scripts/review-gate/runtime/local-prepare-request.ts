/** JSON inputs for preparing a local review */
import { z } from "zod";
import { AutonomyGenerationShape } from "../core/run-fields.js";
import { GitObjectIdSchema, ReviewIdentifierSchema } from "../core/gate-contract-v2-schema.js";
import { LocalReviewCoverageAdmissionSchema } from "../core/local-review-coverage.js";
import { ReviewLaunchRequestSchema } from "../core/review-launch-command-schema.js";
import { LocalReviewRoutingInputSchema } from "../policy/routing-schema.js";
import { ReviewLaneJudgmentSchema } from "../policy/review-policy-driver.js";
import { StandardDeliveryLocalReviewAdmissionSchema, type DeliveryLocalReviewAdmission } from "../policy/delivery-local-review-admission.js";
import type { LocalLaunchReplay } from "./local-launch-admission.js";

export const LocalPrepareRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  ...AutonomyGenerationShape,
  evaluatorIdentity: ReviewIdentifierSchema,
  routingFacts: LocalReviewRoutingInputSchema,
  launch: ReviewLaunchRequestSchema.optional(),
  launchId: z.uuid().optional(),
  localCodeReaderUnavailable: z.literal(true).optional(),
  retryOfLaunchId: z.uuid().optional(),
  freshnessMs: z.number().int().positive().optional(),
  /** exact head of the delivery member to review, or omit it to review the work-unit branch */
  memberHeadObjectId: GitObjectIdSchema.optional(),
  /** exact standard-lane admission returned by delivery-member status */
  deliveryAdmission: StandardDeliveryLocalReviewAdmissionSchema.optional(),
  /** caller-held bounded judgment for a non-delivery standard-lane admission */
  policyJudgment: ReviewLaneJudgmentSchema.optional(),
  /** exact source-neutral coverage selected for a non-delivery local operation */
  coverageAdmission: LocalReviewCoverageAdmissionSchema.optional(),
}).superRefine((request, context) => {
  const launchScope = request.launch?.scope;
  const laneScope = request.policyJudgment?.scopeMode;
  if (launchScope !== undefined && laneScope !== undefined && launchScope !== laneScope) {
    context.addIssue({ code: "custom", path: ["policyJudgment", "scopeMode"],
      message: "Use the same scope for the launch and lane judgment, or leave out the lane scope." });
  }
  if (request.retryOfLaunchId !== undefined && (request.launch === undefined || request.launchId !== undefined)) {
    context.addIssue({ code: "custom", path: ["retryOfLaunchId"], message: "A replacement requires a new launch and the failed launch ID." });
  }
  if ((request.launch !== undefined || request.launchId !== undefined) && request.deliveryAdmission !== undefined) {
    context.addIssue({ code: "custom", path: ["launch"], message: "A delivery-member review uses its own admission." });
  }
  if (request.memberHeadObjectId !== undefined && request.deliveryAdmission === undefined) {
    context.addIssue({
      code: "custom",
      path: ["memberHeadObjectId"],
      message: "a member selector requires the exact delivery admission",
    });
  }
  if (request.memberHeadObjectId !== undefined
    && request.deliveryAdmission !== undefined
    && request.memberHeadObjectId !== request.deliveryAdmission.vehicle.head) {
    context.addIssue({
      code: "custom",
      path: ["memberHeadObjectId"],
      message: "member selector must match the exact delivery admission",
    });
  }
  if (request.deliveryAdmission !== undefined && request.policyJudgment !== undefined) {
    context.addIssue({
      code: "custom",
      path: ["policyJudgment"],
      message: "delivery admission already carries the exact standard-lane judgment",
    });
  }
  if (request.deliveryAdmission !== undefined && request.coverageAdmission !== undefined) {
    context.addIssue({
      code: "custom",
      path: ["coverageAdmission"],
      message: "delivery admission already carries the exact local review coverage",
    });
  }
}).overwrite(request => {
  const scopeMode = request.launch?.scope;
  return {
    ...request,
    ...(scopeMode === undefined ? {} : { policyJudgment: { ...request.policyJudgment, scopeMode } }),
    ...(request.launch?.localCodeReaderUnavailable === true ? { localCodeReaderUnavailable: true as const } : {}),
  };
});
/** pending preparation can replay the delivery admission read from operation state */
export type LocalPrepareRequest = Omit<z.infer<typeof LocalPrepareRequestSchema>, "deliveryAdmission"> & {
  deliveryAdmission?: DeliveryLocalReviewAdmission;
  launchReplay?: LocalLaunchReplay;
};
