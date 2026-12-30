import { handleReviewRespond } from "../../src/handlers/review.js";
import { bindReviewSourceReferenceForInvocation } from "../../src/scripts/review-gate/runtime/source-invocation.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
/** Native Candidate settlement and lane history read portable responses without branch-carried review records. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { seedPrivateDeliveryPlan } from "../helpers/store/private-delivery-plan.js";
import { localOutcome, frontlineOutcome, hostedOutcome } from "../fixtures/review-outcome.js";
import { reviewEvidenceFixture, hostedSettlementFixture } from "../fixtures/review-evidence.js";
import { localPendingBinding } from "../fixtures/lane-pending-binding.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { createCandidateAttestation, createCandidateReviewResponseEvidence, createCandidateLineageAttestation,
  CandidateManagedRecordV1Schema, serializeCandidateManagedRecord } from "../../src/lib/work-unit/candidate-attestation.js";
import { writeCandidateRecord, readCandidateRecord } from "../../src/lib/store/kinds/review/candidate/access.js";
import { projectCandidateReviewBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { createPrePublicationCompositionDependencies } from "../../src/scripts/review-gate/policy/pre-publication-composition.js";
import { createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { DeliveryReviewMemberVehicleSchema } from "../../src/lib/delivery/review-vehicle.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { frontlineCleanOutcome } from "../fixtures/stored-frontline/outcomes-and-decisions.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { createReviewEvidencePort } from "../../src/lib/store/kinds/review/evidence/access.js";
import { composeReviewDispositionRecord } from "../../src/lib/store/kinds/review/evidence/composed-record.js";
import { approveDispositionSet, createDispositionSet } from "../../src/scripts/review-gate/core/dispositions.js";
import { currentApprovedDispositionNode } from "../../src/scripts/review-gate/core/advisory-records.js";
import { publishNativeReviewApproval } from "../../src/scripts/review-gate/runtime/native-review-approval.js";
import { createLineageReviewComposer } from "../../src/scripts/integration/lineage-review-composition.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { recordLaneResponsePerformance, recordLaneAttempt, captureConditionalNextPassAuthorization } from "../../src/scripts/review-gate/lane-progress.js";
import { createCandidateResponseHeadContinuationReader } from "../../src/scripts/review-gate/runtime/candidate-response-head-continuation.js";
import { publishNativeHostedSettlement } from "../../src/scripts/review-gate/runtime/native-hosted-settlement.js";
import { StoredReviewResultReader } from "../../src/scripts/review-gate/hosts/local/stored-result-reader.js";
import { readReviewLane } from "../../src/scripts/review-gate/runtime/lane-read-composition.js";
import { IntegrationBoundaryLocusV2Schema } from "../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { FrontlineReviewWorkError } from "../../src/lib/store/kinds/review/stored-frontline.js";
import { createReviewResponsePort } from "../../src/lib/store/kinds/review/evidence-root-selection/responses.js";
import { timeLimit } from "../helpers/time-limit.js";

async function fixture(kind: "local" | "private-frontline" | "history" | "hosted", retiredSource = false) {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const projectId = "123e4567-e89b-42d3-a456-426614174099";
  await h.reference.seedProject(projectId);
  const primary = await h.reference.seedMeta("example", { owner: "andrew", branch: null }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: "topic/example", linkedAs: "adopted", excluded: [] }],
  });
  await git("config", "arc.identity", "andrew");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "branch.base: main\n");
  await writeFile(join(cwd, "reviewed.txt"), "original\n");
  await git("add", ".");
  await git("commit", "-m", "Configure Candidate fixture");
  const base = await git("rev-parse", "HEAD"), baseTree = await git("rev-parse", "HEAD^{tree}");
  await git("update-ref", "refs/remotes/origin/main", base);
  await git("switch", "-c", "topic/example");
  await writeFile(join(cwd, "reviewed.txt"), "changed\n");
  await git("commit", "-am", "Implement reviewed change");
  const oldHead = await git("rev-parse", "HEAD"), oldTree = await git("rev-parse", "HEAD^{tree}");
  const oldSubject = await collectGitCandidateSubject({ cwd, exec, name: "example", baseBranch: "main" });
  if (oldSubject.status !== "collected") throw new Error(oldSubject.detail);
  const attestation = createCandidateAttestation({ workUnit: "example", subject: oldSubject.target.subject,
    baseRevision: oldHead, attestedBy: "andrew", attestedAt: "2026-10-20T18:00:00Z", verificationEvidenceRef: "verification://root" });
  const initial = CandidateManagedRecordV1Schema.parse({ schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    attestation, subject: oldSubject.target.subject, transitions: [], lineageAttestations: [] });
  const initialStored = await h.reference.seedCandidate(primary.reference.owner, initial);
  const rootTarget = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: projectId, baseRef: "main", diffBaseSha: base, diffBaseTree: baseTree, headSha: oldHead, headTree: oldTree });
  const privateHead = await git("commit-tree", oldTree, "-p", base, "-m", "Private member view");
  const member = DeliveryReviewMemberVehicleSchema.parse({ kind: "delivery-member", workUnitId: "example",
    planId: "123e4567-e89b-42d3-a456-426614174000", deliverableId: canonicalDigest({ member: 1 }), head: privateHead });
  const memberTarget = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "delivery-member",
    repositoryId: projectId, baseRef: "main", diffBaseSha: base, diffBaseTree: baseTree, headSha: privateHead, headTree: oldTree });
  const findings = [{ findingId: "finding-1", severity: "major" as const, locus: "reviewed.txt:1",
    evidenceUrlOrId: "source:reviewed.txt:1", sourceOrdinal: 1 }, ...(kind === "history" ? [{ findingId: "finding-2",
    severity: "major" as const, locus: "reviewed.txt:2", evidenceUrlOrId: "source:reviewed.txt:2", sourceOrdinal: 2 }] : [])];
  const candidate = { workUnit: attestation.workUnit, candidateId: attestation.candidateId };
  const outcome = ReviewOutcomeSchema.parse(kind === "hosted" ? hostedOutcome({ repositoryId: projectId,
    target: { repository: "owner/repo", pullRequest: 42, headSha: oldHead },
    lineage: { kind: "candidate", candidateId: attestation.candidateId }, outcome: "findings",
    findings: [{ findingId: "thread-1", severity: "major", sourceOrdinal: 1, origin: "review-thread",
      threadId: "thread-1", commentId: "comment-1", settlement: "reply-and-resolve", locus: "reviewed.txt:1",
      url: "https://example.invalid/thread-1" }] }) : kind !== "private-frontline" ? localOutcome({ target: rootTarget, findings, outcome: "findings",
    lineage: { kind: "candidate", candidateId: attestation.candidateId }, vehicle: { kind: "work-unit", identity: "example" } })
    : frontlineOutcome({ target: memberTarget, findings, lineage: { kind: "delivery-member", planId: member.planId,
      deliverableId: member.deliverableId, workUnitId: member.workUnitId },
      responseBinding: { candidate: { ...candidate, target: rootTarget }, deliveryMember: member } }));
  const outcomes = createReviewOutcomePort(h.reference.store, primary.reference.owner);
  const evidence = createReviewEvidencePort(h.reference.store, primary.reference.owner);
  const responses = createReviewResponsePort(h.reference.store, primary.reference.owner);
  await outcomes.create(outcome);
  const fixed = reviewEvidenceFixture(outcome, "fix");
  // An older build stored the approval with its request before refusing a `coderabbit-cli` attempt on the standard lane.
  const approved = !retiredSource || fixed.responsePolicyRequest === undefined ? fixed : { ...fixed, responsePolicyRequest: {
    ...fixed.responsePolicyRequest, attempts: fixed.responsePolicyRequest.attempts.map(attempt => ({ ...attempt, sourceId: "coderabbit-cli" })) } };
  const { dispositionSetId: ignored, ...setInput } = approved.dispositionSet;
  void ignored;
  const dispositionSet = kind === "history" ? createDispositionSet({ ...setInput,
    findings: setInput.findings.map(finding => finding.findingId !== "finding-2" ? finding : { ...finding,
      sourceVerification: "not-supported", verifiedSeverity: null, disposition: "reject",
      rationale: "The source does not support this finding." }) }) : approved.dispositionSet;
  const value = { ...approved, dispositionSet, approval: approveDispositionSet({ dispositionSet,
    approvedBy: "andrew", approvedAt: "2026-10-20T18:01:00Z" }), binding: kind !== "private-frontline"
      ? { kind: "candidate" as const, candidate } : { kind: "candidate-member" as const, candidate, deliveryMember: member } };
  const record = composeReviewDispositionRecord(outcome, [value], primary.reference.owner);
  if (kind === "private-frontline") await evidence.create(value);
  else await publishNativeReviewApproval({ outcomes, evidence, record, readProjectId: h.reference.projectId,
    now: () => "2026-10-20T18:01:00Z", responses });
  await writeFile(join(cwd, "reviewed.txt"), "changed and repaired\n");
  await git("commit", "-am", "Apply approved repair");
  const approvedHead = await git("rev-parse", "HEAD");
  const current = await collectGitCandidateSubject({ cwd, exec, name: "example", baseBranch: "main" });
  if (current.status !== "collected") throw new Error(current.detail);
  const response = createCandidateReviewResponseEvidence({ candidateId: attestation.candidateId,
    oldTarget: { revision: oldHead, subject: initial.subject }, newTarget: current.target,
    dispositionId: record.currentDispositionSetId, approvedBy: value.approval.approvedBy,
    appliedBy: value.dispositionSet.proposedBy, applicability: "full", verificationEvidenceRefs: ["verification://fix"], implementationChanged: true });
  const convergence = createCandidateLineageAttestation({ candidateId: attestation.candidateId, responseId: response.responseId,
    target: response.newTarget, scope: "full", attestedBy: "andrew", attestedAt: "2026-10-20T18:02:00Z",
    verificationEvidenceRef: "verification://convergence" });
  await writeCandidateRecord(cwd, "example", { ...initial, transitions: [response], lineageAttestations: [convergence] },
    initialStored.version, { store: h.reference.store, owner: primary.reference.owner });
  return { ...h, cwd, git, primary, record, response, outcome, approvedHead, approvedBase: base,
    invocation: { ...h.native, workItem: primary.reference.owner } };
}

it.each(["local", "hosted"] as const)("continues a native %s fix through only its export commit", async kind => {
  const f = await fixture(kind), context = createReviewCompositionContext(f.invocation);
  if (context.family.mode !== "stored") throw new Error("Expected the native review family");
  const { inFlight, dispositions, outcomes, evidence, responses } = context.family.ports;
  const coordinates = { lane: "standard" as const, repositoryId: f.outcome.target.repositoryId,
    headSha: f.outcome.target.headSha, lineage: f.outcome.lineage, attemptId: f.outcome.attemptId,
    dispositionSetId: f.record.currentDispositionSetId, now: "2026-10-20T18:03:00Z" };
  const grant = kind === "local" ? await captureConditionalNextPassAuthorization(inFlight, { ...coordinates,
    producerId: f.outcome.attemptId, authorizedBy: "andrew", exhaustedPassCount: f.outcome.logicalPass,
    nextPass: f.outcome.logicalPass + 1 }) : null;
  await recordLaneResponsePerformance(inFlight, { ...coordinates, producedHeadSha: f.approvedHead,
    candidateResponseId: f.response.responseId });
  await mkdir(join(f.cwd, ".arc/specs/example"), { recursive: true });
  await writeFile(join(f.cwd, ".arc/specs/example/spec-example.md"), "# Reviewed design\n");
  await f.git("add", ".arc/specs/example/spec-example.md");
  await f.git("commit", "-m", "Copy the reviewed design");
  const headSha = await f.git("rev-parse", "HEAD");
  const proof = createCandidateResponseHeadContinuationReader({ cwd: f.cwd, exec: f.native.exec,
    operationStore: inFlight, dispositionStore: dispositions });
  if (kind === "local") {
    if (grant === null) throw new Error("Expected conditional authority");
    const admission = await recordLaneAttempt(inFlight, { ...coordinates, headSha, attemptId: "next-native-look",
      logicalPass: f.outcome.logicalPass + 1, changeRequestId: null, sourceId: "delegated-agent",
      outcome: "pending", consumedPass: false, local: localPendingBinding({ operationId: "next-native-look",
        repositoryId: coordinates.repositoryId, headSha }), conditionalPendingAdmission: {
        authorizationId: grant.authorizationId, repositoryId: coordinates.repositoryId, lane: "standard",
        lineage: f.outcome.lineage, producedHeadSha: headSha, nextPass: f.outcome.logicalPass + 1,
        admissionId: "next-native-look", now: coordinates.now, confirmResponseHeadContinuation: proof,
        confirmDispositionSetCurrent: async (producer, id) => {
          const current = await evidence.read(id);
          return current?.value.dispositionSet.producerId === producer && current.value.successorDispositionSetId === null;
        } } });
    expect(admission.attempts.find(attempt => attempt.attemptId === "next-native-look"))
      .toMatchObject({ headSha, admittedBy: grant.authorizationId });
  } else {
    if (f.outcome.hosted === undefined) throw new Error("Expected hosted response facts");
    const receipt = hostedSettlementFixture().entry;
    await publishNativeHostedSettlement({ outcomes, evidence, readProjectId: f.reference.projectId,
      producerId: f.outcome.attemptId, confirmResponseHeadContinuation: proof, settlement: { ...receipt,
        disposition: "fix",
        dispositionSetId: f.record.currentDispositionSetId, target: f.outcome.hosted.target,
        fixTarget: { ...f.outcome.hosted.target, headSha } }, responses });
    expect(await new StoredReviewResultReader({ responses, readProjectId: f.reference.projectId }).readResult(f.outcome.attemptId)).toMatchObject({ settled: true });
  }
}, timeLimit("derived43790ms"));

it("stops checkpoint composition for a Candidate's named frontline response after its fix was recorded", async () => {
  const f = await fixture("private-frontline");
  await expect(createLineageReviewComposer(f.invocation)("example", f.approvedHead, f.approvedBase))
    .rejects.toBeInstanceOf(FrontlineReviewWorkError);
}, timeLimit("derived43790ms"));

it("refuses a live response to the retained frontline record of a private member", async () => {
  const f = await fixture("private-frontline");
  const outcomeRef = await bindReviewSourceReferenceForInvocation(f.invocation, {
    kind: "frontline", operationId: f.outcome.attemptId, durableRef: f.outcome.attemptId,
  });
  const node = currentApprovedDispositionNode(f.record);
  const request = withReviewReport({ schemaVersion: 1, source: { kind: "frontline", outcomeRef },
    dispositions: node.approvedDisposition, policyRequest: node.responsePolicyRequest });
  let output = "";
  const exits: number[] = [];
  await handleReviewRespond("-", { resolveRoot: () => f.cwd, readText: async () => JSON.stringify(request),
    write: text => { output += text; }, setExitCode: code => exits.push(code) }, undefined, f.invocation);
  expect(exits, output).toEqual([1]);
  expect(JSON.parse(output)).toMatchObject({ error: { code: "invalid-input", message: new FrontlineReviewWorkError().message } });
}, timeLimit("derived43790ms"));

it("stops checkpoint composition before saving a plan whose approved request names a coderabbit-cli attempt", async () => {
  const f = await fixture("local", true);
  expect(currentApprovedDispositionNode(f.record).responsePolicyRequest.attempts).toMatchObject([{ sourceId: "coderabbit-cli" }]);
  const before = await f.reference.store.version();
  await expect(createLineageReviewComposer(f.invocation)("example", f.approvedHead, f.approvedBase))
    .rejects.toBeInstanceOf(FrontlineReviewWorkError);
  expect(await f.reference.store.version()).toEqual(before);
}, timeLimit("derived43790ms"));

it("composes native local settlement from its outcome and policy snapshot without an operation record", async () => {
  const f = await fixture("local");
  const before = await f.reference.store.version();
  const result = await createLineageReviewComposer(f.invocation)("example", f.approvedHead, f.approvedBase);
  if (f.record.source.kind !== "attested-local") throw new Error("expected local source");
  expect(result).toMatchObject({ dispositionIds: [f.record.currentDispositionSetId], actions: [{ channel: "review-response",
    originTarget: f.outcome.target, fixTarget: { headSha: f.approvedHead }, request: {
      source: { kind: "attested-local", receiptRef: f.record.source.receiptRef },
      policyRequest: currentApprovedDispositionNode(f.record).responsePolicyRequest } }] });
  expect(result.actions).toHaveLength(1);
  expect(await f.reference.store.version()).toEqual(before);
}, timeLimit("derived43790ms"));

it("composes standard Candidate settlement beside unrelated stored frontline history", async () => {
  const f = await fixture("local");
  const { store } = f.reference, { owner } = f.primary.reference;
  const pinned = ReviewOutcomeSchema.parse(JSON.parse(frontlineCleanOutcome.bytes));
  const history = ReviewOutcomeSchema.parse(frontlineOutcome({ target: pinned.target, findings: [{
    findingId: "historical", severity: "minor", locus: "src/historical.ts:1", evidenceUrlOrId: "finding:historical",
    sourceOrdinal: 1,
  }] }));
  await createReviewOutcomePort(store, owner).create(history);
  await createReviewEvidencePort(store, owner).create(reviewEvidenceFixture(history));
  const baseline = await store.version();

  const result = await createLineageReviewComposer(f.invocation)("example", f.approvedHead, f.approvedBase);
  expect(result).toMatchObject({ dispositionIds: [f.record.currentDispositionSetId],
    actions: [{ channel: "review-response", request: { source: { kind: "attested-local" } } }] });
  expect(result.actions).toHaveLength(1);
  expect(await store.version()).toEqual(baseline);
}, timeLimit("derived43790ms"));

it("keeps imported Candidate subject identity when its old tracked projections remain on the branch", async () => {
  const f = await fixture("local");
  const record = await readCandidateRecord(f.cwd, "example", { store: f.reference.store, owner: f.primary.reference.owner });
  if (record === null) throw new Error("Expected the imported Candidate");
  await mkdir(join(f.cwd, ".arc/system/.internal/candidates"), { recursive: true });
  await writeFile(join(f.cwd, ".arc/system/.internal/candidates/example.json"), serializeCandidateManagedRecord(record));
  await writeFile(join(f.cwd, ".arc/system/.internal/candidates/example.boundary.json"), JSON.stringify(
    projectCandidateReviewBoundary({ workUnit: "example", candidateId: record.attestation.candidateId,
      candidateSubjectDigest: f.response.newTarget.subject.subjectDigest })));
  await f.git("add", ".arc/system/.internal/candidates");
  await f.git("commit", "-m", "Retain tracked projections");
  expect(await createPrePublicationCompositionDependencies(f.invocation).readCandidate("example"))
    .toMatchObject({ status: "current", candidateId: record.attestation.candidateId,
      subjectDigest: f.response.newTarget.subject.subjectDigest });
}, timeLimit("derived43790ms"));

it("reads native lane history with a rejection, two completed looks, and one complete pass without changing facts", async () => {
  const f = await fixture("history");
  await seedPrivateDeliveryPlan(f.cwd, f.native.exec, "example");
  const context = createReviewCompositionContext(f.invocation);
  if (context.family.mode !== "stored") throw new Error("expected native family");
  await recordLaneResponsePerformance(context.family.ports.inFlight, { lane: "standard", repositoryId: f.outcome.target.repositoryId,
    headSha: f.outcome.target.headSha, lineage: f.outcome.lineage, attemptId: f.outcome.attemptId,
    dispositionSetId: f.record.currentDispositionSetId, producedHeadSha: f.approvedHead,
    candidateResponseId: f.response.responseId, now: "2026-10-20T18:03:00Z" });
  const tree = (await f.native.exec("git", ["rev-parse", "HEAD^{tree}"], { cwd: f.cwd })).stdout.trim();
  const { targetId: ignored, ...coordinates } = f.outcome.target;
  void ignored;
  const target = createReviewTarget({ ...coordinates, headSha: f.approvedHead, headTree: tree });
  const followUp = ReviewOutcomeSchema.parse(localOutcome({ target, lineage: f.outcome.lineage, logicalPass: 2,
    coverageAdmission: { requestedCoverage: "incremental", correctionScope: { schemaVersion: 1,
      predecessorProducerId: f.outcome.attemptId, predecessorHeadSha: f.outcome.target.headSha,
      basisHeadSha: f.outcome.target.headSha, headSha: f.approvedHead,
      requiredFindings: [{ producerId: f.outcome.attemptId, findingId: "finding-1", locus: "reviewed.txt:1" }] } } }));
  await context.family.ports.outcomes.create(followUp);
  await f.reference.seedBoundary(f.primary.reference.owner, IntegrationBoundaryLocusV2Schema.parse({ schemaVersion: 2,
    mode: "pre-publication-review", workUnit: "example", candidateId: f.response.candidateId,
    candidateSubjectDigest: f.response.oldTarget.subject.subjectDigest, locus: "candidate-review-pending", reservation: null,
    nextAction: { kind: "run-self-review", command: "self-review", interactionText: "Review the Candidate." } }));
  const exec: GitExec = async (command, args, options) => {
    if (command !== "gh") return f.native.exec(command, args, options);
    if (args[0] === "repo" && args[1] === "view") return { stdout: '{"nameWithOwner":"owner/repo"}', stderr: "" };
    if (args[0] === "pr" && args[1] === "list") return { stdout: "[]", stderr: "" };
    throw new Error(`Unexpected GitHub observation: ${args.join(" ")}`);
  };
  const before = await f.reference.store.version();
  const input = { ...f.native, exec };
  const result = await readReviewLane({ schemaVersion: 1 }, input);
  expect(result).toMatchObject({ state: "ready", payload: { rejections: [{ findingId: "finding-2",
    sourceVerification: "not-supported", reason: "The source does not support this finding." }],
    facts: { completePasses: 1, materialTrend: [{ logicalPass: 1, coverage: "complete" }, { logicalPass: 2, coverage: "fix-check" }] },
    lastLook: { producerId: followUp.attemptId, coverage: "incremental", outcome: "clean" } } });
  expect(await readReviewLane({ schemaVersion: 1 }, input)).toEqual(result);
  expect(await f.reference.store.version()).toEqual(before);
  for (const namespace of ["operations", "outcomes", "evidence"] as const)
    expect(await context.publisher.list({ root: "review-gate", namespace })).toEqual([]);
}, timeLimit("derived43790ms"));
