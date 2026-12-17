/**
 * release-wrapper routing classification.
 *
 * status envelopes resolve this once from the final release-wrappers opt-in
 * flag and interlock settings so downstream workflows and skills consult a
 * structured class result instead of repeating authorization logic at each
 * fire site.
 *
 * @module
 */

import { z } from "zod";

const ReleaseRouteSchema = z.enum(["wrapper", "raw"]);
const ReleaseRoutingRationaleSchema = z.strictObject({
  releaseOptedIn: z.boolean(),
  commitInterlock: z.string(),
  pushInterlock: z.string(),
});

/** full strict routing decision, including diagnostic inputs */
export const ReleaseRoutingValueSchema = z.strictObject({
  taskCommit: ReleaseRouteSchema,
  workflowCommit: ReleaseRouteSchema,
  workflowPush: ReleaseRouteSchema,
  rationale: ReleaseRoutingRationaleSchema,
});

/** route selected for a workflow or task fire site */
export type ReleaseRoute = z.infer<typeof ReleaseRouteSchema>;

/** inputs captured alongside the route result for diagnostics */
export type ReleaseRoutingRationale = z.infer<typeof ReleaseRoutingRationaleSchema>;

/** resolved routing decision for every release-wrapper fire-site class */
export type ReleaseRoutingValue = z.infer<typeof ReleaseRoutingValueSchema>;

/** status-envelope slot shape for the release-routing probe */
export type ReleaseRoutingSlot =
  | { ok: true; value: ReleaseRoutingValue }
  | { ok: false; error: { kind: "runtime"; message: string } };

export interface ResolveReleaseRoutingOptions {
  releaseOptedIn: boolean;
  commitInterlock: string;
  pushInterlock: string;
}

/**
 * resolve route classes from the final release-wrappers opt-in flag and
 * interlock values. unknown interlock values safe-default to raw for forward
 * compatibility.
 *
 * @param opts - final opt-in flag and interlock values
 * @returns routing decisions plus the input rationale snapshot
 */
export function resolveReleaseRouting(
  opts: ResolveReleaseRoutingOptions,
): ReleaseRoutingValue {
  const taskCommit: ReleaseRoute = opts.releaseOptedIn
      && (opts.commitInterlock === "on-task-approval" || opts.commitInterlock === "on-workflow")
    ? "wrapper"
    : "raw";
  const workflowCommit: ReleaseRoute = opts.releaseOptedIn && opts.commitInterlock === "on-workflow"
    ? "wrapper"
    : "raw";
  const workflowPush: ReleaseRoute = opts.releaseOptedIn && opts.pushInterlock === "on-workflow"
    ? "wrapper"
    : "raw";

  return {
    taskCommit,
    workflowCommit,
    workflowPush,
    rationale: {
      releaseOptedIn: opts.releaseOptedIn,
      commitInterlock: opts.commitInterlock,
      pushInterlock: opts.pushInterlock,
    },
  };
}
