import { expect, it } from "vitest";
import { ReviewOutcomeSchema } from "../../../../../../../src/lib/store/kinds/review/outcome/schema.js";
import { reviewLaunchRequestId, reviewOutcomeLaunchRequestId } from "../../../../../../../src/lib/store/kinds/review/launch/request-id.js";
import { hostedOutcome } from "../../../../../../fixtures/review-outcome.js";

it("reproduces a hosted launch request ID from the durable outcome independently of the receipt handle", () => {
  const first = ReviewOutcomeSchema.parse(hostedOutcome());
  const redo = ReviewOutcomeSchema.parse(hostedOutcome({ logicalPass: 2 }));
  if (first.hosted === undefined || redo.hosted === undefined) throw new Error("Expected hosted admissions");
  const id = reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: redo.hosted.admission.admissionId,
    logicalPass: redo.logicalPass, retryGeneration: 0 });
  expect(id).not.toBe(redo.hosted.admission.admissionId);
  expect(reviewOutcomeLaunchRequestId(redo)).toBe(id);
  expect(reviewOutcomeLaunchRequestId(first)).not.toBe(id);
});
