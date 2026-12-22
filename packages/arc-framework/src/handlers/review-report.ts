/** the findings-report command at the review JSON command boundary */
import { ReviewReportEnvelopeSchema, ReviewReportRequestSchema } from "../scripts/review-gate/core/review-report-command-schema.js";
import { composeReviewReport } from "../scripts/review-gate/runtime/review-report-command.js";
import { defaultReviewHandlerBoundary, executeReviewHandler, type ReviewHandlerBoundary } from "./review-handler.js";

/** validate one judged finding set and emit its report as one JSON envelope */
export async function handleReviewReport(source: string, overrides: Partial<ReviewHandlerBoundary> = {}): Promise<void> {
  await executeReviewHandler({ mode: "review-report", source,
    requestSchema: ReviewReportRequestSchema, resultSchema: ReviewReportEnvelopeSchema,
    dependencies: { ...defaultReviewHandlerBoundary(), ...overrides },
    execute: request => Promise.resolve(composeReviewReport(ReviewReportRequestSchema.parse(request))),
  });
}
