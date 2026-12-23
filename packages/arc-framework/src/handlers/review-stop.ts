/** record an accepted review stop through the shared review command boundary */
import { executeReviewHandler, defaultReviewHandlerBoundary, requireReviewRepository, type ReviewHandlerBoundary } from "./review-handler.js";
import { ReviewCommandReads } from "../scripts/review-gate/runtime/command-reads.js";
import { createGitExec } from "../lib/io-context.js";
import type { GitExec } from "../lib/git/exec.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { ReviewStopRequestSchema } from "../scripts/review-gate/core/review-stop-command-schema.js";
import { continueAfterStop, ReviewStopCommandEnvelopeSchema } from "../scripts/review-gate/core/review-stop-continuation.js";
import type { ReviewInvocationOptions } from "../scripts/review-gate/runtime/invocation.js";
import { executeReviewStop } from "../scripts/review-gate/runtime/review-stop-command.js";
import { ReviewStopOfferError } from "../scripts/review-gate/core/review-stop-offer-reference.js";

/** emit one proposed or recorded stop for the owning checkout */
export async function handleReviewStop(source: string, overrides: Partial<ReviewHandlerBoundary> = {},
  context?: InteractionContext, invocation: ReviewInvocationOptions & { exec?: GitExec } = {}): Promise<void> {
  const exec = invocation.exec ?? createGitExec(context?.subprocess);
  const commandReads = context?.reviewReads ?? new ReviewCommandReads(exec);
  await executeReviewHandler({ commandReads, mode: "review-stop", source, requestSchema: ReviewStopRequestSchema,
    resultSchema: ReviewStopCommandEnvelopeSchema, continueWith: continueAfterStop,
    dependencies: { ...defaultReviewHandlerBoundary(), ...overrides },
    checkRepository: root => requireReviewRepository(exec, root),
    remedyFor: error => error instanceof ReviewStopOfferError ? error.remedy : undefined,
    execute: (request, cwd) => executeReviewStop(ReviewStopRequestSchema.parse(request), { ...invocation, commandReads, cwd, exec }) });
}
