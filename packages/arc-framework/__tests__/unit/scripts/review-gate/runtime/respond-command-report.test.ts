/** Caller-owned report judgments render without entering approved disposition identity. */
import { expect, it, vi } from "vitest";
import { fixture, dependencies, policyRequest, localRequest, activeErrandBinding, errandVehicle, objectId, digest,
  hostedResponseFixture, hostedResult, localResult } from "../../../../fixtures/respond-command.js";
import { approvedRecord } from "../../../../fixtures/review-response-proof.js";
import { respondToReviewCommand, type RespondCommandDependencies } from "../../../../../src/scripts/review-gate/runtime/respond-command.js";
import { reviewRespondRemedy } from "../../../../../src/scripts/review-gate/runtime/respond-remedy.js";
import { approveDispositionState } from "../../../../../src/scripts/review-gate/core/dispositions.js";
import { ApprovedDispositionRecordSchema, currentApprovedDispositionNode, type ApprovedDispositionRecord } from "../../../../../src/scripts/review-gate/core/advisory-records.js";
import { RecordVersionSchema } from "../../../../../src/lib/store/identity.js";
import type { LaneProgressState } from "../../../../../src/scripts/review-gate/core/operation-state-schema.js";
import { deriveNextPassFacts } from "../../../../../src/scripts/review-gate/policy/next-pass-facts.js";
import { continueAfterRespond } from "../../../../../src/scripts/review-gate/review-respond-continuations.js";

import { criteriaFinding } from "../../../../fixtures/review-report-input.js";
import { criteriaPassDispositions, CriteriaResponseProposalSchema } from "../../../../../src/scripts/review-gate/core/adversarial-record-schema.js";
import { reviewReportIdentity } from "../../../../helpers/review-result-reading.js";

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

function launchedProposalRequest(records: ReturnType<typeof fixture>) {
  const request = proposalRequest(records);
  const { proposedVerification, ...proposal } = request.proposal;
  void proposedVerification;
  return { ...request, proposal };
}

const criteriaRecord = {
  rubric: { version: "criteria/v1", digest: digest("criteria rubric") },
  pass: { number: 1, cap: 2 }, stopReason: null, report: "The criteria read found an uncovered case.",
} as const;

it("shows one report with separate criteria and code dispositions", async () => {
  const records = fixture();
  const deps: RespondCommandDependencies = dependencies(records);
  const criteria = {
    launchId: "6e8f3410-6b70-43a3-8470-aaf48c31ae0d",
    record: criteriaRecord,
    findings: [criteriaFinding(records.finding.findingId, "Cover the missing criterion.")],
  };
  deps.readProposalCriteriaLaunch = async () => criteria.launchId;
  const response = await respondToReviewCommand({ ...proposalRequest(records), criteria }, deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload).toMatchObject({ criteria });
  expect(response.payload.dispositionReportText).not.toMatch(reviewReportIdentity);
  expect(response.payload.dispositionReportText).toContain(`**Criteria read** · 1 finding

### ${records.finding.findingId} — The criterion has an uncovered case

🟠 major · triggered in normal use · FIX · fails Success criterion 1

**Finding:** Nothing exercises this case.

**Action:** Cover the missing criterion.

**Detail:** No test reaches the case.

---

**Standard code review`);
  expect(response.payload.dispositionEvidenceText).toContain(`- ${records.finding.findingId} · success criterion 1 · verified at source:src/index.ts:7`);
  expect(response.payload.dispositionReportText).toContain("🟠 1 major");
  expect(response.payload.dispositionReportText.match(/^Approve:/gmu)).toHaveLength(1);
});

it.each(["singleton", "errand"] as const)("shows the code fix reader and runnable ceiling choice for a %s", async vehicleKind => {
  const records = fixture(vehicleKind === "errand" ? errandVehicle : undefined, undefined, {
    kind: "head-bound", vehicleKind, vehicleIdentity: vehicleKind === "errand" ? errandVehicle.claimId : "example",
    headSha: objectId("c"),
  });
  const deps: RespondCommandDependencies = dependencies(records);
  deps.usesLaunchedAuthority = async () => true;
  if (vehicleKind === "errand") deps.resolveActiveErrand = async () => activeErrandBinding();
  deps.readConfiguredLanePolicy = async () => ({ maxPasses: 1, sources: ["codex-pr"] });
  const readFacts = deps.readProvisionalPassFacts;
  deps.readProvisionalPassFacts = async input => ({
    ...await readFacts(input),
    completePassSources: ["codex-pr"],
    fixReader: { kind: "hosted", sources: ["codex-pr"], coverage: "complete", scope: "whole-target" },
  });
  const response = await respondToReviewCommand(launchedProposalRequest(records), deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload.provisionalPassAssessment).toMatchObject({
    fixReader: { kind: "hosted", sources: ["codex-pr"] },
    laneOffer: { completePass: { sources: ["codex-pr"], ceilingOverrideRequired: true } },
  });
  expect(response.payload.dispositionReportText).not.toMatch(reviewReportIdentity);
  expect(response.payload.dispositionReportText).not.toContain("if admitted at the fixed head");
  expect(response.payload.dispositionReportText).toContain("Run another complete review past the limit.");
});

it.each([
  { published: false, command: "arc review pre-publication with standard.additionalPassAuthorization" },
  { published: true, command: "arc review pre-publication with standard.additionalPassAuthorization" },
])("names $command when only the criteria read has fixes (published: $published)", async ({ published, command }) => {
  const records = fixture(undefined, undefined, { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: "example", headSha: objectId("c") });
  const deps: RespondCommandDependencies = dependencies(records);
  const criteria = { launchId: "6e8f3410-6b70-43a3-8470-aaf48c31ae0d", record: criteriaRecord,
    findings: [criteriaFinding("coverage:F1", "Cover the missing criterion.")] };
  const readFacts = deps.readProvisionalPassFacts;
  Object.assign(deps, { usesLaunchedAuthority: async () => true, readProposalCriteriaLaunch: async () => criteria.launchId,
    readConfiguredLanePolicy: async () => ({ maxPasses: 1, sources: ["codex-pr"] }),
    readProvisionalPassFacts: async (input: Parameters<RespondCommandDependencies["readProvisionalPassFacts"]>[0]) => ({
      ...await readFacts(input), completePassSources: ["codex-pr"], published,
      fixReader: { kind: "hosted", sources: ["codex-pr"], coverage: "complete", scope: "whole-target" },
    }),
  });
  const request = launchedProposalRequest(records);
  const response = await respondToReviewCommand({ ...request, criteria,
    proposal: { ...request.proposal, findings: request.proposal.findings.map(finding => ({ ...finding,
      verifiedSeverity: "minor", disposition: "reject", openQuestions: [] })) },
    report: { ...request.report, tags: [] } }, deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload.provisionalPassAssessment).toMatchObject({
    laneOffer: { critical: 0, major: 0, acceptedStop: true, completePass: { sources: ["codex-pr"], ceilingOverrideRequired: true } } });
  expect(response.payload.provisionalPassAssessment.laneOffer?.completePass).toMatchObject({ authorizationCommand: expect.stringContaining(command) });
  expect(response.payload.dispositionReportText).not.toContain(command);
  expect(response.payload.dispositionReportText).toContain("Run another complete review past the limit.");
});

it.each([
  { label: "names the command that stores a review within the limit", facts: { published: false }, command: "arc review resolve with additionalPassAuthorization in the request" },
  { label: "names none where an earlier answer already took the review", facts: { published: false, passHeld: true as const }, command: undefined },
  { label: "names none where it cannot tell whether the change is published", facts: {}, command: undefined },
])("$label, when every finding is declined", async ({ facts, command }) => {
  const records = fixture(errandVehicle, undefined, {
    kind: "head-bound", vehicleKind: "errand", vehicleIdentity: errandVehicle.claimId, headSha: objectId("c"),
  });
  const deps = dependencies(records);
  deps.usesLaunchedAuthority = async () => true;
  deps.resolveActiveErrand = async () => activeErrandBinding();
  deps.readConfiguredLanePolicy = async () => ({ maxPasses: 2, sources: ["delegated-agent"] });
  const readFacts = deps.readProvisionalPassFacts;
  deps.readProvisionalPassFacts = async input => ({ ...await readFacts(input), completePassSources: ["delegated-agent"], ...facts });
  const request = launchedProposalRequest(records);
  const response = await respondToReviewCommand({ ...request,
    proposal: { ...request.proposal, findings: request.proposal.findings.map(finding => ({ ...finding, disposition: "reject" })) },
    report: { ...request.report, tags: [] },
  }, deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  const { laneOffer } = response.payload.provisionalPassAssessment;
  expect(laneOffer).toMatchObject({ completePass: { ceilingOverrideRequired: false } });
  expect(laneOffer?.completePass?.authorizationCommand).toBe(command);
  expect(response.payload.dispositionReportText).toContain("Run another complete review.");
});

it("names the local resolver when the Errand has no pull request", async () => {
  const records = fixture(errandVehicle, undefined, {
    kind: "head-bound", vehicleKind: "errand", vehicleIdentity: errandVehicle.claimId, headSha: objectId("c"),
  });
  const deps = dependencies(records);
  deps.usesLaunchedAuthority = async () => true;
  deps.resolveActiveErrand = async () => activeErrandBinding();
  deps.readConfiguredLanePolicy = async () => ({ maxPasses: 1, sources: ["delegated-agent"] });
  const readFacts = deps.readProvisionalPassFacts;
  deps.readProvisionalPassFacts = async input => ({
    ...await readFacts(input), completePassSources: ["delegated-agent"], published: false,
  });
  const request = launchedProposalRequest(records);
  const response = await respondToReviewCommand({ ...request,
    proposal: { ...request.proposal, findings: request.proposal.findings.map(finding => ({ ...finding, disposition: "reject" })) },
    report: { ...request.report, tags: [] },
  }, deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload.provisionalPassAssessment.laneOffer?.completePass).toMatchObject({
    authorizationCommand: "arc review resolve with additionalPassAuthorization in the request",
  });
  expect(response.payload.dispositionReportText).not.toContain("arc review resolve");
});

it.each(["singleton", "errand"] as const)("reports the cancelled dispatch beside the %s's findings", async vehicleKind => {
  const records = fixture(vehicleKind === "errand" ? errandVehicle : undefined, undefined, {
    kind: "head-bound", vehicleKind, vehicleIdentity: vehicleKind === "errand" ? errandVehicle.claimId : "example",
    headSha: objectId("c"),
  });
  const deps: RespondCommandDependencies = dependencies(records);
  deps.usesLaunchedAuthority = async () => true;
  deps.resolveActiveErrand = async () => vehicleKind === "errand" ? activeErrandBinding() : null;
  const first = { launchId: "6e8f3410-6b70-43a3-8470-aaf48c31ae0d", headSha: records.target.headSha,
    operationId: `local-${"a".repeat(64)}` };
  const cancelled = vehicleKind === "singleton" ? [first] : [first, {
    ...first, launchId: "e09731dd-4ee6-4d94-9901-5899a1b679d3", operationId: `local-${"b".repeat(64)}`,
  }];
  const codeBar = { completeProducerId: "complete-look", throughProducerId: "credited-look", critical: 0, major: 1, localFixReads: true };
  const disclosure = "The reviewer read working-notes.md, which may hold the author's notes.";
  Object.assign(deps, { readProposalClosure: async () => ({ cancelled, codeBar }), readProposalDisclosure: async () => disclosure });
  const response = await respondToReviewCommand(launchedProposalRequest(records), deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload).toMatchObject({ closure: { cancelled, codeBar } });
  const text = response.payload.dispositionReportText;
  const commit = first.headSha.slice(0, 8);
  const review = vehicleKind === "singleton" ? `The local review at ${commit} was`
    : `The local reviews at ${commit} (aaaaaaaa), ${commit} (bbbbbbbb) were`;
  expect(text).toContain(`${disclosure}\n\n${review} cancelled before a result was recorded.`);
  expect(text).not.toMatch(reviewReportIdentity);
  expect(text).not.toContain(first.operationId);
  expect(text).not.toContain("credited-look");
});

it.each(["singleton", "errand"] as const)("shows the stop's independent base and waived fix read for a %s", async vehicleKind => {
  const uid = "6e8f3410-6b70-43a3-8470-aaf48c31ae0d";
  const records = fixture(vehicleKind === "errand" ? errandVehicle : undefined, undefined, {
    kind: "head-bound", vehicleKind, vehicleIdentity: vehicleKind === "errand" ? errandVehicle.claimId : uid,
    headSha: objectId("c"),
  });
  const deps = dependencies(records);
  deps.resolveActiveErrand = async () => vehicleKind === "errand" ? activeErrandBinding() : null;
  const pair = { headSha: records.target.headSha, diffBaseSha: objectId("f") };
  const offer = {
    owner: { type: "work-item", uid, name: "example" }, pair, vehicle: vehicleKind, branch: "feat/example",
    baseRef: records.target.baseRef, baseTipSha: objectId("e"), repositoryId: records.target.repositoryId,
    fixes: [{ kind: "code", dispositionSetId: digest("approved dispositions"), findingIds: [records.finding.findingId] }],
    withdrawals: [], passCount: 1, ...(vehicleKind === "errand" ? { heldPass: digest("extra review") } : {}),
  };
  const stopOffer = { schemaVersion: 1, mode: "review-stop", state: "offered", nextAction: "obtain-owner-acceptance",
    disclosure: { laterHostedFindings: "excluded", anotherCompletePass: "available" }, diagnostics: [],
    payload: { offer, offerReference: "arc-review-stop-offer:v1:offered" } };
  const readFacts = deps.readProvisionalPassFacts;
  Object.assign(deps, { usesLaunchedAuthority: async () => true, readProposalStop: async () => ({ stopOffer }),
    readProvisionalPassFacts: async (input: Parameters<RespondCommandDependencies["readProvisionalPassFacts"]>[0]) => ({
      ...await readFacts(input), completePassSources: ["delegated-agent"], fixReader: { kind: "local", source: "delegated-agent" },
    }),
  });
  const request = launchedProposalRequest(records);
  const response = await respondToReviewCommand(request, deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload).toMatchObject({ stopOffer: { ...stopOffer,
    disclosure: { ...stopOffer.disclosure, fixTerms: expect.stringContaining("Required gates still run.") },
  } });
  expect(continueAfterRespond(request, response)).toMatchObject({
    continuation: { stdin: { reply: { stopOfferReference: stopOffer.payload.offerReference } } },
  });
  expect(response.payload.dispositionReportText).not.toMatch(reviewReportIdentity);
  expect(response.payload.dispositionReportText).toContain(
    `Or stop here: accept the change with its fixes unread.${vehicleKind === "errand" ? " It also ends the extra review chosen earlier." : ""}`);
  expect(response.payload.dispositionReportText).toContain(
    `The stop is measured from ${offer.baseRef} at ${pair.diffBaseSha.slice(0, 8)}, relies on the session's record of what the fixes changed, and excludes later pull-request findings.`);
});

it.each([
  ["asks whether each proposed singleton fix changes a shipped outcome or adds a deferral", "singleton"],
  ["asks neither question about an errand's fix, since nothing reads an errand's answers", "errand"],
] as const)("%s", async (_behavior, vehicleKind) => {
  const records = fixture(vehicleKind === "errand" ? errandVehicle : undefined, undefined, {
    kind: "head-bound", vehicleKind, vehicleIdentity: vehicleKind === "errand" ? errandVehicle.claimId : "example",
    headSha: objectId("c"),
  });
  const deps: RespondCommandDependencies = dependencies(records);
  deps.usesLaunchedAuthority = async () => true;
  deps.resolveActiveErrand = async () => vehicleKind === "errand" ? activeErrandBinding() : null;
  const request = launchedProposalRequest(records);
  const before = await respondToReviewCommand(request, deps);
  expect(before.payload).not.toHaveProperty("postPublicationFixQuestions");
  const readFacts = deps.readProvisionalPassFacts;
  deps.readProvisionalPassFacts = async input => ({ ...await readFacts(input), published: true });
  const after = await respondToReviewCommand(request, deps);
  if (after.state !== "awaiting-approval") throw new Error("expected one proposed report");
  if (vehicleKind === "errand") {
    expect(after.payload).not.toHaveProperty("postPublicationFixQuestions");
    expect(after.payload.dispositionReportText).not.toMatch(/shipped outcome|deferral/u);
    return;
  }
  expect(after.payload).toMatchObject({ postPublicationFixQuestions: [{ read: "code", findingId: records.finding.findingId }] });
  expect(after.payload.dispositionReportText).toContain(
    "Code F1: Does this fix change a shipped outcome or add a deferral? Give both answers.");
});

it.each(["singleton", "errand"] as const)("shows the %s local result's disclosure line only when present", async vehicleKind => {
  const records = fixture(vehicleKind === "errand" ? errandVehicle : undefined, undefined, {
    kind: "head-bound", vehicleKind, vehicleIdentity: vehicleKind === "errand" ? errandVehicle.claimId : "example",
    headSha: objectId("c"),
  });
  const deps = dependencies(records);
  deps.resolveActiveErrand = async () => vehicleKind === "errand" ? activeErrandBinding() : null;
  let line: string | null = null;
  Object.assign(deps, { usesLaunchedAuthority: async () => true, readProposalDisclosure: async () => line });
  const request = launchedProposalRequest(records);
  const ordinary = await respondToReviewCommand(request, deps);
  if (ordinary.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(ordinary.payload.dispositionReportText).not.toContain("The reviewer read");
  line = "The reviewer read working-notes.md, which may hold the author's notes.";
  const exposed = await respondToReviewCommand(request, deps);
  if (exposed.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(exposed.payload).not.toHaveProperty("disclosureLine");
  expect(exposed.payload.dispositionReportText).toContain(line);
});

it.each([
  ["held", "The recorded pull request comparison included the design copy."],
  ["not-held", "The recorded pull request comparison did not include the design copy."],
  ["could-not-read", "Whether the recorded pull request comparison included the design copy is unknown."],
] as const)("qualifies the hosted reader's input by its %s comparison evidence", async (reviewCopyInDiff, rendered) => {
  const hosted = hostedResponseFixture("review-body");
  const { records, attemptRef } = hosted;
  const deps: RespondCommandDependencies = dependencies(records);
  deps.resultReader = { readResult: async () => hostedResult(hosted) };
  deps.readProposalHostedFacts = async () => ({ reviewCopyInDiff });
  const response = await respondToReviewCommand({ ...proposalRequest(records), source: { kind: "hosted", attemptRef } }, deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload).toMatchObject({ reviewCopyInDiff });
  expect(response.payload.dispositionReportText).toContain("The hosted reviewer was given the pull request.");
  expect(response.payload.dispositionReportText).toContain(rendered);
  expect(response.payload).not.toHaveProperty("disclosureLine");
});

it("shows when the standing local review was given an earlier design", async () => {
  const records = fixture();
  const deps = dependencies(records);
  const launchId = "6e8f3410-6b70-43a3-8470-aaf48c31ae0d";
  const codeLaunchId = "e09731dd-4ee6-4d94-9901-5899a1b679d3";
  const earlierCodePasses = [{ kind: "local", launchId: codeLaunchId, attemptId: records.operation.operationId,
    design: [{ part: "spec", version: "before-amendment" }] }];
  Object.assign(deps, { readProposalCriteriaLaunch: async () => codeLaunchId,
    readProposalAmendment: async () => earlierCodePasses });
  const response = await respondToReviewCommand({ ...proposalRequest(records),
    criteria: { launchId, record: criteriaRecord, findings: [] } }, deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload).toMatchObject({ earlierCodePasses: [{ ...earlierCodePasses[0],
    comparison: { diffBaseSha: records.target.diffBaseSha, headSha: records.target.headSha },
  }] });
  expect(response.payload.dispositionReportText).not.toMatch(reviewReportIdentity);
  expect(response.payload.dispositionReportText).toContain("The earlier local code read was given Git coordinates.");
  expect(response.payload.dispositionReportText).toContain("The earlier code review was given an earlier version of the design.");
});

it("shows the three cited looks at a recurrence stop", async () => {
  const records = fixture();
  const deps: RespondCommandDependencies = dependencies(records);
  const readFacts = deps.readProvisionalPassFacts;
  deps.readProvisionalPassFacts = async input => {
    const facts = await readFacts(input);
    return { ...facts, facts: { ...facts.facts, recurrenceStops: [{ cause: "boundary-rule", looks: [
      { producerId: "look-one", findingIds: ["old-finding"] },
      { producerId: "look-two", findingIds: ["second-finding"] },
      { producerId: records.operation.operationId, findingIds: [records.finding.findingId] },
    ] }] } };
  };
  const response = await respondToReviewCommand(proposalRequest(records), deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload.dispositionReportText).toContain(
    "Recurring cause boundary-rule (F1) appeared in 3 looks. Decide whether to restart it.");
  expect(response.payload.dispositionReportText).not.toContain("look-one");
  expect(response.payload.provisionalPassAssessment.recurrenceStops?.[0]?.looks).toHaveLength(3);
});

it("names the earlier pass of a cited finding and refuses a citation that producer cannot resolve", async () => {
  const records = fixture();
  const deps: RespondCommandDependencies = dependencies(records);
  const resultReader = deps.resultReader;
  const current = await resultReader.readResult(records.operation.operationId);
  const earlierFindingId = "earlier:default-value";
  const earlier = { ...current, producerId: "earlier-look", findings: [{ ...records.finding, findingId: earlierFindingId }] };
  deps.resultReader = { readResult: id => id === earlier.producerId ? Promise.resolve(earlier) : resultReader.readResult(id) };
  const request = proposalRequest(records);
  const citing = (earlierFindingId: string) => ({ ...request, report: { ...request.report,
    earlierFindings: [{ findingId: records.finding.findingId, producerId: earlier.producerId, earlierFindingId }],
  } });
  await expect(respondToReviewCommand(citing("missing"), deps)).rejects.toThrow(/earlier-look.*missing.*Retry/isu);
  const response = await respondToReviewCommand(citing(earlierFindingId), deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload.dispositionReportText).toContain(" · repeats F1 from complete pass 1\n");
  expect(response.payload.dispositionReportText).not.toContain("earlier-look");
  expect(response.payload).toMatchObject({ earlierFindings: citing(earlierFindingId).report.earlierFindings });
});

it("renders each group with its producer and resolves identical finding identities in the two reads", async () => {
  const records = fixture();
  const deps: RespondCommandDependencies = dependencies(records);
  const launchId = "6e8f3410-6b70-43a3-8470-aaf48c31ae0d";
  const findingId = records.finding.findingId;
  deps.readProposalCriteriaLaunch = async () => launchId;
  const request = proposalRequest(records);
  const criteria = { launchId, record: criteriaRecord, findings: [criteriaFinding(findingId, "Check the behavior.")] };
  const groups = [
    { groupId: "boundary", title: "Boundary repair", read: "code", findingIds: [findingId] },
    { groupId: "walk", title: "Criteria coverage", read: "criteria", findingIds: [findingId] },
  ];
  const propose = (selected: typeof groups) => respondToReviewCommand({ ...request, criteria,
    report: { ...request.report, groups: selected } }, deps);
  await expect(propose(groups.slice(0, 1))).rejects.toThrow(/criteria.*finding-1.*retry/isu);
  const response = await propose(groups);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  expect(response.payload.dispositionReportText).toContain("Group boundary — Boundary repair");
  expect(response.payload.dispositionReportText).toContain("Group walk — Criteria coverage");
  expect(response.payload).toMatchObject({ ask: { groups: [
    { groupId: "boundary", read: "code", readId: records.operation.operationId, findings: [{ findingId, label: "F1" }] },
    { groupId: "walk", read: "criteria", readId: launchId, findings: [{ findingId, label: findingId }] },
  ] } });
});

it("counts both reads against the write-up limit and prints the named write-ups word for word", async () => {
  const records = fixture();
  const deps: RespondCommandDependencies = dependencies(records);
  const launchId = "6e8f3410-6b70-43a3-8470-aaf48c31ae0d";
  deps.readProposalCriteriaLaunch = async () => launchId;
  const propose = async (criteriaCount: number, over: object = {}) => {
    const ids = Array.from({ length: criteriaCount }, (_, index) => `C${index + 1}`);
    const base = proposalRequest(records);
    return respondToReviewCommand({ ...base, criteria: { launchId, record: criteriaRecord,
      findings: ids.map(id => criteriaFinding(id, `Cover case ${id}.`)) },
    report: { ...base.report, groups: [{ groupId: "gaps", read: "criteria", title: "Uncovered cases", findingIds: ids },
      { groupId: "branch", read: "code", title: "The branch", findingIds: [records.finding.findingId] }] }, ...over }, deps);
  };
  const short = await propose(24);
  if (short.state !== "awaiting-approval") throw new Error("expected one proposed report");
  const written = short.payload.dispositionReportText;
  expect(written.match(/^### /gmu)).toHaveLength(25);
  expect(written).not.toContain("write-ups are left out");

  const long = await propose(25);
  if (long.state !== "awaiting-approval") throw new Error("expected one proposed report");
  const report = long.payload.dispositionReportText;
  expect(report).not.toMatch(/^### |\*\*Finding:\*\*/mu);
  expect(report.match(/^\| (?:C\d+|F\d+) \| /gmu)).toHaveLength(26);
  expect(report).toContain("## Group branch — The branch\n\n| # | Grade | Trigger | Finding | Action |\n|---|---|---|---|---|\n| F1 |");
  expect(report).toContain("\n\n---\n\nThis look has 26 findings, so their write-ups are left out. "
    + "Ask for any of them by number, a whole group, or all of them.\n\n**Decisions**\n\n**Recommended: ");
  expect(long.payload.ask?.groups.flatMap(({ findings }) => findings)).toHaveLength(26);

  const ask = async (writeUps: string[], count = 25) => {
    const answer = await propose(count, { writeUps });
    expect(answer).toMatchObject({ state: "write-ups-rendered", nextAction: "none", payload: { writeUpText: expect.any(String) } });
    return "writeUpText" in answer.payload ? answer.payload.writeUpText : "";
  };
  const section = (heading: string) => written.slice(written.indexOf(heading)).split("\n\n---\n\n")[0];
  const [c2, f1] = [section("### C2 — "), section("### F1 — ")];
  expect(await ask(["C2"])).toBe(c2?.split("\n\n**Standard code review")[0]);
  expect(await ask(["F1"])).toBe(f1);
  expect(await ask(["branch", "C2"])).toBe(`${c2}\n\n---\n\n${f1}`);
  expect((await ask(["gaps"])).match(/^### C/gmu)).toHaveLength(25);
  expect((await ask(["all"])).match(/^### /gmu)).toHaveLength(26);
  await expect(propose(25, { writeUps: ["F9", "C2"] })).rejects.toThrow(/no finding or group named F9\..*writeUps.*retry/su);
  const { reference = "", revision = "" } = long.payload.ask ?? {};
  await expect(propose(25, { writeUps: ["all"], reply: { action: "revise", reference, revision,
    change: { read: "criteria", findingId: "C1", disposition: "reject" } } })).rejects.toThrow(/records no answer\. Remove writeUps/u);
});

it("leaves out the write-up of a decline the lane records, and refuses one it does not", async () => {
  const records = fixture();
  const deps: RespondCommandDependencies = dependencies(records);
  const resultReader = deps.resultReader;
  const current = await resultReader.readResult(records.operation.operationId);
  const looks = ["earlier-look", "other-look"].map(producerId => ({ ...current, producerId,
    findings: ["pass-1-F4", "pass-1-F9"].map(findingId => ({ ...records.finding, findingId })) }));
  deps.resultReader = { readResult: id => {
    const look = looks.find(({ producerId }) => producerId === id);
    return look === undefined ? resultReader.readResult(id) : Promise.resolve(look);
  } };
  const base = proposalRequest(records);
  const request = { ...base, proposal: { ...base.proposal, findings: base.proposal.findings.map(finding => ({ ...finding,
    disposition: "reject", recommendation: "Won't fix: the reason given before still holds.", openQuestions: [] })) },
  report: { ...base.report, tags: [], earlierFindings: [
    { findingId: records.finding.findingId, producerId: "earlier-look", earlierFindingId: "pass-1-F4", declineHolds: true },
    { findingId: records.finding.findingId, producerId: "other-look", earlierFindingId: "pass-1-F9" },
  ] } };
  await expect(respondToReviewCommand(request, deps)).rejects.toThrow(/records no decline of pass-1-F4.*Remove that citation's declineHolds.*retry/su);

  const readFacts = deps.readProvisionalPassFacts;
  const recordDecline = (producerId: string) => {
    deps.readProvisionalPassFacts = async input => ({ ...await readFacts(input), earlierRejections: [{ lane: "standard", producerId,
      findingId: "pass-1-F4", locus: "src/index.ts:7", reason: "Nothing reaches the branch.", sourceVerification: "verified" }] });
  };
  recordDecline("other-look");
  await expect(respondToReviewCommand(request, deps)).rejects.toThrow(/records no decline of pass-1-F4/u);
  recordDecline("earlier-look");
  const response = await respondToReviewCommand(request, deps);
  if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
  const report = response.payload.dispositionReportText;
  expect(report).toContain("| F1 | 🟠 major | unusual | Repair the branch (repeats F4 from complete pass 1) | REJECT |");
  expect(report).not.toMatch(/^### /mu);
  expect(report).toMatch(/Approve: 1 reject.*\?$/u);
  const asked = await respondToReviewCommand({ ...request, writeUps: ["F1"] }, deps);
  expect(asked).toMatchObject({ payload: { writeUpText: expect.stringContaining("**Action:** Won't fix: the reason given before still holds.") } });
});

it("changes one criteria finding's answer, keeps the rest of it, and holds an unsupported one to its rejection", async () => {
  const records = fixture();
  const deps: RespondCommandDependencies = dependencies(records);
  const launchId = "6e8f3410-6b70-43a3-8470-aaf48c31ae0d";
  deps.readProposalCriteriaLaunch = async () => launchId;
  const gap = { ...criteriaFinding("C1", "Cover the case."), tag: "local-correction" };
  const { verifiedSeverity, trigger, ...refuted } = criteriaFinding("C2", "Leave it.", { sourceVerification: "not-supported", disposition: "reject" });
  void verifiedSeverity; void trigger;
  const request = { ...proposalRequest(records), criteria: { launchId, record: criteriaRecord, findings: [gap, refuted] } };
  const edited = async (change: object) => {
    const response = await respondToReviewCommand({ ...request, edits: [{ read: "criteria", ...change }] }, deps);
    if (response.state !== "awaiting-approval") throw new Error("expected one proposed report");
    return response.payload;
  };
  const { tag, ...untagged } = gap;
  void tag;
  expect((await edited({ findingId: "C1", disposition: "reject", recommendation: "Won't fix: nothing reaches it." })).criteria?.findings[0])
    .toEqual({ ...untagged, disposition: "reject", recommendation: "Won't fix: nothing reaches it." });
  const kept = await edited({ findingId: "C1", disposition: "fix" });
  expect(kept.criteria?.findings[0]).toEqual(gap);
  expect(kept.dispositionReportText).toContain("| C2 | — | — | The criterion has an uncovered case | REJECT |");
  expect((await edited({ findingId: "C2", disposition: "reject", recommendation: "Leave it as it is." })).criteria?.findings[1])
    .toMatchObject({ recommendation: "Leave it as it is." });
  await expect(edited({ findingId: "C2", disposition: "fix" })).rejects.toThrow(/does not support finding C2/u);
  await expect(edited({ findingId: "C9", disposition: "fix" })).rejects.toThrow(/no finding C9/u);
});

it("keeps a criteria finding's fault, answer and evidence in the account its pass record holds", () => {
  expect(criteriaPassDispositions(CriteriaResponseProposalSchema.parse({ launchId: "6e8f3410-6b70-43a3-8470-aaf48c31ae0d", record: criteriaRecord,
    findings: [criteriaFinding("C1", "Cover the case.")] }))).toEqual([{ findingId: "C1", action: "fix",
    account: "The criterion has an uncovered case\n\nNothing exercises this case.\n\nCover the case.\n\nNo test reaches the case." }]);
});

it("changes one disposition, recomputes its consequence and rejects a reply to the earlier revision", async () => {
  const records = fixture();
  const deps = dependencies(records);
  const request = proposalRequest(records);
  const firstRequest = { ...request, report: { ...request.report, groups: [
    { groupId: "code", read: "code", title: "Boundary", findingIds: [records.finding.findingId] },
  ] } };
  const first = await respondToReviewCommand(firstRequest, deps);
  if (first.state !== "awaiting-approval" || first.payload.ask === undefined) throw new Error("expected a bound ask");
  const { reference, revision } = first.payload.ask;
  const change = { read: "code", findingId: records.finding.findingId, disposition: "defer" };
  const edited = await respondToReviewCommand({ ...firstRequest, reply: { action: "revise", reference, revision, change } }, deps);
  if (edited.state !== "awaiting-approval" || edited.payload.ask === undefined) throw new Error("expected a revised ask");
  expect(edited.payload.ask.reference).toEqual(reference);
  expect(edited.payload.ask.revision).not.toEqual(revision);
  expect(edited.payload.proposal.dispositionSet.findings[0]).toMatchObject({
    findingId: change.findingId, disposition: "defer",
  });
  expect(edited.payload.provisionalPassAssessment.fixConsequence).toEqual({ kind: "no-fix" });
  const newestRequest = { ...firstRequest, edits: edited.payload.ask.edits };
  const olderReply = { action: "revise", reference, revision,
    change: { ...change, disposition: "reject" } };
  const failure = await respondToReviewCommand({ ...newestRequest, reply: olderReply }, deps).catch((error: unknown) => error);
  expect(failure).toMatchObject({ code: "invalid-input", message: expect.stringContaining(revision) });
  const remedy = reviewRespondRemedy(failure, { ...newestRequest, reply: olderReply });
  expect(remedy?.stdin).toEqual(newestRequest);
  const refreshed = await respondToReviewCommand(remedy?.stdin, deps);
  if (refreshed.state !== "awaiting-approval" || refreshed.payload.ask === undefined) throw new Error("expected the current ask");
  expect(refreshed.payload.ask).toEqual(edited.payload.ask);
  const reply = { ...olderReply, revision: refreshed.payload.ask.revision };
  await expect(respondToReviewCommand({ ...newestRequest, reply }, deps)).resolves.toMatchObject({
    state: "awaiting-approval", payload: { proposal: { dispositionSet: { findings: [
      { findingId: records.finding.findingId, disposition: "reject" },
    ] } } },
  });
  expect(await deps.dispositionStore.readDispositionRecord(records.operation.operationId)).toBeNull();
});

it("refuses a reply when the ceiling choice changes and approves the reissued ask", async () => {
  const records = fixture();
  const deps = dependencies(records);
  const config = deps.readConfiguredLanePolicy;
  const readFacts = deps.readProvisionalPassFacts;
  let ceiling = 1;
  deps.readConfiguredLanePolicy = async lane => ({ ...await config(lane), maxPasses: ceiling });
  deps.readProvisionalPassFacts = async input => ({ ...await readFacts(input),
    completePassSources: ["delegated-agent"], fixReader: { kind: "local", source: "delegated-agent" },
  });
  const proposed = proposalRequest(records);
  const request = { ...proposed, report: { ...proposed.report, groups: [
    { groupId: "code", read: "code", title: "Boundary", findingIds: [records.finding.findingId] },
  ] } };
  const first = await respondToReviewCommand(request, deps);
  if (first.state !== "awaiting-approval" || first.payload.ask === undefined) throw new Error("expected a bound ask");
  const { reference, revision, groups } = first.payload.ask;
  expect(first.payload.provisionalPassAssessment.laneOffer?.completePass).toMatchObject({ ceilingOverrideRequired: true });
  const reply = { action: "approve", reference, revision, groupIds: groups.map(group => group.groupId),
    approval: { approvedBy: records.authority.authorIdentity, approvedAt: "2026-07-23T20:00:00Z" },
    policyRequest: policyRequest(records) };
  ceiling = 2;
  const failure = await respondToReviewCommand({ ...request, reply }, deps).catch((error: unknown) => error);
  expect(failure).toMatchObject({ code: "invalid-input", message: expect.stringContaining(revision) });
  expect(await deps.dispositionStore.readDispositionRecord(records.operation.operationId)).toBeNull();
  const remedy = reviewRespondRemedy(failure, { ...request, reply });
  const refreshed = await respondToReviewCommand(remedy?.stdin, deps);
  if (refreshed.state !== "awaiting-approval" || refreshed.payload.ask === undefined) throw new Error("expected a reissued ask");
  expect(refreshed.payload.ask.reference).toBe(reference);
  expect(refreshed.payload.ask.revision).not.toBe(revision);
  expect(refreshed.payload.proposal).toEqual(first.payload.proposal);
  expect(refreshed.payload.provisionalPassAssessment.laneOffer?.completePass).toMatchObject({ ceilingOverrideRequired: false });
  expect(await respondToReviewCommand({ ...request, reply: { ...reply, revision: refreshed.payload.ask.revision } }, deps))
    .toMatchObject({ state: "ready-to-fix" });
});

it.each(["interrupted", "completed", "revised"] as const)("releases stopped repairs only with the Owner's restart or a revised reply (%s)", async initialSave => {
  const causes = ["lookup", "ordering"];
  const look = (pass: number) => {
    const records = fixture(undefined, undefined, undefined, "whole-target", pass);
    const second = { ...records.finding, findingId: "order-boundary", sourceOrdinal: 2 };
    return { ...records, receipt: { ...records.receipt, findings: [records.finding, second] } };
  };
  const records = look(3);
  const earlier = [look(1), look(2)];
  const dispositions = earlier.map(prior => approvedRecord(localResult(prior),
    causes.map(cause => ({ sourceVerification: "verified", verifiedSeverity: "major", disposition: "defer", cause }))));
  const progress: LaneProgressState = { schemaVersion: 1, semanticsVersion: "review-operation/v1", kind: "lane-progress",
    lane: "standard", operationId: "standard-lane", updatedAt: records.operation.updatedAt,
    repositoryId: records.operation.repositoryId, lineage: records.operation.lineage, completedPasses: 3,
    attempts: [...earlier, records].map(({ operation, target }) => ({
      attemptId: operation.operationId, logicalPass: operation.logicalPass, retryGeneration: 0, changeRequestId: null,
      headSha: target.headSha, terminalProducer: true, sourceId: "delegated-agent", outcome: "findings",
      local: { operationId: operation.operationId, requestId: operation.requestId, vehicle: operation.vehicle, target,
        requestedCoverage: "complete", effectiveCoverage: "complete", scopeMode: operation.scopeMode },
    })) };
  const deps = dependencies(records);
  deps.readConfiguredLanePolicy = async () => ({ sources: ["delegated-agent"], maxPasses: 3 });
  const readFacts = deps.readProvisionalPassFacts;
  deps.readProvisionalPassFacts = async input => {
    const saved = await deps.dispositionStore.readDispositionRecord(records.operation.operationId);
    const facts = await deriveNextPassFacts({ progress: [progress], dispositions: saved === null ? dispositions : [...dispositions, saved],
      proposed: input.proposal, target: records.target, ceiling: input.configuredMaxPasses,
      nextPassContext: { completePasses: 3, convergence: "unconverged", responseDue: false, incremental: null },
      exec: async () => { throw new Error("Git statistics unavailable"); } });
    return { ...await readFacts(input), facts };
  };
  const savePass = vi.fn(async () => undefined);
  if (initialSave === "interrupted") savePass.mockRejectedValueOnce(new Error("pass save failed"));
  deps.readAnsweredPassHold = async () => savePass;
  const base = proposalRequest(records);
  const findings = records.receipt.findings.map(({ findingId }, index) => ({
    ...base.proposal.findings[0], findingId, cause: causes[index],
  }));
  const findingIds = findings.map(({ findingId }) => findingId);
  const forEachFinding = <T extends { findingId: string }>(row: T) => findingIds.map(findingId => ({ ...row, findingId }));
  const request = { ...base, proposal: { ...base.proposal, findings },
    report: { ...base.report, tags: forEachFinding(base.report.tags[0]), fails: forEachFinding(base.report.fails[0]),
      triggers: forEachFinding(base.report.triggers[0]), groups: [{ groupId: "code", read: "code", title: "Repair", findingIds }] } };
  const first = await respondToReviewCommand(request, deps);
  if (first.state !== "awaiting-approval" || first.payload.ask === undefined) throw new Error("expected a bound ask");
  expect(first.payload.provisionalPassAssessment.recurrenceStops).toMatchObject(causes.map(cause => ({ cause })));
  const { reference, revision, groups } = first.payload.ask;
  const policy = policyRequest(records);
  const passes = { exhaustedPassCount: 3, nextPass: 4 };
  const answer = { ...request, reply: { action: "approve", reference, revision, groupIds: groups.map(group => group.groupId),
    approval: { approvedBy: records.authority.authorIdentity, approvedAt: "2026-07-23T20:00:00Z" },
    policyRequest: { ...policy, completedPasses: 3, ceilingOverride: { lane: policy.lane, target: policy.target, ...passes } },
    conditionalNextPassAuthorization: { authorizedBy: records.authority.authorIdentity, ...passes } } };
  await expect(respondToReviewCommand(answer, deps)).rejects.toThrow(/lookup.*ordering.*restart.*revise/isu);
  const partial = { ...answer, reply: { ...answer.reply, approval: { ...answer.reply.approval, restartCauses: ["lookup"] } } };
  await expect(respondToReviewCommand(partial, deps)).rejects.toThrow(/causes: ordering\./iu);
  expect(savePass).not.toHaveBeenCalled();
  expect(await deps.dispositionStore.readDispositionRecord(records.operation.operationId)).toBeNull();
  if (initialSave === "revised") {
    const revised = await respondToReviewCommand({ ...request, reply: { action: "revise", reference, revision,
      change: { read: "code", findingId: "order-boundary", disposition: "defer" } } }, deps);
    if (revised.state !== "awaiting-approval" || revised.payload.ask === undefined) throw new Error("expected the revised ask");
    await expect(respondToReviewCommand({ ...partial, edits: revised.payload.ask.edits,
      reply: { ...partial.reply, revision: revised.payload.ask.revision } }, deps)).resolves.toMatchObject({
      state: "ready-to-fix", payload: { fixAuthorization: { authorizedFindingIds: [records.finding.findingId] } },
    });
    return;
  }
  const restarted = { ...answer, reply: { ...answer.reply, approval: { ...answer.reply.approval, restartCauses: causes } } };
  if (initialSave === "interrupted") {
    await expect(respondToReviewCommand(restarted, deps)).rejects.toThrow("pass save failed");
  } else {
    await expect(respondToReviewCommand(restarted, deps)).resolves.toMatchObject({ state: "ready-to-fix" });
  }
  await expect(respondToReviewCommand(restarted, deps)).resolves.toMatchObject({ state: "ready-to-fix",
    payload: { dispositions: { approval: { restartCauses: causes } } } });
});

it("requires a complete group reply and recovers both approval writes before releasing fixes", async () => {
  const records = fixture();
  const deps: RespondCommandDependencies = dependencies(records);
  const launchId = "6e8f3410-6b70-43a3-8470-aaf48c31ae0d";
  const findingId = records.finding.findingId;
  deps.readProposalCriteriaLaunch = async () => launchId;
  const request = { ...proposalRequest(records), criteria: { launchId, record: criteriaRecord,
    findings: [criteriaFinding(findingId, "Cover the missing criterion.")] } };
  const criteriaEvidence = { key: { activity: "criteria" as const, number: 1 }, version: RecordVersionSchema.parse("criteria-1") };
  let savedCriteria: object | undefined;
  let interrupt: "criteria" | "code" | undefined;
  Object.assign(deps, { recordProposalCriteria: async (criteria: object, approval: object) => {
    const recorded = { criteria, approval };
    if (savedCriteria !== undefined) expect(recorded).toEqual(savedCriteria);
    savedCriteria = recorded;
    if (interrupt === "criteria") throw new Error("Interrupted after the criteria write");
    return criteriaEvidence;
  } });
  const append = deps.dispositionStore.appendDispositionRecord.bind(deps.dispositionStore);
  deps.dispositionStore.appendDispositionRecord = async record => {
    const result = await append(record);
    if (interrupt === "code") throw new Error("Interrupted after the code write");
    return result;
  };
  const first = await respondToReviewCommand(request, deps);
  if (first.state !== "awaiting-approval" || first.payload.ask === undefined) throw new Error("expected a bound ask");
  const { reference, revision } = first.payload.ask;
  const approval = { approvedBy: records.authority.authorIdentity, approvedAt: "2026-07-23T20:00:00Z" };
  const approve = (groupIds: string[]) => respondToReviewCommand({ ...request, reply: {
    action: "approve", reference, revision, groupIds, approval, policyRequest: policyRequest(records),
  } }, deps);
  await expect(approve(["code"])).rejects.toThrow(/criteria.*retry/isu);
  expect(savedCriteria).toBeUndefined();
  expect(await deps.dispositionStore.readDispositionRecord(records.operation.operationId)).toBeNull();
  const all = ["criteria", "code"];
  interrupt = "criteria";
  await expect(approve(all)).rejects.toThrow("Interrupted after the criteria write");
  expect(savedCriteria).toMatchObject({ criteria: request.criteria, approval });
  expect(await deps.dispositionStore.readDispositionRecord(records.operation.operationId)).toBeNull();
  interrupt = "code";
  await expect(approve(all)).rejects.toThrow("Interrupted after the code write");
  const stored = await deps.dispositionStore.readDispositionRecord(records.operation.operationId);
  if (stored === null) throw new Error("expected the recorded code approval");
  interrupt = undefined;
  const released = await approve(all);
  expect(released).toMatchObject({ state: "ready-to-fix", payload: {
    criteriaRecord: criteriaEvidence,
    criteriaFixFindingIds: [findingId],
    fixAuthorization: currentApprovedDispositionNode(stored).fixAuthorization,
  } });
  await expect(approve(all)).resolves.toEqual(released);
});

it("requires both post-publication answers before releasing the approved fix", async () => {
  const records = fixture();
  const deps: RespondCommandDependencies = dependencies(records);
  const readFacts = deps.readProvisionalPassFacts;
  deps.readProvisionalPassFacts = async input => ({ ...await readFacts(input), published: true });
  const request = proposalRequest(records);
  const grouped = { ...request, report: { ...request.report, groups: [
    { groupId: "repair", read: "code", title: "Repair", findingIds: [records.finding.findingId] },
  ] } };
  const offer = await respondToReviewCommand(grouped, deps);
  if (offer.state !== "awaiting-approval" || offer.payload.ask === undefined) throw new Error("expected a bound ask");
  const { reference, revision } = offer.payload.ask;
  const reply = { action: "approve", reference, revision, groupIds: ["repair"], policyRequest: policyRequest(records),
    approval: { approvedBy: records.authority.authorIdentity, approvedAt: "2026-07-23T20:00:00Z" } };
  await expect(respondToReviewCommand({ ...grouped, reply }, deps)).rejects.toThrow(/postPublicationFixAnswers.*finding-1.*retry/isu);
  expect(await deps.dispositionStore.readDispositionRecord(records.operation.operationId)).toBeNull();
  const questions = offer.payload.postPublicationFixQuestions ?? [];
  const postPublicationFixAnswers = questions.map(question => ({ ...question, shippedOutcomeChanged: true, addsDeferral: false }));
  await expect(respondToReviewCommand({ ...grouped, reply: { ...reply, postPublicationFixAnswers } }, deps))
    .resolves.toMatchObject({ state: "ready-to-fix", payload: { postPublicationFixAnswers } });
});

it.each(["interrupted", "completed"] as const)("replays the exact corrected Errand answer after the pass save is %s", async initialSave => {
  const records = fixture(errandVehicle, undefined, {
    kind: "head-bound", vehicleKind: "errand", vehicleIdentity: errandVehicle.claimId, headSha: objectId("c"),
  });
  const deps = dependencies(records);
  deps.resolveActiveErrand = async () => activeErrandBinding();
  deps.usesLaunchedAuthority = async () => true;
  deps.readCandidateLineage = async () => null;
  const savePass = vi.fn(async () => undefined);
  if (initialSave === "interrupted") savePass.mockRejectedValueOnce(new Error("pass save failed"));
  deps.readAnsweredPassHold = async () => savePass;
  const respond = (request: unknown) => respondToReviewCommand(request, deps);
  const readRecord = () => deps.dispositionStore.readDispositionRecord(records.operation.operationId);
  const request = launchedProposalRequest(records);
  const withoutFix = (disposition: "defer" | "reject") => ({
    ...request, proposal: { ...request.proposal, findings: request.proposal.findings.map(finding => ({ ...finding, disposition })) },
    report: { ...request.report, tags: [] },
  });
  const predecessor = await respond(withoutFix("defer"));
  if (predecessor.state !== "awaiting-approval") throw new Error("expected the first proposal");
  const approval = { approvedBy: records.authority.authorIdentity, approvedAt: "2026-07-23T20:00:00Z" };
  const policy = policyRequest(records);
  await expect(respond({ schemaVersion: 1, source: request.source, policyRequest: policy,
    dispositions: approveDispositionState({ proposed: predecessor.payload.proposal, ...approval }) }))
    .resolves.toMatchObject({ state: "settled" });
  const supersedes = { predecessorDispositionSetId: predecessor.payload.proposal.dispositionSet.dispositionSetId, expectedFixPaths: [] };
  const corrected = { ...request, supersedes };
  const offer = await respond(corrected);
  if (offer.state !== "awaiting-approval" || offer.payload.ask === undefined) throw new Error("expected the corrected ask");
  const { reference, revision, groups } = offer.payload.ask;
  const passes = { exhaustedPassCount: 1, nextPass: 2 };
  const answer = { ...corrected, reply: { action: "approve", reference, revision, groupIds: groups.map(group => group.groupId),
    approval, policyRequest: { ...policy, ceilingOverride: { lane: policy.lane, target: policy.target, ...passes } },
    conditionalNextPassAuthorization: { authorizedBy: approval.approvedBy, ...passes } } };
  if (initialSave === "interrupted") {
    await expect(respond(answer)).rejects.toThrow("pass save failed");
    expect((await readRecord())?.approvedDispositionLineage.at(-1)).toMatchObject({ heldPassPending: true, policyProjectionPending: true });
  } else {
    await expect(respond(answer)).resolves.toMatchObject({ state: "ready-to-fix" });
  }
  await expect(respond(answer)).resolves.toMatchObject({ state: "ready-to-fix", payload: { supersession: { status: "replayed" } } });
  expect(savePass).toHaveBeenCalledTimes(2);
  expect((await readRecord())?.approvedDispositionLineage.at(-1)).not.toHaveProperty("heldPassPending");
  expect((await readRecord())?.approvedDispositionLineage.at(-1)).not.toHaveProperty("policyProjectionPending");
  await expect(respond({ ...withoutFix("reject"), supersedes })).resolves.toMatchObject({
    state: "supersession-refused", payload: { reason: "predecessor-not-current" },
  });
});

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
  expect(text).toContain("**Decisions**\n\n**Recommended: Check the repair before considering another complete pass.**\n\n- After the fix: ");
  expect(text).not.toContain("Approve the complete disposition set");
});

it.each([
  { awaits: true, closer: "Approve: 1 fix → focused verification → commit?" },
  { awaits: false, closer: "Approve: 1 fix → focused verification → commit → push?" },
])("closes with the push only where no publication ask is still to release it: $awaits", async ({ awaits, closer }) => {
  const records = fixture();
  const deps = dependencies(records);
  deps.awaitsPublication = async () => awaits;
  const response = await respondToReviewCommand(proposalRequest(records), deps);
  if (response.state !== "awaiting-approval") throw new Error("expected a proposed report");
  expect(response.payload.dispositionReportText.endsWith(`\n\n${closer}`)).toBe(true);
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
