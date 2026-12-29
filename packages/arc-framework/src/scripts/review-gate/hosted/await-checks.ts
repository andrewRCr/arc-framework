/**
 * what a hosted wait reports about the head it waited on, beside the read's own result: the required checks' state
 * and the host's own review, observed on every call through the published-head observation the checkpoint reads.
 *
 * neither is sealed with the read's result, so a replayed result shows them as the host reports them now, or says
 * they are unavailable, and never what an earlier call saw.
 *
 * @module
 */
import { z } from "zod";
import type { ConfigSettings } from "../../../lib/config/schema.js";
import type { RequiredChecksObservationResult } from "../checks-await.js";
import { HostReviewStatusSchema } from "../host-review.js";
import { observePublishedHead } from "../hosts/github/published-check-observation.js";
import type { HostedProcessRunner } from "./gh-process.js";
import type { HostedRequestHandle } from "./request.js";

/** the members a hosted wait's printed result carries about the head it waited on */
export const HostedAwaitHeadShape = {
  requiredChecks: z.enum(["green", "pending", "failed", "not-required", "unreported", "unavailable"])
    .describe("The required checks' state for the head the wait waited on, read on this call"),
  requiredChecksDetail: z.string().min(1).optional(),
  hostReview: HostReviewStatusSchema
    .describe("The host's own review of the pull request, read on this call and apart from the hosted read"),
};
const HostedAwaitHeadSchema = z.strictObject(HostedAwaitHeadShape);
export type HostedAwaitHead = z.infer<typeof HostedAwaitHeadSchema>;

type CheckTimingSettings = Pick<ConfigSettings,
  "review.checks_await_timeout_seconds" | "review.checks_await_initial_poll_interval_seconds">;

/** the checks' state a wait reports for its head; a head the host has moved past has no checks read for it */
export function projectAwaitedChecks(checks: RequiredChecksObservationResult):
Pick<HostedAwaitHead, "requiredChecks" | "requiredChecksDetail"> {
  switch (checks.state) {
    case "stale-target":
      return { requiredChecks: "unavailable", requiredChecksDetail: `The pull request's head moved to ${checks.actualHeadSha}, `
        + `so no checks were read for ${checks.headSha}.` };
    case "target-mismatch":
      return { requiredChecks: "unavailable",
        requiredChecksDetail: `The checkout's repository is ${checks.actualRepository}, not ${checks.repository}.` };
    case "unreported": case "pending": case "unavailable":
      return { requiredChecks: checks.state, ...(checks.detail === undefined ? {} : { requiredChecksDetail: checks.detail }) };
    case "green": case "failed": case "not-required":
      return { requiredChecks: checks.state };
  }
}

/** observe the waited head's required checks and the host's review once, under the checks' wait policy */
export async function observeAwaitedHead(handle: HostedRequestHandle, input: {
  runner: HostedProcessRunner; readSettings: () => Promise<CheckTimingSettings>;
}): Promise<HostedAwaitHead> {
  try {
    const { checks, hostReview } = await observePublishedHead({ target: handle.target, runner: input.runner,
      readSettings: input.readSettings, delivery: handle.vehicle?.kind === "delivery-member" });
    return HostedAwaitHeadSchema.parse({ ...projectAwaitedChecks(checks), hostReview });
  } catch (error) {
    const detail = `The host could not be read for this head: ${error instanceof Error ? error.message : String(error)}`;
    return { requiredChecks: "unavailable", requiredChecksDetail: detail, hostReview: { state: "unavailable", detail } };
  }
}
