/** Ordinary Candidate local passes remain discoverable across head and PR creation. */
import { expect, it } from "vitest";
import { createLocalContinuationFixture } from "../../../../fixtures/local-review-continuation.js";
import { assertCandidateHostedReservationPolicyAdmission, assertEvidenceBoundCandidateHostedReservationPolicyAdmission }
  from "../../../../../src/scripts/review-gate/policy/hosted-reservation-admission.js";
import { createStandardReviewReservation } from "../../../../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { queryEarlierReviewAttempts } from "../../../../../src/scripts/review-gate/policy/earlier-review-attempts.js";

it("discovers a Candidate local result without a PR coordinate in its lane record", async () => {
  const local = await createLocalContinuationFixture();
  await local.conclude(local.original, "clean");
  const result = await queryEarlierReviewAttempts({ schemaVersion: 1, repositoryId: local.original.repositoryId,
    repository: "owner/repository", pullRequest: 42, currentHead: "d".repeat(40), lane: "standard",
    sourceId: "delegated-agent", lineage: local.original.lineage },
  { status: "complete", records: [...local.operations.values()] });
  expect(result).toMatchObject({ status: "complete", candidates: [{ sourceKind: "local",
    attemptId: local.original.operationId, priorHead: local.original.target.headSha,
    target: { repository: "owner/repository", pullRequest: 42, headSha: local.original.target.headSha },
    reviewTarget: local.original.target }] });
});

it("holds hosted capacity while an ordinary Candidate local attempt is pending", async () => {
  const local = await createLocalContinuationFixture();
  const state = local.original;
  if (state.lineage.kind !== "candidate") throw new Error("expected Candidate lineage");
  const reservation = createStandardReviewReservation({ candidateId: state.lineage.candidateId,
    sourceId: "codex-pr", sources: ["codex-pr", "delegated-agent"], repository: "owner/repository", headSha: state.target.headSha,
    obligation: { obligation: state.requirement.obligation, reasons: state.requirement.reasons,
      rubricVersion: state.requirement.rubricVersion, rubricDigest: state.requirement.rubricDigest,
      retrigger: state.requirement.retrigger, count: state.requirement.count } });
  const progress = local.laneProgress();
  if (progress === null) throw new Error("expected pending local lane progress");
  expect(() => assertCandidateHostedReservationPolicyAdmission({ reservation, progress,
    discharge: { discharged: false, detail: "The lane requires review.", nextSource: "codex-pr" },
    nextPassContext: { completePasses: 0, convergence: "none", responseDue: false, incremental: null },
    target: { repository: "owner/repository", pullRequest: 42, headSha: state.target.headSha },
    provider: "codex-pr", coverage: "complete", maxPasses: 4, logicalPass: 1,
  })).toThrow(/capacity.*pending/u);
});

it("keeps only finished local progress outside the held hosted pass's source order", async () => {
  const local = await createLocalContinuationFixture();
  const state = local.original;
  if (state.lineage.kind !== "candidate") throw new Error("expected Candidate lineage");
  const target = { repository: "owner/repository", pullRequest: 42, headSha: state.target.headSha };
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = state.requirement;
  const reservation = createStandardReviewReservation({ candidateId: state.lineage.candidateId,
    sourceId: "codex-pr", sources: ["codex-pr"], repository: target.repository, headSha: target.headSha,
    obligation: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } });
  await local.conclude(state, "clean");
  const progress = local.laneProgress();
  const prior = progress?.attempts.at(-1);
  if (progress === null || prior === undefined) throw new Error("expected completed local progress");
  const nextPassContext = { completePasses: 1, convergence: "none", responseDue: false, incremental: null } as const;
  const input = { reservation, progress, nextPassContext, target, provider: "codex-pr", coverage: "complete" as const,
    discharge: { discharged: false, detail: "The lane requires review.", nextSource: "codex-pr" },
    maxPasses: 1, logicalPass: 2 };
  const held = { heldAdditionalPass: true } as const;
  const evidence = { nextPassContext, resultReader: local.resultReader,
    dispositionStore: { readDispositionRecord: async () => null },
    confirmTarget: async () => state.target };

  expect(() => assertCandidateHostedReservationPolicyAdmission(input)).toThrow(/outside the reservation/u);
  await expect(assertEvidenceBoundCandidateHostedReservationPolicyAdmission(input, evidence))
    .rejects.toThrow(/outside the reservation/u);
  expect(() => assertCandidateHostedReservationPolicyAdmission(input, held)).not.toThrow();
  await expect(assertEvidenceBoundCandidateHostedReservationPolicyAdmission(input, { ...evidence, ...held })).resolves.toBeUndefined();

  for (const [attempt, refusal] of [
    [{ ...prior, outcome: "pending", terminalProducer: false }, /capacity.*pending/u],
    [{ ...prior, terminalProducer: false }, /outside the reservation/u],
    [{ ...prior, outcome: "terminal-failure" }, /outside the reservation/u],
  ] as const) {
    const blocked = { ...input, progress: { ...progress, attempts: [attempt] } };
    expect(() => assertCandidateHostedReservationPolicyAdmission(blocked, held)).toThrow(refusal);
    await expect(assertEvidenceBoundCandidateHostedReservationPolicyAdmission(blocked, { ...evidence, ...held })).rejects.toThrow(refusal);
  }
});
