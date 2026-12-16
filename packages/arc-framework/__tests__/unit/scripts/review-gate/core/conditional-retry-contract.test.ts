import { expect, it } from "vitest";
import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import { requireConsumedReviewRetryAttempts } from "../../../../../src/scripts/review-gate/core/conditional-retry-contract.js";
import { LaneProgressStateSchema } from "../../../../../src/scripts/review-gate/core/operation-state-schema.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../../../../src/scripts/review-gate/policy/standard-review.js";
import { localPendingBinding } from "../../../../fixtures/lane-pending-binding.js";

const headSha = "a".repeat(40);
const repositoryId = "repository";
const lineage = { kind: "candidate", candidateId: canonicalDigest("candidate") } as const;

function attempt(retryGeneration: number, outcome: "stale-target" | "terminal-failure" | "pending",
  changed: boolean, hasRubric: boolean) {
  const attemptId = `operation-${retryGeneration}`;
  const local = localPendingBinding({ operationId: attemptId, headSha, repositoryId });
  return {
    attemptId, retryGeneration, headSha, outcome, logicalPass: 2, changeRequestId: null,
    sourceId: "delegated-agent", terminalProducer: false,
    local: {
      ...local,
      vehicle: { ...local.vehicle, identity: changed ? "another-unit" : local.vehicle.identity },
      ...(hasRubric ? { rubricIdentity: STANDARD_REVIEW_RUBRIC_IDENTITY } : {}),
    },
  };
}

it.each(["neither", "previous", "replacement", "older matching attempts"] as const)(
  "checks the local contract of a consumed retry with %s", changed => {
  const hasRubric = changed !== "older matching attempts";
  const progress = LaneProgressStateSchema.parse({
    schemaVersion: 1, semanticsVersion: "review-operation/v1", operationId: "lane-progress",
    updatedAt: "2026-10-20T12:00:00Z", kind: "lane-progress", lane: "standard", repositoryId, lineage,
    completedPasses: 0,
    attempts: [attempt(0, "stale-target", false, hasRubric), attempt(1, "terminal-failure", changed === "previous", hasRubric)],
  });
  const next = LaneProgressStateSchema.parse({
    ...progress,
    attempts: [...progress.attempts, attempt(2, "pending", changed === "replacement", hasRubric)],
  });
  const retry = () => requireConsumedReviewRetryAttempts(progress, "operation-0", {
    authorizationId: canonicalDigest("authorization"), repositoryId, lane: "standard", lineage, nextPass: 2,
    producedHeadSha: headSha, admissionId: "operation-2", now: progress.updatedAt,
    confirmDispositionSetCurrent: async () => true,
  }, next);

  if (changed === "previous" || changed === "replacement") {
    expect(retry).toThrow(/retain its original admission/u);
  } else {
    expect(retry()).toMatchObject({ original: { attemptId: "operation-0" }, replacement: { attemptId: "operation-2" } });
  }
});
