/** facts returned for a hosted receipt observed against a launched request */
import { z } from "zod";
import { GitObjectIdSchema, type ReviewTarget } from "../core/gate-contract-v2-schema.js";

const MergeBaseSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("resolved"), mergeBase: GitObjectIdSchema }),
  z.strictObject({ status: z.literal("ambiguous"), count: z.number().int().min(2), detail: z.string().min(1) }),
  z.strictObject({ status: z.literal("unrelated"), detail: z.string().min(1) }),
]);

const PullRequestObservationSchema = z.strictObject({
  pullRequestHeadSha: GitObjectIdSchema,
  pullRequestBase: z.string().min(1),
});

const BaseObservationSchema = PullRequestObservationSchema.extend({
  baseTipSha: GitObjectIdSchema,
  mergeBase: MergeBaseSchema,
});

export const RefusedHostedCompletionSchema = z.strictObject({
  kind: z.literal("refused-completion"),
  observation: z.union([BaseObservationSchema, PullRequestObservationSchema]),
  reason: z.enum(["pull-request-head-changed", "merge-base-changed", "base-tip-not-descendant",
    "pull-request-base-changed", "earlier-coverage-changed"]),
  detail: z.string().min(1),
  remedy: z.strictObject({ kind: z.enum(["fresh-read", "local-read-or-accepted-stop"]) }),
  countsPass: z.literal(true),
});
export type RefusedHostedCompletion = z.infer<typeof RefusedHostedCompletionSchema>;

export const HostedCompletionSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("starting-point"),
    observation: BaseObservationSchema,
    startingPoint: z.strictObject({ diffBaseSha: GitObjectIdSchema, headSha: GitObjectIdSchema }),
    countsPass: z.literal(true),
  }),
  RefusedHostedCompletionSchema,
]);

/** verify the sealed completion's coordinates against the exact admission */
export function hostedCompletionMatchesTarget(completion: z.infer<typeof HostedCompletionSchema>, target: ReviewTarget): boolean {
  if (target.kind === "delivery-member") return false;
  const { observation } = completion;
  const { headSha, baseRef, diffBaseSha } = target;
  const headMatches = observation.pullRequestHeadSha === headSha;
  if (completion.kind === "refused-completion") {
    if (completion.reason === "pull-request-head-changed") return !headMatches && !("baseTipSha" in observation);
    if (completion.reason === "pull-request-base-changed") return headMatches && observation.pullRequestBase !== baseRef;
    return headMatches && "baseTipSha" in observation;
  }
  return headMatches && observation.pullRequestBase === baseRef
    && completion.observation.mergeBase.status === "resolved" && completion.observation.mergeBase.mergeBase === diffBaseSha
    && completion.startingPoint.headSha === headSha && completion.startingPoint.diffBaseSha === diffBaseSha;
}

export const UnobservedHostedCompletionSchema = z.strictObject({
  kind: z.literal("completion-not-observed"),
  detail: z.string().min(1),
  countsPass: z.literal(false),
  requestOpen: z.literal(true),
  providerRunSpent: z.literal(true),
  remedy: z.strictObject({ kind: z.literal("retry-completion") }),
});
