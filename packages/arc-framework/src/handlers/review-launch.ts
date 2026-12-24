/** bind review inputs through the shared review command boundary */
import { ReviewLaunchPrintedEnvelopeSchema, ReviewLaunchRequestSchema } from "../scripts/review-gate/core/review-launch-command-schema.js";
import { defaultReviewHandlerBoundary, executeReviewHandler, requireReviewRepository, type ReviewHandlerBoundary } from "./review-handler.js";
import type { ReviewInvocationOptions } from "../scripts/review-gate/runtime/invocation.js";
import { ReviewCommandReads } from "../scripts/review-gate/runtime/command-reads.js";
import { createGitExec } from "../lib/io-context.js";
import type { GitExec } from "../lib/git/exec.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { recordReviewLaunch } from "../scripts/review-gate/runtime/review-launch-command.js";
import { resolveReviewInvocation } from "../scripts/review-gate/runtime/invocation.js";
import { continueAfterLaunch } from "../scripts/review-gate/review-launch-continuations.js";
import { fixRoundMergesMember } from "../scripts/review-gate/runtime/fix-round-base-merges.js";

/** size the checkout and record the review inputs it binds */
export async function handleReviewLaunch(source: string, overrides: Partial<ReviewHandlerBoundary> = {},
  context?: InteractionContext, invocation: ReviewInvocationOptions & { exec?: GitExec } = {}): Promise<void> {
  const exec = invocation.exec ?? createGitExec(context?.subprocess);
  const commandReads = context?.reviewReads ?? new ReviewCommandReads(exec);
  await executeReviewHandler({ commandReads, mode: "review-launch", source, requestSchema: ReviewLaunchRequestSchema,
    resultSchema: ReviewLaunchPrintedEnvelopeSchema, dependencies: { ...defaultReviewHandlerBoundary(), ...overrides },
    checkRepository: root => requireReviewRepository(exec, root),
    execute: async (request, root) => {
      const parsed = ReviewLaunchRequestSchema.parse(request);
      const options = { ...invocation, commandReads, cwd: root, exec };
      const result = await recordReviewLaunch(parsed, options);
      if (result.state !== "recorded") return result;
      const bound = { ...resolveReviewInvocation(options), cwd: root };
      const counted = await fixRoundMergesMember({ ...bound,
        owner: result.payload.reference.owner, producer: "arc review launch" }, { launchId: result.payload.launch.id });
      return continueAfterLaunch({ ...result, payload: { ...result.payload, ...counted } }, bound);
    },
  });
}
