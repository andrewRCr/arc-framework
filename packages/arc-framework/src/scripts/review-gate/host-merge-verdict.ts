/** the host's verdict for an exact merge and the decision it permits */

import { z } from "zod";

import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import type { MergeMethod } from "./merge-method.js";

/** pause in milliseconds between merge verdict reads */
export const RECOMPUTATION_PAUSE_MS = 2_000;

/** the host's verdict in ARC's words */
export const HostMergeVerdictSchema = z.enum(["allowed", "held", "behind", "conflicted", "pending", "unrecognized"]);

/** the host's verdict in ARC's words */
export type HostMergeVerdict = z.infer<typeof HostMergeVerdictSchema>;

/** the change request and head the host must read, with an optional expected base branch */
export interface HostMergeTarget {
  repository: string;
  pullRequest: number;
  headSha: string;
  baseRef?: string;
}

const ReadShape = {
  state: z.literal("read"),
  draft: z.boolean(),
  rebaseable: z.boolean().nullable(),
  baseRef: z.string().min(1),
};

/** the host's reading or the coordinates it reports for a different target */
export const HostMergeReadingSchema = z.discriminatedUnion("state", [
  z.discriminatedUnion("verdict", [
    z.strictObject({ ...ReadShape, verdict: HostMergeVerdictSchema.exclude(["pending", "unrecognized"]) }),
    z.strictObject({
      ...ReadShape,
      verdict: z.literal("pending"),
      draft: ReadShape.draft.nullable(),
      baseRef: ReadShape.baseRef.nullable(),
      detail: z.string().trim().min(1),
    }),
    z.strictObject({ ...ReadShape, verdict: z.literal("unrecognized"), hostValue: z.string() }),
  ]),
  z.strictObject({
    state: z.literal("target-mismatch"),
    difference: z.enum(["change-request", "head", "base-ref"]),
    actual: z.strictObject({
      pullRequest: z.number().int().positive(),
      headSha: GitObjectIdSchema,
      baseRef: ReadShape.baseRef,
    }),
  }),
]);

/** the host's reading or the coordinates it reports for a different target */
export type HostMergeReading = z.infer<typeof HostMergeReadingSchema>;

/** read the host's verdict, representing failure as pending unless the signal was aborted */
export interface HostMergeVerdictPort {
  read(target: HostMergeTarget, signal: AbortSignal): Promise<HostMergeReading>;
}

interface HostMergeDecisionInput {
  reading: Extract<HostMergeReading, { state: "read" }>;
  mergeLock: "draft" | "none";
  method: MergeMethod | null;
  headContainsBase: boolean | null;
}

type HostMergeDecision =
  | { decision: "proceed" }
  | { decision: "explain" }
  | { decision: "reconcile" }
  | { decision: "retry"; reason: "host-pending"; detail: string }
  | {
    decision: "stop";
    reason: "host-state-unrecognized" | "pull-request-draft" | "rebase-unavailable";
    detail: string;
  };

function retryHostMerge(detail: string): HostMergeDecision {
  return { decision: "retry", reason: "host-pending", detail };
}

/** apply the draft and merge method guards before deciding from the host's verdict */
export function decideHostMerge({
  reading,
  mergeLock,
  method,
  headContainsBase,
}: HostMergeDecisionInput): HostMergeDecision {
  if (reading.draft === true && mergeLock === "none") {
    return { decision: "stop", reason: "pull-request-draft", detail: "The pull request is still a draft." };
  }
  if (method === "rebase" && reading.rebaseable === false) {
    return { decision: "stop", reason: "rebase-unavailable", detail: "The host cannot rebase this head." };
  }

  switch (reading.verdict) {
    case "allowed":
      return method === "rebase" && reading.rebaseable === null
        ? retryHostMerge("The host has yet to determine whether it can rebase this head.")
        : { decision: "proceed" };
    case "held":
      return { decision: "explain" };
    case "behind":
      return headContainsBase === true
        ? retryHostMerge("The host reports a behind head that already contains the base.")
        : { decision: "reconcile" };
    case "conflicted":
      return retryHostMerge("The host reports a merge conflict.");
    case "pending":
      return retryHostMerge(reading.detail);
    case "unrecognized":
      return {
        decision: "stop",
        reason: "host-state-unrecognized",
        detail: `The host reported an unrecognized merge state ${JSON.stringify(reading.hostValue)}.`,
      };
  }
}
