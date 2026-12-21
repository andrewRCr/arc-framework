/** bind review inputs through the shared review command boundary */
import { ReviewLaunchEnvelopeSchema, ReviewLaunchRequestSchema } from "../scripts/review-gate/core/review-launch-command-schema.js";
import { defaultReviewHandlerBoundary, executeReviewHandler, requireReviewRepository, type ReviewHandlerBoundary } from "./review-handler.js";
import type { ReviewInvocationOptions } from "../scripts/review-gate/runtime/invocation.js";
import { ReviewCommandReads } from "../scripts/review-gate/runtime/command-reads.js";
import { createGitExec } from "../lib/io-context.js";
import type { GitExec } from "../lib/git/exec.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { recordReviewLaunch } from "../scripts/review-gate/runtime/review-launch-command.js";

/** consume a committed sizing result and record the review inputs it binds */
export async function handleReviewLaunch(source: string, overrides: Partial<ReviewHandlerBoundary> = {},
  context?: InteractionContext, invocation: ReviewInvocationOptions & { exec?: GitExec } = {}): Promise<void> {
  const exec = invocation.exec ?? createGitExec(context?.subprocess);
  const commandReads = context?.reviewReads ?? new ReviewCommandReads(exec);
  await executeReviewHandler({ commandReads, mode: "review-launch", source, requestSchema: ReviewLaunchRequestSchema,
    resultSchema: ReviewLaunchEnvelopeSchema, dependencies: { ...defaultReviewHandlerBoundary(), ...overrides },
    checkRepository: root => requireReviewRepository(exec, root),
    execute: (request, root) => recordReviewLaunch(ReviewLaunchRequestSchema.parse(request), { ...invocation, commandReads, cwd: root, exec }),
  });
}
