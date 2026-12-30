/**
 * the command a recorded launch names next.
 *
 * a launch that places the code read on an open pull request binds a head that publication may not name yet, and the
 * read's request is admitted only at the published head. pre-publication's re-entry records publication at the
 * launched head under the terms already approved, so the launch names it and the request follows.
 *
 * @module
 */
import type { z } from "zod";
import { readStoredSubmissionBoundary } from "../../lib/store/kinds/review/integration-boundary/access.js";
import type { ReviewLaunchEnvelopeSchema, ReviewLaunchPrintedEnvelopeSchema } from "./core/review-launch-command-schema.js";
import { reviewContinuation } from "./core/review-continuation.js";
import type { ReviewInvocationContext } from "./runtime/invocation.js";

type LaunchResult = z.infer<typeof ReviewLaunchEnvelopeSchema>;

/** name the pre-publication re-entry where publication is claimed and the launch owes its code read on the pull request */
export async function continueAfterLaunch(result: LaunchResult,
  input: Pick<ReviewInvocationContext, "store"> & { cwd: string }): Promise<z.infer<typeof ReviewLaunchPrintedEnvelopeSchema>> {
  if (result.state !== "recorded") return result;
  const { launch, reference: { owner } } = result.payload;
  if (launch.binding.kind !== "singleton" || launch.owedCodeRead === undefined) return result;
  const { workUnit, headSha } = launch.binding.singleton;
  const boundary = await readStoredSubmissionBoundary(input.cwd, workUnit, { store: input.store, owner });
  if (boundary?.schemaVersion !== 3 || boundary.locus !== "publication-claimed") return result;
  return { ...result, nextAction: "resume-pre-publication", continuation: reviewContinuation({
    invariant: `The launch owes the code read on the pull request, which is requested once publication names ${headSha}.`,
    correction: "Re-enter pre-publication", argv: ["arc", "review", "pre-publication", workUnit] }) };
}
