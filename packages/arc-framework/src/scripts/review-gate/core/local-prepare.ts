/** Publish-first choreography for one immutable local review preparation. */

import { canonicalize } from "../../../lib/kernel/index.js";

import {
  LocalReviewSourceSchema,
  type LocalReviewSource,
} from "./local-review-source.js";
import type { LocalReviewAdmission } from "./local-operation.js";
import {
  LocalReviewStateSchema,
  type LocalReviewState,
} from "./operation-state-schema.js";
import type {
  LocalReviewSourceStore,
  ReviewOperationStateStore,
} from "./ports.js";
import {
  LocalReviewSourcePayloadSchema,
  type LocalReviewSourcePayload,
} from "./local-review-payload.js";
import { renderLocalEvaluatorInstructions, renderReviewTargetInstructions } from "../policy/local-evaluator-instructions.js";
import type { LocalReviewGuidance } from "../policy/local-review-guidance.js";
import type { FixedFindingPointer } from "./fixed-finding-pointers.js";
import { orderedReviewDifference, type OrderedReviewInput } from "../../../lib/git/review-read-input.js";

export interface LocalReviewPreparation {
  persistedVersion: number;
  state: LocalReviewState;
  sourceRef: string;
  sourceDigest: string;
  reviewRoot: string;
}

/**
 * give an evaluator one review's saved instructions and the target its result names. the target is added here rather than
 * saved, so preparing a pending review again also supplies it for one saved by an earlier version
 */
export function describeLocalReview(input: OrderedReviewInput | undefined,
  state: Pick<LocalReviewState, "reviewerInstructions" | "targetId">): string {
  return [describeOrderedLocalReview(input, state.reviewerInstructions), renderReviewTargetInstructions(state.targetId)].join("\n\n");
}

/** describe the exact source scope supplied with a comparison-ordered read */
function describeOrderedLocalReview(input: OrderedReviewInput | undefined, instructions: string): string {
  if (input === undefined) return instructions;
  const difference = orderedReviewDifference(input);
  const [from, to] = difference.trees;
  const [startingHead, head] = difference.commits;
  const whole = "wholeChange" in input
    ? `Review the whole change with git diff ${input.wholeChange.join(" ")} --, and review the tree difference below.\n`
    : "";
  const conflicts = difference.conflictedPaths.map(path => `- ${JSON.stringify(path)}`);
  return [instructions, whole + "Review the entire tree difference with "
    + `git diff --no-renames --no-relative --no-ext-diff --ignore-submodules=none ${from} ${to} --. `
    + `The commits ${startingHead}..${head} are context. Use the detached checkout for the full source.`,
    ...(conflicts.length === 0 ? [] : ["Review each conflicted path, including paths without a difference hunk:", ...conflicts])].join("\n\n");
}

/** Project only immutable source coordinates into the evaluator payload. */
export function createLocalReviewSourcePayload(
  admission: LocalReviewAdmission,
  preparation: LocalReviewPreparation,
): LocalReviewSourcePayload {
  return LocalReviewSourcePayloadSchema.parse({
    reviewRoot: preparation.reviewRoot,
    diffBaseSha: admission.target.diffBaseSha,
    headSha: admission.target.headSha,
    sourceRef: preparation.sourceRef,
    sourceDigest: preparation.sourceDigest,
    ...(preparation.state.coverageAdmission.correctionScope === undefined
      ? {}
      : { correctionScope: preparation.state.coverageAdmission.correctionScope }),
  });
}

function localReviewerInstructions(
  guidance: LocalReviewGuidance,
  source: LocalReviewSource,
  incrementalBasis?: "fix-check" | "delta-check" | "ordered-read",
  fixedFindingPointers: readonly FixedFindingPointer[] = [],
  boundedFixRead = false,
): string {
  return [
    localReviewScopeInstructions(guidance, source, incrementalBasis, fixedFindingPointers, boundedFixRead),
    renderLocalEvaluatorInstructions(source.materializationRef),
  ].join("\n\n");
}

function localReviewScopeInstructions(
  guidance: LocalReviewGuidance,
  source: LocalReviewSource,
  incrementalBasis: "fix-check" | "delta-check" | "ordered-read" | undefined,
  fixedFindingPointers: readonly FixedFindingPointer[],
  boundedFixRead: boolean,
): string {
  const instructions = `${guidance.reviewerInstructions}\n\n`
    + "For each finding in your report, include a Fails: line naming the supplied rubric item it fails, in the rubric's "
    + "own terms, or none with its reason. Keep that line in the report referenced by the finding's evidence URL or ID.";
  const scope = source.correctionScope;
  if (scope === undefined) return fixedFindingPointers.length === 0 ? instructions
    : [instructions,
      "Previously reported and fixed; the fix and the code around it stay in scope. These pointers do not bound the search. "
        + "Search independently across the complete change set and sweep for siblings of whatever was fixed at those "
        + "locations.",
      ...fixedFindingPointers.map(({ locus }) => `- ${locus}`),
    ].join("\n\n");
  if (incrementalBasis === "ordered-read" || boundedFixRead) {
    return instructions + "\n\n" + boundedReviewInstructions(scope, incrementalBasis === "ordered-read");
  }
  const findings = scope.requiredFindings.length === 0
    ? "No earlier material finding requires re-examination."
    : "Re-examine the earlier material findings "
      + scope.requiredFindings
        .map(({ producerId, findingId, locus }) => `${producerId} / ${findingId} at ${locus}`)
        .join(", ")
      + " at their original loci, including loci outside the changed lines. For propagation and completeness, check whether the defect each"
      + " describes recurs elsewhere in the complete change set, beyond this pass's range.";
  const coverage = `Incremental correction pass. The requested change set for this pass is `
    + `${scope.predecessorHeadSha}..${scope.headSha}: review that range completely, and apply the coverage and `
    + `clean rules to it. The changes from ${source.diffBaseSha} to ${scope.predecessorHeadSha} were covered by the `
    + `earlier passes in this review's recorded coverage chain; do not re-review them. `
    + (scope.basisHeadSha === scope.predecessorHeadSha ? ""
      : `Earlier incremental passes covered the changes from ${scope.basisHeadSha} to ${scope.predecessorHeadSha}. `);
  return `${instructions}\n\n${coverage}`
    + `${findings} `
    + (incrementalBasis === "delta-check" ? "Apply three inspection axes to the reviewed range. "
      : "Apply four fix-check axes to every repair. Closure: establish that the reported defect is resolved. ")
    + "Behavioral grounding: verify the repaired behavior with source and executable evidence, rather than edit shape alone. "
    + "Propagation and completeness: perform a sibling sweep for the same defect across the complete change set "
    + "and check every affected path. New failure: inspect the repair for introduced regressions and failure paths.";
}

function boundedReviewInstructions(scope: NonNullable<LocalReviewSource["correctionScope"]>, ordered: boolean): string {
  const input = ordered ? "the supplied comparison" : `the range ${scope.predecessorHeadSha}..${scope.headSha}`;
  const instructions = `Report findings only for ${input}. Use the full source as context. `
    + "If a repair did not hold, report a new finding and cite the original producer and finding ID.";
  if (scope.requiredFindings.length === 0) return instructions;
  return [instructions, "Approved repairs covered by this read:",
    ...scope.requiredFindings.map(({ producerId, findingId, locus }) => `- ${producerId} / ${findingId} at ${locus}`),
  ].join("\n\n");
}

/**
 * Publishes descriptor and operation state before creating the reachability pin.
 *
 * @param admission - Deterministic local admission.
 * @param sourceInput - Descriptor whose operational locators materialization owns.
 * @param dependencies - Stores, materializer, clock, and cleanup bound.
 * @returns The durable operation plus its proven immutable review root.
 */
export async function publishLocalReviewPreparation(
  admission: LocalReviewAdmission,
  sourceInput: LocalReviewSource,
  dependencies: {
    sourceStore: LocalReviewSourceStore;
    operationStore: ReviewOperationStateStore;
    materialize(source: LocalReviewSource): Promise<{ reviewRoot: string }>;
    now(): string;
    cleanupTtlMs: number;
    guidance: LocalReviewGuidance;
    incrementalBasis?: "fix-check" | "delta-check" | "ordered-read";
    boundedFixRead?: boolean;
    fixedFindingPointers?: readonly FixedFindingPointer[];
  },
): Promise<LocalReviewPreparation> {
  const source = LocalReviewSourceSchema.parse(sourceInput);
  const admittedCorrectionScope = admission.coverageAdmission.correctionScope;
  if (source.repositoryId !== admission.target.repositoryId
    || source.targetId !== admission.target.targetId
    || source.diffBaseSha !== admission.target.diffBaseSha
    || source.diffBaseTree !== admission.target.diffBaseTree
    || source.headSha !== admission.target.headSha
    || source.headTree !== admission.target.headTree
    || canonicalize(source.correctionScope ?? null)
      !== canonicalize(admittedCorrectionScope ?? null)) {
    throw new Error("local review source does not match its admission target");
  }
  const { sourceRef } = await dependencies.sourceStore.appendSource(source);
  const state = LocalReviewStateSchema.parse({
    schemaVersion: 1,
    semanticsVersion: "review-operation/v1",
    kind: "local-review",
    operationId: admission.operationId,
    updatedAt: dependencies.now(),
    vehicle: admission.authority.vehicle,
    repositoryId: admission.target.repositoryId,
    targetId: admission.target.targetId,
    requestId: admission.carrier.request.requestId,
    laneSourceId: admission.laneSourceId,
    scopeMode: admission.scopeMode,
    lineage: admission.lineage,
    logicalPass: admission.logicalPass,
    retryGeneration: admission.retryGeneration,
    coverageAdmission: admission.coverageAdmission,
    ...(admission.deliveryAdmission === undefined
      ? {}
      : { deliveryAdmission: admission.deliveryAdmission }),
    policyVersion: admission.requirement.policyVersion,
    policyBindingDigest: admission.policyBindingDigest,
    attestationRuntimeKind: admission.authority.attestationRuntimeKind,
    sourceRef,
    sourceDigest: source.sourceDigest,
    guidance: dependencies.guidance.projection,
    guidanceDigest: dependencies.guidance.guidanceDigest,
    reviewerInstructions: localReviewerInstructions(dependencies.guidance, source, dependencies.incrementalBasis,
      dependencies.fixedFindingPointers, dependencies.boundedFixRead),
    target: admission.target,
    requirement: admission.requirement,
    request: admission.carrier.request,
    attestation: admission.carrier.attestation,
    cleanupTtlMs: dependencies.cleanupTtlMs,
  });
  const published = await dependencies.operationStore.publishOperation(state, 0);
  const materialized = await dependencies.materialize(source);
  return {
    persistedVersion: published.version,
    state,
    sourceRef,
    sourceDigest: source.sourceDigest,
    reviewRoot: materialized.reviewRoot,
  };
}
