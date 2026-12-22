/** Caller-owned report judgments render without entering approved disposition identity. */
import { expect, it } from "vitest";
import { fixture, dependencies, policyRequest, localRequest } from "../../../../fixtures/respond-command.js";
import { respondToReviewCommand } from "../../../../../src/scripts/review-gate/runtime/respond-command.js";
import { reviewRespondRemedy } from "../../../../../src/scripts/review-gate/runtime/respond-remedy.js";
import { approveDispositionState } from "../../../../../src/scripts/review-gate/core/dispositions.js";
import { ApprovedDispositionRecordSchema, currentApprovedDispositionNode, type ApprovedDispositionRecord } from "../../../../../src/scripts/review-gate/core/advisory-records.js";

function proposalRequest(records: ReturnType<typeof fixture>) {
  return {
    schemaVersion: 1,
    source: { kind: "attested-local", receiptRef: records.receiptRef },
    proposal: { proposedVerification: "focused", severityGatingPolicy: { minorGating: "record-only" },
      findings: [{ findingId: records.finding.findingId, sourceVerification: "verified", verifiedSeverity: "major",
        verificationRefs: ["source:src/index.ts:7"], disposition: "fix", title: "Repair the branch",
        issue: "The branch mishandles the boundary.", recommendation: "Correct this branch.",
        rationale: "The source confirms the boundary failure.", openQuestions: ["Accept the repair boundary?"] }] },
    report: { tags: [{ findingId: records.finding.findingId, tag: "new-design" }],
      fails: [{ findingId: records.finding.findingId, fails: "Correctness and failure behavior" }],
      triggers: [{ findingId: records.finding.findingId, class: "unusual" }],
      successorRecommendation: "Check the repair before considering another complete pass.",
      reading: { kind: "baseline", rationale: "This is the first look at the branch." } },
  } as const;
}

it("renders caller judgments beside computed facts without changing or storing the approved set", async () => {
  const records = fixture();
  const deps = dependencies(records);
  let stored: ApprovedDispositionRecord | null = null;
  deps.dispositionStore.readDispositionRecord = async () => stored;
  deps.dispositionStore.appendDispositionRecord = async record => {
    stored = record;
    return { dispositionRecordRef: "test:disposition" };
  };
  const request = proposalRequest(records);
  const response = await respondToReviewCommand(request, deps);
  expect(response.state).toBe("awaiting-approval");
  if (response.state !== "awaiting-approval") throw new Error("expected a proposed report");
  const text = response.payload.dispositionReportText;
  expect(text.startsWith("**Standard code review — complete passes 1 of 2, delegated agent (local)** · 🟠 1 major\n\n### F1 — Repair the branch\n\n"
    + "🟠 major · unusual trigger · FIX (new design) · fails Correctness and failure behavior\n")).toBe(true);
  expect(response.payload.showReportWhole).toMatch(/dispositionReportText.*whole.*before you ask/u);
  expect(text.match(/\*\*Decisions\*\*/gu)).toHaveLength(1);
  expect(text).toContain("Correct this branch.\n\n**Detail:** The source confirms the boundary failure.\n\n---\n\n**Decisions**");
  expect(text).toContain(request.report.successorRecommendation);
  expect(text.endsWith("- F1: Accept the repair boundary?\n\nApprove: 1 fix → focused verification → commit → push?"))
    .toBe(true);
  for (const absent of ["provisional", "**Trend:**", "Material trend", request.report.reading.rationale, "advisory"]) {
    expect(text).not.toContain(absent);
  }
  expect(await deps.dispositionStore.readDispositionRecord(records.operation.operationId)).toBeNull();
  const different = await respondToReviewCommand({ ...request, report: { ...request.report,
    tags: [{ findingId: records.finding.findingId, tag: "local-correction" }],
    reading: { kind: "baseline", rationale: "An advisory alternative reading." } } }, deps);
  if (different.state !== "awaiting-approval") throw new Error("expected the alternative report");
  expect(different.payload.proposal).toEqual(response.payload.proposal);
  expect(JSON.stringify(response.payload.proposal)).not.toContain("new-design");
});

it.each([
  { commit: "manual", push: "on-workflow", closer: "Approve: 1 fix → focused verification?" },
  { commit: "on-task-approval", push: "manual", closer: "Approve: 1 fix → focused verification → commit?" },
  { commit: "on-workflow", push: "on-sync", closer: "Approve: 1 fix → focused verification → commit?" },
  { commit: "on-workflow", push: "on-workflow", closer: "Approve: 1 fix → focused verification → commit → push?" },
] as const)("closes with only what approval releases under commit $commit and push $push", async ({ commit, push, closer }) => {
  const records = fixture();
  const deps = dependencies(records);
  deps.readReleaseInterlocks = async () => ({ commit, push });
  const response = await respondToReviewCommand(proposalRequest(records), deps);
  if (response.state !== "awaiting-approval") throw new Error("expected a proposed report");
  const text = response.payload.dispositionReportText;
  expect(text.endsWith(`\n\n${closer}`)).toBe(true);
  expect(text).toContain("**Decisions**\n- After the fix: ");
  expect(text).not.toContain("Approve the complete disposition set");
});

it("asks only for the dispositions when the set fixes nothing", async () => {
  const records = fixture();
  const request = proposalRequest(records);
  const response = await respondToReviewCommand({ ...request,
    proposal: { ...request.proposal, findings: request.proposal.findings.map(finding => ({ ...finding, disposition: "defer" })) },
    report: { ...request.report, tags: [] } }, dependencies(records));
  if (response.state !== "awaiting-approval") throw new Error("expected a proposed report");
  expect(response.payload.dispositionReportText.endsWith("\n\nApprove: 1 defer?")).toBe(true);
});

it.each(["missing tag", "non-fix tag", "foreign tag", "duplicate tag", "missing anchor", "duplicate anchor",
  "missing trigger", "duplicate trigger"])(
  "refuses %s with the finding identity, then accepts the corrected report", async variation => {
    const records = fixture();
    const deps = dependencies(records);
    const request = proposalRequest(records);
    const invalid = variation === "non-fix tag"
      ? { ...request, proposal: { ...request.proposal,
        findings: request.proposal.findings.map(finding => ({ ...finding, disposition: "defer" })) } }
      : { ...request, report: { ...request.report,
        ...(variation === "missing tag" ? { tags: [] }
          : variation === "foreign tag" ? { tags: [...request.report.tags, { findingId: "foreign-finding", tag: "new-design" }] }
            : variation === "duplicate tag" ? { tags: [...request.report.tags, ...request.report.tags] }
              : variation === "missing anchor" ? { fails: [] }
                : variation === "duplicate anchor" ? { fails: [...request.report.fails, ...request.report.fails] }
                  : variation === "missing trigger" ? { triggers: [] }
                    : { triggers: [...request.report.triggers, ...request.report.triggers] }) } };
    await expect(respondToReviewCommand(invalid, deps)).rejects.toMatchObject({ code: "invalid-input",
      message: expect.stringContaining(variation === "foreign tag" ? "foreign-finding" : records.finding.findingId) });
    await expect(respondToReviewCommand(request, deps)).resolves.toMatchObject({ state: "awaiting-approval" });
  },
);

it("returns a named-identity report repair that preserves the retry request", async () => {
  const records = fixture();
  const request = proposalRequest(records);
  const invalid = { ...request, report: { ...request.report, tags: [] } };
  let failure: unknown;
  try { await respondToReviewCommand(invalid, dependencies(records)); } catch (error) { failure = error; }
  const remedy = reviewRespondRemedy(failure, invalid);
  expect(remedy?.text).toContain(records.finding.findingId);
  expect(remedy?.text).toContain("tags");
  expect(remedy?.stdin).toEqual(invalid);
  expect(remedy?.argv).toEqual(["arc", "review", "respond", "-"]);
});

it("stores only advisory tags on first approval and reuses them on replay, including old records without tags", async () => {
  const records = fixture();
  const deps = dependencies(records);
  let stored: ApprovedDispositionRecord | null = null;
  deps.dispositionStore.readDispositionRecord = async () => stored;
  deps.dispositionStore.appendDispositionRecord = async record => {
    stored = record;
    return { dispositionRecordRef: "test:disposition" };
  };
  const request = proposalRequest(records);
  const proposal = await respondToReviewCommand(request, deps);
  if (proposal.state !== "awaiting-approval") throw new Error("expected a proposed report");
  const dispositions = approveDispositionState({ proposed: proposal.payload.proposal,
    approvedBy: records.authority.authorIdentity, approvedAt: "2026-07-23T20:00:00Z" });
  const approval = { schemaVersion: 1, source: request.source, dispositions, policyRequest: policyRequest(records),
    tags: request.report.tags };
  const response = await respondToReviewCommand(approval, deps);
  if (!("dispositionReportText" in response.payload)) throw new Error("expected an approved report");
  const text = response.payload.dispositionReportText;
  const record = await deps.dispositionStore.readDispositionRecord(records.operation.operationId);
  if (record === null) throw new Error("expected the approved response record");
  const node = currentApprovedDispositionNode(record);
  expect(node.advisoryFixTags).toEqual(request.report.tags);
  expect(node.approvedDisposition).toEqual(dispositions);
  expect(node.approvedDisposition.dispositionSet.dispositionSetId)
    .toBe(proposal.payload.proposal.dispositionSet.dispositionSetId);
  expect(text).toContain(`**Approved disposition set ${dispositions.dispositionSet.dispositionSetId}** · focused verification`);
  expect(text).toContain("🟠 major · FIX (new design)\n");
  for (const absent of [" · fails ", "**Decisions**", "**Trend:**", "trigger"]) expect(text).not.toContain(absent);
  expect(response.payload).not.toHaveProperty("showReportWhole");
  expect(JSON.stringify(record)).not.toContain("unusual");
  expect(JSON.stringify(record)).not.toContain(request.report.reading.rationale);
  expect(JSON.stringify(record)).not.toContain(request.report.successorRecommendation);
  const replay = await respondToReviewCommand({ ...approval,
    tags: [{ findingId: records.finding.findingId, tag: "local-correction" }] }, deps);
  expect(replay.payload).toMatchObject({ dispositionReportText: text });
  expect(currentApprovedDispositionNode((await deps.dispositionStore.readDispositionRecord(records.operation.operationId))!)
    .advisoryFixTags).toEqual(request.report.tags);
  stored = ApprovedDispositionRecordSchema.parse({ ...record,
    approvedDispositionLineage: record.approvedDispositionLineage.map(({ advisoryFixTags: _tags, ...oldNode }) => {
      void _tags; return oldNode;
    }) });
  const old = await respondToReviewCommand({ ...approval, tags: undefined }, deps);
  if (!("dispositionReportText" in old.payload)) throw new Error("expected the old record's report");
  expect(old.payload.dispositionReportText).toContain("### F1 — Repair the branch\n\n🟠 major · FIX\n");
  expect(old.payload.dispositionReportText).not.toContain("FIX (new design)");
});

it("requires a tag for each fix at first approval and accepts the corrected approval", async () => {
  const records = fixture();
  const deps = dependencies(records);
  const request = localRequest(records);
  await expect(respondToReviewCommand(request, deps)).rejects.toMatchObject({ code: "invalid-input",
    message: expect.stringContaining(records.finding.findingId) });
  await expect(respondToReviewCommand({ ...request,
    tags: [{ findingId: records.finding.findingId, tag: "local-correction" }] }, deps))
    .resolves.toMatchObject({ state: "ready-to-fix" });
});

it("carries a finding's cause key into the proposed set and its status line, and refuses a malformed key", async () => {
  const records = fixture();
  const deps = dependencies(records);
  const request = proposalRequest(records);
  const [finding] = request.proposal.findings;
  const withCause = (cause: string) => ({ ...request,
    proposal: { ...request.proposal, findings: [{ ...finding, cause }] } });
  const response = await respondToReviewCommand(withCause("boundary-rule"), deps);
  if (response.state !== "awaiting-approval") throw new Error("expected a proposed report");
  expect(response.payload.proposal.dispositionSet.findings[0]).toMatchObject({ cause: "boundary-rule" });
  expect(response.payload.dispositionReportText)
    .toContain("🟠 major · unusual trigger · FIX (new design) · cause `boundary-rule` · fails Correctness and failure behavior\n");
  await expect(respondToReviewCommand(withCause("Boundary rule"), deps)).rejects
    .toMatchObject({ issues: [expect.objectContaining({ path: ["proposal", "findings", 0, "cause"] })] });
});

it("refuses a report that omits trigger classes or names an unknown one, saying what to supply", async () => {
  const records = fixture();
  const request = proposalRequest(records);
  const { triggers: _triggers, ...withoutTriggers } = request.report;
  void _triggers;
  for (const report of [withoutTriggers, { ...request.report, triggers: [{ findingId: records.finding.findingId, class: "rare" }] }]) {
    const failure = await respondToReviewCommand({ ...request, report }, dependencies(records)).catch((error: unknown) => error);
    const message = failure instanceof Error ? failure.message : "";
    for (const named of ["triggers", "seen", "normal-use", "unusual", "contrived"]) expect(message).toContain(named);
  }
});

it("takes no trigger class for a finding the source does not support", async () => {
  const records = fixture();
  const request = proposalRequest(records);
  const unsupported = { ...request, proposal: { ...request.proposal, findings: request.proposal.findings.map(finding => ({ ...finding,
    sourceVerification: "not-supported", verifiedSeverity: null, disposition: "reject" })) }, report: { ...request.report, tags: [] } };
  await expect(respondToReviewCommand(unsupported, dependencies(records))).rejects.toMatchObject({ code: "invalid-input",
    message: expect.stringContaining("report.triggers") });
  const response = await respondToReviewCommand({ ...unsupported, report: { ...unsupported.report, triggers: [] } }, dependencies(records));
  if (response.state !== "awaiting-approval") throw new Error("expected a proposed report");
  expect(response.payload.dispositionReportText).toContain("— · Not supported · reviewer graded 🟠 major · REJECT · fails");
});
