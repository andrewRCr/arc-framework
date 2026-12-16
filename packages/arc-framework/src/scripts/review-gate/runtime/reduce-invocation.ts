/** Bind native reduction from its portable owner locator while validating pending operation state. */
import { isNativeTypedRefusal } from "../../../lib/store/native-refusal.js";
import { FrontlineReviewWorkError } from "../../../lib/store/kinds/review/stored-frontline.js";
import { createReviewCompositionContext } from "./composition-context.js";
import { ReduceCommandError, type ReduceRequestSchema } from "./reduce-command.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { ReviewContinuationReferenceError } from "./continuation-invocation.js";
import type { z } from "zod";

/** Validate the persisted operation under its selected owner. */
export async function resolveReduceInvocation(input: ReviewInvocationInput,
  request: z.infer<typeof ReduceRequestSchema>, internallyBound: boolean): Promise<void> {
  if (!input.store?.capabilities.stateOffBranch || internallyBound) return;
  try {
    const operations = createReviewCompositionContext(input).family.ports.inFlight;
    const { state } = await operations.readOperation(request.operationId);
    if (state === null) return;
    if (state.operationId !== request.operationId) throw new ReduceCommandError("review operation is unavailable");
    if (state.kind === "frontline-run") throw new FrontlineReviewWorkError();
    if (state.kind !== "local-review") throw new ReduceCommandError("operation kind is not reducible");
  } catch (error) {
    if (error instanceof ReviewContinuationReferenceError || error instanceof ReduceCommandError
      || isNativeTypedRefusal(error)) throw error;
    throw new ReduceCommandError(`Restore the pending review record and retry: ${error instanceof Error ? error.message : String(error)}`);
  }
}
