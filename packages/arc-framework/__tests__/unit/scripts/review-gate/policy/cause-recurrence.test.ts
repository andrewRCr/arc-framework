/** cause recurrence is projected from exact code looks and their source-verified dispositions */
import { expect, it } from "vitest";
import { createLocalContinuationFixture } from "../../../../fixtures/local-review-continuation.js";
import { approvedRecord } from "../../../../fixtures/review-response-proof.js";
import { ApprovedDispositionRecordSchema, currentApprovedDispositionNode, type ApprovedDispositionRecord } from "../../../../../src/scripts/review-gate/core/advisory-records.js";
import { approveDispositionState, createDispositionSet, proposeDispositionSet } from "../../../../../src/scripts/review-gate/core/dispositions.js";
import type { LaneProgressState } from "../../../../../src/scripts/review-gate/core/operation-state-schema.js";
import type { ProposedDispositionSet } from "../../../../../src/scripts/review-gate/core/disposition-records.js";
import { deriveNextPassFacts } from "../../../../../src/scripts/review-gate/policy/next-pass-facts.js";
import { projectReviewCauseHistory } from "../../../../../src/scripts/review-gate/policy/review-cause-history.js";
import { projectProvisionalPassAssessment } from "../../../../../src/scripts/review-gate/runtime/provisional-pass-assessment.js";

type Judgment = Parameters<typeof approvedRecord>[1][number];
const minor = (cause: string, disposition: "fix" | "defer" | "reject" = "defer"): Judgment =>
  ({ sourceVerification: "verified", verifiedSeverity: "minor", cause, disposition });
const major = (cause: string): Judgment => ({ sourceVerification: "verified", verifiedSeverity: "major", cause, disposition: "defer" });

async function history(rows: readonly (readonly Judgment[])[]) {
  const fixture = await createLocalContinuationFixture("whole-target", "Light", undefined, rows.length + 1);
  const looks = [];
  const records: ApprovedDispositionRecord[] = [];
  const progress: LaneProgressState[] = [];
  for (const [index, findings] of rows.entries()) {
    const look = index === 0 ? fixture.original : await fixture.moveHead(index.toString(16));
    await fixture.conclude(look, findings.length === 0 ? "clean" : "findings", undefined,
      findings.map((_, finding) => `finding-${finding + 1}`));
    const result = await fixture.resultReader.readResult(look.operationId);
    const owner = fixture.laneProgress();
    if (owner === null) throw new Error("expected a lane owner");
    looks.push(result);
    progress.push(owner);
    if (findings.length > 0) records.push(approvedRecord(result, findings));
  }
  function facts(proposed?: ProposedDispositionSet) {
    const owners = [...new Map(progress.map(owner => [owner.operationId, owner])).values()];
    return deriveNextPassFacts({ dispositions: records, progress: owners, ...(proposed === undefined ? {} : { proposed }),
      target: fixture.currentTarget(), ceiling: rows.length + 1,
      nextPassContext: { completePasses: rows.length, convergence: "unconverged", responseDue: false, incremental: null },
      exec: async () => { throw new Error("Git statistics unavailable"); } });
  }
  return { facts, looks, records };
}

it("projects separate stops for two causes, deduplicating each cause per look while retaining its findings", async () => {
  const { facts, looks, records } = await history([
    [minor("ordering"), minor("lookup"), minor("ordering")],
    [minor("ordering"), minor("lookup")],
    [minor("ordering"), minor("lookup", "reject")],
  ]);
  const latest = looks.at(-1)!;
  const proposal = proposeDispositionSet(currentApprovedDispositionNode(records.at(-1)!).approvedDisposition.dispositionSet);
  const assessment = projectProvisionalPassAssessment({ proposal, result: latest, lane: "standard",
    admittedLogicalPass: latest.admission.logicalPass, configuredMaxPasses: 4,
    standardFacts: { facts: await facts(proposal), chainAdequate: true, delegatedAgentSelectable: true, standardReviewOff: false } });
  expect(assessment.recurrenceStops).toEqual([
    { cause: "lookup", looks: looks.map(look => ({ producerId: look.producerId, findingIds: ["finding-2"] })) },
    { cause: "ordering", looks: looks.map((look, index) => ({ producerId: look.producerId,
      findingIds: index === 0 ? ["finding-1", "finding-3"] : ["finding-1"] })) },
  ]);
});

it("replaces the recorded current row with a proposal, withdrawing the stop when a revision removes its third instance", async () => {
  const { facts, looks, records } = await history([[minor("lookup")], [minor("lookup")], [minor("lookup")]]);
  const set = currentApprovedDispositionNode(records.at(-1)!).approvedDisposition.dispositionSet;
  const revisedRecord = approvedRecord(looks.at(-1)!, [
    { sourceVerification: "not-supported", verifiedSeverity: null, disposition: "reject" },
  ]);
  const revised = proposeDispositionSet(currentApprovedDispositionNode(revisedRecord).approvedDisposition.dispositionSet);
  expect((await facts(proposeDispositionSet(set))).recurrenceStops).toHaveLength(1);
  expect((await facts(revised)).recurrenceStops).toEqual([]);
});

it("leaves the streak standing across approved fixes of the same cause", async () => {
  const { facts } = await history([[minor("lookup", "fix")], [minor("lookup", "fix")], [minor("lookup", "fix")]]);
  expect((await facts()).recurrenceStops).toMatchObject([{ cause: "lookup" }]);
});

it("ends the streak when a clean look falls between instances", async () => {
  const { facts } = await history([[minor("lookup")], [], [minor("lookup")], [minor("lookup")]]);
  expect((await facts()).recurrenceStops).toEqual([]);
});

it("keeps a cause's streak across fix reads that do not draw it and stops at its third complete pass", async () => {
  const { looks, records } = await history([[minor("lookup", "fix")], [], [minor("lookup", "fix")], [], [minor("lookup", "fix")]]);
  const findings = new Map(records.map(record => [record.operationId,
    currentApprovedDispositionNode(record).approvedDisposition.dispositionSet.findings]));
  const project = (fixReads: boolean) => projectReviewCauseHistory(looks.map((look, index) => ({ producerId: look.producerId,
    findings: findings.get(look.producerId) ?? [], restarts: [], completePass: !fixReads || index % 2 === 0 })));
  expect(project(true).recurrenceStops).toEqual([{ cause: "lookup",
    looks: [looks[0], looks[2], looks[4]].map(look => ({ producerId: look?.producerId, findingIds: ["finding-1"] })) }]);
  expect(project(false).recurrenceStops).toEqual([]);
});

it("leaves a review with only unkeyed findings for the session to count", async () => {
  const unkeyed = { sourceVerification: "verified", verifiedSeverity: "minor", disposition: "defer" } as const;
  const { facts } = await history([[minor("lookup")], [unkeyed], [minor("lookup")], [minor("lookup")]]);
  expect((await facts()).recurrenceStops).toEqual([]);
});

it("retains nonconsecutive material occurrences for the trend across clean looks", async () => {
  const { facts, looks } = await history([[major("lookup")], [], [major("lookup")], [major("lookup")]]);
  const lane = await facts();
  expect(lane.materialTrend.map(look => look.materialCount)).toEqual([1, 0, 1, 1]);
  expect(lane.materialOccurrences).toEqual([{ cause: "lookup",
    looks: [looks[0], looks[2], looks[3]].map(look => ({ producerId: look?.producerId, findingIds: ["finding-1"] })) }]);
  expect(lane.recurrenceStops).toEqual([]);
});

it("starts a cause restarted by a stored scalar approval with the next look", async () => {
  const { facts, looks, records } = await history(Array.from({ length: 6 }, () => [major("lookup")]));
  const record = records[2]!;
  const node = currentApprovedDispositionNode(record);
  const ask = (index: number) => proposeDispositionSet(
    currentApprovedDispositionNode(records[index]!).approvedDisposition.dispositionSet);
  const occurrences = looks.map(({ producerId }) => ({ producerId, findingIds: ["finding-1"] }));

  expect((await facts(ask(2))).recurrenceStops).toEqual([{ cause: "lookup", looks: occurrences.slice(0, 3) }]);
  const approved = approveDispositionState({ proposed: ask(2), approvedBy: "andrew", approvedAt: "2026-09-09T20:00:00Z" });
  records[2] = ApprovedDispositionRecordSchema.parse({ ...record, approvedDispositionLineage: [{
    ...node, approvedDisposition: { ...approved, approval: { ...approved.approval, restartCause: "lookup" } },
  }] });
  expect(currentApprovedDispositionNode(records[2]).approvedDisposition.approval.restartCauses).toEqual(["lookup"]);
  expect(await facts(ask(2))).toMatchObject({
    recurrenceStops: [{ cause: "lookup", looks: occurrences.slice(0, 3) }],
    materialOccurrences: [{ cause: "lookup", looks: occurrences.slice(0, 3) }],
  });
  expect((await facts(ask(3))).recurrenceStops).toEqual([]);
  expect((await facts(ask(4))).recurrenceStops).toEqual([]);
  const sixth = await facts();
  const restarted = [{ cause: "lookup", looks: occurrences.slice(3) }];
  expect(sixth.recurrenceStops).toEqual(restarted);
  expect(sixth.materialOccurrences).toEqual(restarted);
});

it("restarts only the cause the Owner names, including after a successor replaces the approved set", async () => {
  const { facts, records } = await history([
    [minor("lookup"), minor("ordering")], [minor("lookup"), minor("ordering")],
    [minor("lookup"), minor("ordering")],
  ]);
  const record = records[1]!;
  const node = currentApprovedDispositionNode(record);
  const set = node.approvedDisposition.dispositionSet;
  const original = approveDispositionState({ proposed: proposeDispositionSet(set), approvedBy: "andrew",
    approvedAt: "2026-09-09T20:00:00Z", restartCauses: ["lookup"] });
  const { dispositionSetId, ...fields } = set;
  const successorSet = createDispositionSet({ ...fields, findings: fields.findings.map(finding => ({
    ...finding, rationale: "The revision clarifies the source evidence.",
  })) });
  const successor = approveDispositionState({ proposed: proposeDispositionSet(successorSet), approvedBy: "andrew",
    approvedAt: "2026-09-09T21:00:00Z" });
  records[1] = ApprovedDispositionRecordSchema.parse({ ...record, currentDispositionSetId: successorSet.dispositionSetId,
    approvedDispositionLineage: [
      { ...node, approvedDisposition: original, successorDispositionSetId: successorSet.dispositionSetId },
      { ...node, approvedDisposition: successor, predecessorDispositionSetId: dispositionSetId },
    ] });
  expect((await facts()).recurrenceStops?.map(stop => stop.cause)).toEqual(["ordering"]);
});

it("clears every restarted cause's recurrence and material history", async () => {
  const { facts, records } = await history(Array.from({ length: 3 }, () => [major("lookup"), major("ordering")]));
  const record = records[2]!;
  const node = currentApprovedDispositionNode(record);
  const proposed = proposeDispositionSet(node.approvedDisposition.dispositionSet);
  const causes = ["lookup", "ordering"];
  expect((await facts(proposed)).recurrenceStops?.map(stop => stop.cause)).toEqual(causes);
  records[2] = ApprovedDispositionRecordSchema.parse({ ...record, approvedDispositionLineage: [{
    ...node, approvedDisposition: approveDispositionState({ proposed, approvedBy: "andrew",
      approvedAt: "2026-09-09T20:00:00Z", restartCauses: causes }),
  }] });
  expect(await facts()).toMatchObject({ recurrenceStops: [], materialOccurrences: [] });
});
