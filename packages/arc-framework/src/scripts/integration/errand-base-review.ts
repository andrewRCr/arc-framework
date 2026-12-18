/** compare an Errand's hand-resolved base merge and route the read it owes */
import { z } from "zod";
import { resolveCurrentHostedReviewErrand } from "../../handlers/review-locus-context.js";
import { resolvePushInterlock, resolveReleaseOptedIn } from "../../lib/config/resolved-settings.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import type { GitExec } from "../../lib/git/exec.js";
import { admitHostedReview } from "../../lib/git/hosted-review-starting-point.js";
import { readMergeTreeComposition } from "../../lib/git/merge-tree.js";
import { createRawGitExec } from "../../lib/io-context.js";
import { resolveReleaseRouting } from "../../lib/release/routing.js";
import { compareReviewToHead, type ReviewStartingPoint } from "../../lib/git/review-comparison.js";
import { buildLocalCompleteReviewInput, LocalCompleteReviewInputSchema } from "../../lib/git/review-read-input.js";
import type { OwnerIdentity } from "../../lib/store/identity.js";
import { readLatestReviewStartingPoint } from "../../lib/store/kinds/review/launch/starting-point.js";
import { BaseMergeInputSchema, MergedBaseResultSchema } from "../base/merge.js";
import { readRepositoryIdentity } from "../review-gate/hosts/local/git-common-state.js";
import { deriveLocalReviewTarget, resolveObservedReviewDiffBase } from "../review-gate/hosts/local/repository-target.js";
import { HostedProviderIdSchema, type HostedProviderId } from "../review-gate/hosted/request.js";
import { HostedRequestInputSchema } from "../review-gate/runtime/hosted-request-input.js";
import { observeHostedRequestBase } from "../review-gate/runtime/hosted-request-observation.js";
import { resolveConfiguredLanePolicy } from "../review-gate/policy/lane-policy-config.js";
import { resolveReviewChunkingCommand } from "../review-gate/policy/review-chunking-command.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../review-gate/policy/standard-review.js";
import { readReviewLaunchSizingBasis } from "../review-gate/runtime/review-launch-source.js";
import { createReviewCompositionContext } from "../review-gate/runtime/composition-context.js";
import { readAcceptedStopComparison } from "../review-gate/runtime/accepted-stop-policy.js";
import { StandingAcceptedStopSchema } from "../review-gate/review-closure-schema.js";
import { IntegrationMergeTargetSchema, type IntegrationMergeTarget } from "./merge.js";
import { SpineRemedySchema, spineRemedy, type SpineRemedy } from "./spine-refusal.js";

const oid = BaseMergeInputSchema.shape.expectedHead;
const paths = z.array(z.string().min(1)).min(1);
const stopFact = { acceptedStop: StandingAcceptedStopSchema.optional() };
const ConflictReviewSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...stopFact, kind: z.literal("not-required"), reason: z.enum(["carries", "review-off"]) }),
  z.strictObject({
    ...stopFact,
    kind: z.literal("local-read"),
    source: z.literal("delegated-agent"),
    input: LocalCompleteReviewInputSchema,
    conflictedPaths: paths.readonly(),
    continuation: SpineRemedySchema,
  }),
  z.strictObject({ ...stopFact, kind: z.literal("push-for-hosted"), continuation: SpineRemedySchema,
    push: z.strictObject({ requiresApproval: z.boolean(), argv: z.array(z.string().min(1)).min(1) }) }),
  z.strictObject({ ...stopFact, kind: z.literal("hosted-request"), continuation: SpineRemedySchema }),
  z.strictObject({ ...stopFact, kind: z.literal("accepted-stop"), reason: z.string().min(1), detail: z.string().min(1) }),
]);

export const ResolvedErrandConflictSchema = MergedBaseResultSchema.extend({
  nextAction: z.enum(["run-quality-gates", "continue-review"]),
  target: IntegrationMergeTargetSchema,
  observedBase: oid,
  conflictedPaths: paths,
  qualityGate: z.tuple([z.literal("arc"), z.literal("check"), z.literal("new-head"), z.literal("--from"), oid]),
  review: ConflictReviewSchema,
});

type ReviewContext = { cwd: string; exec: GitExec; workItem?: OwnerIdentity };
type ComparisonContext = ReviewContext & { baseTipSha: string; currentHeadSha: string };
type ReviewRoutingInput = {
  target: IntegrationMergeTarget;
  conflictedPaths: readonly string[];
  localCodeReaderUnavailable?: true;
  afterPush?: SpineRemedy;
};

async function readStandingReview(input: ComparisonContext, baseRef: string) {
  const { workItem } = input;
  if (workItem === undefined) return null;
  const context = createReviewCompositionContext(input);
  if (context.family.mode !== "stored") return null;
  const repositoryId = await readRepositoryIdentity(context.publisher, context);
  if (repositoryId === null) throw new Error("Restore the review repository identity before retrying the comparison.");
  const standing = await readLatestReviewStartingPoint({ ...input, store: context.store, repositoryId,
    owner: workItem, outcomes: context.family.ports.outcomes });
  if (standing.kind === "unavailable") throw new Error(`${standing.detail} Restore the earlier reviewed commits and retry.`);
  const stop = await readAcceptedStopComparison({ ...input, store: context.store, repositoryId,
    owner: workItem, headSha: input.currentHeadSha, baseRef });
  return { startingPoint: standing.startingPoint, stop };
}

async function compareStandingReview(context: ComparisonContext, startingPoint: ReviewStartingPoint | null) {
  if (startingPoint === null) {
    const composition = await readMergeTreeComposition({
      exec: createRawGitExec(context.cwd), left: context.baseTipSha, right: context.currentHeadSha,
    });
    if (composition.state === "conflict") {
      throw new Error(`The resolution conflicts with the observed base ${context.baseTipSha} in ${composition.paths.join(", ")}. Preserve the resolution and restart the Errand reconcile from its original head against the new base, or retry this continuation once the conflict is cleared on base.`);
    }
    if (composition.state === "unavailable") throw new Error(`${composition.detail} Repair the Git observation and retry.`);
    return null;
  }
  return compareReviewToHead({ ...context, startingPoint, treatmentContext: {} });
}

function requireReviewableComparison(comparison: Awaited<ReturnType<typeof compareStandingReview>>) {
  if (comparison === null) return null;
  if (comparison.kind === "could-not-run") throw new Error(`${comparison.detail} ${comparison.recovery.remedy}`);
  if (comparison.kind === "reconcile-first") {
    throw new Error(`${comparison.detail} Preserve the resolution and restart from the original Errand head against the new base, or retry once the conflict is cleared on base.`);
  }
  return comparison;
}

/** derive the review requirement and exact reader input before any push */
export async function planErrandConflictReview(
  input: ReviewRoutingInput, context: ComparisonContext,
): Promise<z.infer<typeof ConflictReviewSchema>> {
  const standing = await readStandingReview(context, input.target.baseRef);
  const startingPoint = standing?.startingPoint ?? null;
  const comparison = requireReviewableComparison(standing?.stop?.comparison ?? await compareStandingReview(context, startingPoint));
  const acceptedStop = standing?.stop?.acceptedStop;
  if (comparison?.kind === "carries") return { kind: "not-required", reason: "carries", acceptedStop };
  const { settings } = await readConfigSettings(context.cwd);
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  if (sources.length === 0) return { kind: "not-required", reason: "review-off", acceptedStop };
  if (!sources.includes("delegated-agent") || input.localCodeReaderUnavailable === true) {
    return { ...await routeHostedConflictReview(input, context, sources, startingPoint), acceptedStop };
  }
  const diffBase = await resolveObservedReviewDiffBase({ ...context, headSha: context.currentHeadSha });
  const reviewInput = buildLocalCompleteReviewInput(diffBase, comparison === null ? context.currentHeadSha : {
    ...comparison, conflictedPaths: [...new Set([...comparison.conflictedPaths, ...input.conflictedPaths])].sort(),
  });
  return {
    kind: "local-read", source: "delegated-agent", input: reviewInput, acceptedStop,
    conflictedPaths: reviewInput.difference?.conflictedPaths ?? input.conflictedPaths,
    continuation: spineRemedy("The exact resolution needs a local read before the Errand can proceed.",
      "After the quality gates, supply the local prepare request for this head",
      ["arc", "review", "local", "prepare", "-"]),
  };
}

async function planConflictPush(context: ReviewContext, target: IntegrationMergeTarget, continuation: SpineRemedy) {
  const [push, optedIn] = await Promise.all([resolvePushInterlock(context), resolveReleaseOptedIn(context)]);
  const route = resolveReleaseRouting({ pushInterlock: push.value, releaseOptedIn: optedIn.value === "true",
    commitInterlock: "manual" }).workflowPush;
  const argv = route === "wrapper"
    ? ["arc", "release", "push", "origin", target.headRef]
    : ["git", "push", "origin", `${target.headSha}:refs/heads/${target.headRef}`];
  return { kind: "push-for-hosted" as const, push: { requiresApproval: push.value !== "on-workflow", argv }, continuation };
}

async function hostedConflictLaunch(input: ReviewRoutingInput, context: ComparisonContext, provider: HostedProviderId) {
  const bound = createReviewCompositionContext(context);
  if (bound.family.mode !== "stored") return undefined;
  const repositoryId = await readRepositoryIdentity(bound.publisher, bound);
  if (repositoryId === null) throw new Error("Restore the review repository identity, then retry hosted review.");
  const target = await deriveLocalReviewTarget({ ...context, repositoryId, baseRef: input.target.baseRef,
    readObservedBaseTip: () => Promise.resolve(context.baseTipSha) });
  const launchBasis = await readReviewLaunchSizingBasis({ ...context, ...bound }, target);
  const sizing = await resolveReviewChunkingCommand({ schemaVersion: 1, target, launchBasis,
    scopeSelection: { mode: "whole-target", target } }, {
    exec: createRawGitExec(context.cwd),
    readSettings: () => readConfigSettings(context.cwd),
    readDeliveryBinding: () => Promise.resolve({ status: "authoritative-unbound" }),
  });
  return { schemaVersion: 1 as const, sizing, purpose: "follow-up" as const, marks: [],
    codeSource: provider, ...(input.localCodeReaderUnavailable === true ? { localCodeReaderUnavailable: true as const } : {}) };
}

async function routeHostedConflictReview(input: ReviewRoutingInput, context: ComparisonContext, sources: readonly string[],
  earlierStartingPoint: ReviewStartingPoint | null): Promise<z.infer<typeof ConflictReviewSchema>> {
  const providerId = sources.find(source => HostedProviderIdSchema.safeParse(source).success);
  const provider = HostedProviderIdSchema.safeParse(providerId);
  if (!provider.success) {
    return { kind: "accepted-stop", reason: "no-hosted-source", detail: "No configured reader can review the conflict resolution." };
  }
  if (input.afterPush !== undefined) return planConflictPush(context, input.target, input.afterPush);
  const { headSha, baseRef, repository, pullRequest } = input.target;
  const observation = await observeHostedRequestBase({ ...context, headSha, pullRequestBase: baseRef,
    readBaseTip: () => Promise.resolve(context.baseTipSha) });
  const admission = await admitHostedReview({ ...context, treatmentContext: {} }, { headSha, admittedBase: baseRef, earlierStartingPoint }, observation);
  if (admission.kind === "not-admitted") {
    return { kind: "accepted-stop", reason: admission.reason, detail: admission.detail };
  }
  try {
    await resolveCurrentHostedReviewErrand(context.cwd, input.target.headRef, baseRef, context.exec, context);
  } catch (error) {
    return { kind: "accepted-stop", reason: "hosted-errand-unavailable",
      detail: error instanceof Error ? error.message : String(error) };
  }
  const launch = await hostedConflictLaunch(input, context, provider.data);
  const request = HostedRequestInputSchema.parse({
    schemaVersion: 1, target: { repository, pullRequest, headSha }, provider: provider.data, coverage: "complete",
    vehicle: { kind: "errand", standardReview: { obligation: "required", reasons: ["unknown-change-set"],
      retrigger: "full-final", count: 1, rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version,
      rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest } },
    ...(launch === undefined ? {} : { launch }),
  });
  return { kind: "hosted-request", continuation: spineRemedy(
    "The published resolution has an admissible base observation for a complete hosted read.",
    "Submit the exact request for normal hosted policy admission",
    ["arc", "review", "hosted", "request", "-"], request) };
}
