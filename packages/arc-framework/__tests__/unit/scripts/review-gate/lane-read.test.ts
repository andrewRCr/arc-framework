import { OwnerIdentitySchema } from "../../../../src/lib/store/identity.js";
import { LaneProgressStateSchema } from "../../../../src/scripts/review-gate/core/operation-state-schema.js";
import { ReviewOutcomeSchema } from "../../../../src/lib/store/kinds/review/outcome/schema.js";
import { composeReviewDispositionRecord } from "../../../../src/lib/store/kinds/review/evidence/composed-record.js";
import { frontlineLaneProgress } from "../../../fixtures/stored-frontline/operations.js";
import { frontlineOutcome } from "../../../fixtures/review-outcome.js";
import { reviewEvidenceFixture } from "../../../fixtures/review-evidence.js";
/** Lane reads expose source-checked rejections without making review decisions. */
import { expect, it } from "vitest";
import { createLocalDeltaFixture } from "../../../fixtures/local-review-delta.js";
import { approvedRecord } from "../../../fixtures/review-response-proof.js";
import type { LaneProgressState } from "../../../../src/scripts/review-gate/core/operation-state-schema.js";
import { projectReviewLaneRead } from "../../../../src/scripts/review-gate/lane-read.js";

it("returns a Candidate's rejection reason and verification status from its lane owner", async () => {
  const fixture = await createLocalDeltaFixture("Light");
  const delta = await fixture.moveHead(); await fixture.conclude(delta, "findings");
  const producer = await fixture.resultReader.readResult(delta.operationId);
  const record = approvedRecord(producer, [{ sourceVerification: "not-supported", verifiedSeverity: null, disposition: "reject" }]);
  const progress = [...fixture.operations.values()].map(({ state }) => state)
    .filter((state): state is LaneProgressState => state.kind === "lane-progress");
  const before = structuredClone({ progress, record });
  const result = await projectReviewLaneRead({ lineage: delta.lineage, progress, dispositions: [record],
    nextPassContext: { completePasses: 1, convergence: "pending", responseDue: true, incremental: null }, target: delta.target, sources: ["delegated-agent"], ceiling: 4,
    exec: async () => { throw new Error("Git unavailable"); } });
  expect(result).toMatchObject({ state: "ready", payload: { lineage: delta.lineage,
    rejections: [{ lane: "standard", producerId: delta.operationId, findingId: "finding-1", locus: "src/example.ts:1",
      sourceVerification: "not-supported", reason: "The source check established this disposition." }],
    facts: { completePasses: 1 }, nextLooks: { state: "enabled", incremental: null, completePass: "admitted", responseDue: true, refusal: null } } });
  expect({ progress, record }).toEqual(before);
});

it("returns the shared facts and identifies the last clean fix check", async () => {
  const fixture = await createLocalDeltaFixture("Light");
  const delta = await fixture.moveHead(); await fixture.conclude(delta, "clean");
  const owner = fixture.laneProgress();
  if (owner?.kind !== "lane-progress") throw new Error("expected lane owner");
  const result = await projectReviewLaneRead({ lineage: delta.lineage, progress: [owner], dispositions: [],
    nextPassContext: { completePasses: 1, convergence: "converged", responseDue: false, incremental: null }, target: delta.target, sources: ["delegated-agent"], ceiling: 4,
    exec: async () => { throw new Error("Git unavailable"); } });
  expect(result).toMatchObject({ state: "ready", payload: {
    lastLook: { producerId: delta.operationId, coverage: "incremental", outcome: "clean" },
    facts: { completePasses: 1, ceiling: 4,
      fixChecksSinceLastComplete: [{ producerId: delta.operationId, outcome: "clean" }] },
    nextLooks: { state: "enabled", incremental: null, completePass: "admitted", responseDue: false, refusal: null },
  } });
});

it("admits the proven incremental look at the ceiling, and a complete pass there only by override", async () => {
  const fixture = await createLocalDeltaFixture("Light");
  const delta = await fixture.moveHead(); await fixture.conclude(delta, "clean");
  const owner = fixture.laneProgress();
  if (owner?.kind !== "lane-progress") throw new Error("expected lane owner");
  const producer = await fixture.resultReader.readResult(delta.operationId);
  const scope = { schemaVersion: 1 as const, predecessorProducerId: producer.producerId,
    predecessorHeadSha: producer.target.headSha, basisHeadSha: producer.target.headSha,
    headSha: fixture.currentTarget().headSha, requiredFindings: [] };
  const read = (completePasses: number) => projectReviewLaneRead({ lineage: delta.lineage, progress: [owner], dispositions: [],
    nextPassContext: { completePasses, convergence: "unconverged", responseDue: false,
      incremental: { basis: "fix-check", scope } }, target: delta.target, sources: ["delegated-agent"], ceiling: 2,
    exec: async () => { throw new Error("Git unavailable"); } });
  expect((await read(1)).payload).toMatchObject({ nextLooks: { incremental: "fix-check", completePass: "admitted" } });
  expect((await read(2)).payload).toMatchObject({ nextLooks: { incremental: "fix-check", completePass: "ceiling-decision" } });});

it("names a converged look's fix check at the ceiling beside hosted-first sources", async () => {
  const fixture = await createLocalDeltaFixture("Light");
  const delta = await fixture.moveHead(); await fixture.conclude(delta, "findings");
  const owner = fixture.laneProgress();
  if (owner?.kind !== "lane-progress") throw new Error("expected lane owner");
  const producer = await fixture.resultReader.readResult(delta.operationId);
  const scope = { schemaVersion: 1 as const, predecessorProducerId: producer.producerId,
    predecessorHeadSha: producer.target.headSha, basisHeadSha: producer.target.headSha,
    headSha: fixture.currentTarget().headSha, requiredFindings: [] };
  const result = await projectReviewLaneRead({ lineage: delta.lineage, progress: [owner], dispositions: [],
    nextPassContext: { completePasses: 2, convergence: "converged", responseDue: false,
      incremental: { basis: "fix-check", scope } }, target: delta.target, sources: ["codex-pr", "delegated-agent"],
    ceiling: 2, exec: async () => { throw new Error("Git unavailable"); } });
  expect(result.payload).toMatchObject({ nextLooks: { state: "enabled", incremental: "fix-check",
    completePass: "ceiling-decision", responseDue: false, refusal: null } });
});

it("admits no look after a material fix when the configured sources omit the local reviewer", async () => {
  const fixture = await createLocalDeltaFixture("Light");
  const delta = await fixture.moveHead(); await fixture.conclude(delta, "findings");
  const owner = fixture.laneProgress();
  if (owner?.kind !== "lane-progress") throw new Error("expected lane owner");
  const read = (sources: string[]) => projectReviewLaneRead({ lineage: delta.lineage, progress: [owner], dispositions: [],
    nextPassContext: { completePasses: 1, convergence: "unconverged", responseDue: false, incremental: null },
    target: delta.target, sources, ceiling: 4, exec: async () => { throw new Error("Git unavailable"); } });
  expect((await read(["codex-pr"])).payload).toMatchObject({ nextLooks: { completePass: "admitted",
    refusal: { code: "material-fix-local-source-unconfigured" } } });
  expect((await read(["codex-pr", "delegated-agent"])).payload).toMatchObject({ nextLooks: { refusal: null } });
});

it("admits no look on a lane with no standard sources", async () => {
  const fixture = await createLocalDeltaFixture("Light");
  const delta = await fixture.moveHead(); await fixture.conclude(delta, "clean");
  const owner = fixture.laneProgress();
  if (owner?.kind !== "lane-progress") throw new Error("expected lane owner");
  const result = await projectReviewLaneRead({ lineage: delta.lineage, progress: [owner], dispositions: [],
    nextPassContext: { completePasses: 1, convergence: "converged", responseDue: false, incremental: null },
    target: delta.target, sources: [], ceiling: 4, exec: async () => { throw new Error("Git unavailable"); } });
  expect(result.state === "ready" && result.payload.nextLooks).toEqual({ state: "disabled" });
});

it("returns only standard rejections in the Candidate lineage", async () => {
  const fixture = await createLocalDeltaFixture("Light");
  const delta = await fixture.moveHead(); await fixture.conclude(delta, "findings");
  const standard = await fixture.resultReader.readResult(delta.operationId);
  const saved = frontlineLaneProgress.expected;
  const frontline = LaneProgressStateSchema.parse(saved);
  const outcome = ReviewOutcomeSchema.parse(frontlineOutcome({ findings: [{
    findingId: "frontline-finding", sourceOrdinal: 1, severity: "major", locus: "src/legacy.ts:3", evidenceUrlOrId: "source://legacy",
  }] }));
  const approval = composeReviewDispositionRecord(outcome, [reviewEvidenceFixture(outcome, "reject")], OwnerIdentitySchema.parse({ type: "work-item", name: "example", uid: "123e4567-e89b-42d3-a456-426614174099" }));
  const progress = { ...frontline, lineage: delta.lineage,
    attempts: frontline.attempts.map(attempt => ({ ...attempt, attemptId: outcome.attemptId })) };
  const result = await projectReviewLaneRead({ lineage: delta.lineage, progress: [progress, fixture.laneProgress()!],
    dispositions: [approval,
      approvedRecord(standard, [{ sourceVerification: "verified", verifiedSeverity: "minor", disposition: "reject" }])],
    nextPassContext: { completePasses: 1, convergence: "pending", responseDue: true, incremental: null }, target: delta.target, sources: ["delegated-agent"], ceiling: 4,
    exec: async () => { throw new Error("Git unavailable"); } });
  expect(result).toMatchObject({ state: "ready", payload: { rejections: [
    { lane: "standard", findingId: "finding-1", sourceVerification: "verified" },
  ], facts: { completePasses: 1 } } });
});

it("shows only launch-named passes and lists their uncounted fix reads in launch order", async () => {
  const fixture = await createLocalDeltaFixture("Light", 6);
  const check = await fixture.moveHead();
  await fixture.conclude(check, "clean");
  const complete = await fixture.moveHead("f", { requestedCoverage: "complete" });
  await fixture.conclude(complete, "clean");
  const owner = fixture.laneProgress()!;
  const launchedLooks = [check.operationId, complete.operationId].map((producerId, index) =>
    ({ producerId, completePassOrdinal: index === 0 ? undefined : 1 }));
  const result = await projectReviewLaneRead({ lineage: check.lineage,
    progress: [{ ...owner, attempts: [...owner.attempts].reverse() }], dispositions: [],
    nextPassContext: { completePasses: 1, convergence: "converged", responseDue: false, incremental: null },
    launchedLooks, target: complete.target, sources: ["delegated-agent"], ceiling: 4,
    exec: async () => { throw new Error("Git unavailable"); } });
  expect(result.payload).toMatchObject({ facts: { completePasses: 1, ceiling: 4,
    materialTrend: [{ producerId: check.operationId, coverage: "fix-check" },
      { producerId: complete.operationId, coverage: "complete", completePassOrdinal: 1 }],
  } });
  if (result.state === "ready") expect(result.payload.facts.materialTrend).toHaveLength(2);
});
