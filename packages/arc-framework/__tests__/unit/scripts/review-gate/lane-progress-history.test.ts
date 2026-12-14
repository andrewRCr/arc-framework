import { describe, expect, it } from "vitest";

import { CanonicalDigestSchema } from "../../../../src/lib/kernel/index.js";



import { ReviewOperationStateSchema, type ReviewOperationState } from "../../../../src/scripts/review-gate/core/operation-state-schema.js";
import { readCandidateInheritedLaneProgress, readLaneProgress, readLaneProgressAcrossLineage, recordLaneAttempt, laneProgressOperationId } from "../../../../src/scripts/review-gate/lane-progress.js";

import { FrontlineReviewWorkError } from "../../../../src/lib/store/kinds/review/stored-frontline.js";
import { frontlineLaneProgress } from "../../../fixtures/stored-frontline/operations.js";

const digest = (value: string) => CanonicalDigestSchema.parse(value);
const objectId = (character: string): string => character.repeat(40);
function createStore() {
  const records = new Map<string, { version: number; state: ReviewOperationState }>();
  const store = {
    records,
    drift: 0,
    get state(): ReviewOperationState | null {
      return [...records.values()][0]?.state ?? null;
    },
    readOperation: async (operationId: string) => {
      const record = records.get(operationId);
      return { version: record?.version ?? 0, state: record?.state ?? null };
    },
    publishOperation: async (next: ReviewOperationState, expectedVersion: number) => {
      const current = records.get(next.operationId)?.version ?? 0;
      if (expectedVersion !== current + store.drift) throw new Error("version-conflict");
      const version = current + 1;
      records.set(next.operationId, { version, state: next });
      return { version };
    },
    readOperationSnapshot: async () => ({
      status: "complete" as const,
      records: [...records.values()],
    }),
  };
  return store;
}

const attempt = {
  lane: "standard" as const,
  repositoryId: "repo-1",
  changeRequestId: "pull/42",
  headSha: objectId("c"),
  attemptId: "attempt-1",
  sourceId: "coderabbit-pr",
  now: "2026-08-15T12:00:00Z",
};

const frontlineLineage = {
  kind: "candidate" as const,
  candidateId: digest(`sha256:${"1".repeat(64)}`),
};
function readSupersededReviewWithFrontlineOwner(performedId: string) {
  const store = createStore();
  const stored = ReviewOperationStateSchema.parse(JSON.parse(frontlineLaneProgress.bytes).state);
  if (stored.kind !== "lane-progress") throw new Error("Expected stored lane progress");
  const coordinates = { repositoryId: stored.repositoryId, headSha: objectId("e") };
  const operationId = laneProgressOperationId({ ...coordinates, lane: "frontline", lineage: frontlineLineage });
  const dispositionId = digest(`sha256:${"9".repeat(64)}`);
  const state = ReviewOperationStateSchema.parse({ ...stored, operationId, lineage: frontlineLineage,
    attempts: stored.attempts.map(attempt => ({
      ...attempt, outcome: "settled-findings",
      frontline: { ...attempt.frontline, admission: { ...attempt.frontline?.admission, lineage: frontlineLineage } },
      responsePerformance: { schemaVersion: 1, producerId: attempt.attemptId, dispositionSetId: performedId,
        originatingHeadSha: attempt.headSha, producedHeadSha: coordinates.headSha, performedAt: stored.updatedAt },
    })) });
  store.records.set(operationId, { version: 1, state });
  return readCandidateInheritedLaneProgress(store, { ...coordinates, lane: "standard", ancestors: [{
    candidateId: frontlineLineage.candidateId, baseRevision: stored.attempts[0]?.headSha ?? objectId("c"),
    reviewResponseCount: 1, reviewDispositionIds: [dispositionId],
  }] });
}

describe("superseded Candidate review history", () => {
  it("stops successor review when only the frontline ancestor performed the response", async () => {
    await expect(readSupersededReviewWithFrontlineOwner(`sha256:${"9".repeat(64)}`))
      .rejects.toBeInstanceOf(FrontlineReviewWorkError);
  });
  it("asks to restore the standard owner when the frontline ancestor performed a different response", async () => {
    await expect(readSupersededReviewWithFrontlineOwner(`sha256:${"8".repeat(64)}`))
      .rejects.toThrow("its standard lane owner is missing. Restore the shared review operation");
  });
});

describe("lane progress reader", () => {
  it("reports an unrecorded lane distinctly from one that recorded attempts", async () => {
    const store = createStore();
    await expect(readLaneProgress(store, {
      lane: "standard",
      repositoryId: "repo-1",
      headSha: objectId("c"),
    })).resolves.toEqual({ status: "unrecorded" });
  });

  it("projects recorded progress into the driver's pass count and ordered attempts", async () => {
    const store = createStore();
    await recordLaneAttempt(store, { ...attempt, outcome: "rate-limited", consumedPass: false });
    await recordLaneAttempt(store, {
      ...attempt,
      attemptId: "attempt-2",
      sourceId: "codex-pr",
      outcome: "findings",
      consumedPass: true,
    });
    await expect(readLaneProgress(store, {
      lane: "standard",
      repositoryId: "repo-1",
      headSha: objectId("c"),
    })).resolves.toEqual({
      status: "recorded",
      completedPasses: 1,
      completePasses: 0,
      attempts: [
        {
          attemptId: "attempt-1",
          logicalPass: 1,
          retryGeneration: 0,
          changeRequestId: "pull/42",
          headSha: objectId("c"),
          terminalProducer: false,
          sourceId: "coderabbit-pr",
          outcome: "rate-limited",
        },
        {
          attemptId: "attempt-2",
          logicalPass: 1,
          retryGeneration: 0,
          changeRequestId: "pull/42",
          headSha: objectId("c"),
          terminalProducer: true,
          sourceId: "codex-pr",
          outcome: "findings",
        },
      ],
    });
  });

  it("does not read another lane's progress against the same head", async () => {
    const store = createStore();
    await recordLaneAttempt(store, { ...attempt, outcome: "clean", consumedPass: true });
    await expect(readLaneProgress(store, {
      lane: "frontline",
      repositoryId: "repo-1",
      headSha: objectId("c"),
    })).resolves.toEqual({ status: "unrecorded" });
  });

  it("does not read progress recorded against a different head", async () => {
    const store = createStore();
    await recordLaneAttempt(store, { ...attempt, outcome: "clean", consumedPass: true });
    await expect(readLaneProgress(store, {
      lane: "standard",
      repositoryId: "repo-1",
      headSha: objectId("d"),
    })).resolves.toEqual({ status: "unrecorded" });
  });

  it("carries consumed passes across Candidate heads while exposing only current-head attempts", async () => {
    const store = createStore();
    await recordLaneAttempt(store, { ...attempt, outcome: "findings", consumedPass: true });
    await recordLaneAttempt(store, {
      ...attempt,
      headSha: objectId("d"),
      attemptId: "attempt-2",
      sourceId: "codex-pr",
      outcome: "clean",
      consumedPass: true,
    });

    await expect(readLaneProgressAcrossLineage(store, {
      lane: "standard",
      repositoryId: "repo-1",
      headSha: objectId("d"),
      lineageHeadShas: [objectId("c"), objectId("d"), objectId("c")],
    })).resolves.toEqual({
      status: "recorded",
      completedPasses: 2,
      completePasses: 0,
      attempts: [{
        attemptId: "attempt-2",
        logicalPass: 1,
        retryGeneration: 0,
        changeRequestId: "pull/42",
        headSha: objectId("d"),
        terminalProducer: true,
        sourceId: "codex-pr",
        outcome: "clean",
      }],
    });
  });

  it("uses the stable-lineage owner instead of mixing exact-head progress", async () => {
    const store = createStore();
    const lineage = {
      kind: "candidate" as const,
      candidateId: digest(`sha256:${"6".repeat(64)}`),
    };
    await recordLaneAttempt(store, {
      ...attempt,
      lineage,
      sourceId: "delegated-agent",
      outcome: "clean",
      consumedPass: true,
    });
    await recordLaneAttempt(store, {
      ...attempt,
      attemptId: "attempt-2",
      sourceId: "coderabbit-pr",
      outcome: "rate-limited",
      consumedPass: false,
    });

    await expect(readLaneProgressAcrossLineage(store, {
      lane: "standard",
      repositoryId: "repo-1",
      headSha: objectId("c"),
      lineageHeadShas: [objectId("c")],
      lineage,
    })).resolves.toEqual({
      status: "recorded",
      completedPasses: 1,
      completePasses: 0,
      attempts: [
        expect.objectContaining({
          attemptId: "attempt-1",
          sourceId: "delegated-agent",
          outcome: "clean",
        }),
      ],
    });
  });
});
