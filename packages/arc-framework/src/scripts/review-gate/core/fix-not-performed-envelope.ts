/** Recovery payload for an approved fix that lacks exact performed-response evidence. */

import { z } from "zod";

import { CandidateVerificationApplicabilitySchema } from
  "../../../lib/work-unit/candidate-evidence.js";
import {
  ReviewCanonicalDigestSchema,
  ReviewIdentifierSchema,
} from "./gate-contract-v2-schema.js";

/** The remedy for a settlement whose approved fix has no recorded verified response yet. */
export const FIX_NOT_PERFORMED_INTERACTION_TEXT = "Complete the approved fix, submit its verifiedFix response with "
  + "the approved verification scope, then retry the exact settlement request.";

/** name the check request that selects checks over the full approved fix range */
export function fixCheckCommand(approvedHead: string): string {
  return `arc check new-head --from ${approvedHead} --json`;
}

/** resume settlement after completing the approved set and checking its committed head */
export function checkedFixNotPerformedText(approvedHead: string): string {
  return "The approved fix set has no performed response. Complete and commit the whole set. "
    + `Run ${fixCheckCommand(approvedHead)} at the fix head, submit the JSON as verifiedFix.checkResult, `
    + "then retry the exact settlement request.";
}

export const FixNotPerformedPayloadSchema = z.strictObject({
  operationId: ReviewIdentifierSchema,
  dispositionSetId: ReviewCanonicalDigestSchema,
  approvedVerification: CandidateVerificationApplicabilitySchema.optional(),
  interactionText: z.string().trim().min(1),
});
