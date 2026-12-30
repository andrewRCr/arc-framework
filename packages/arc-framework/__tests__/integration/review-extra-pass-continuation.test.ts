/** Public extra-pass continuations retain one-pass authority across response and scope transitions. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { evaluatorDisclosureFor } from "../fixtures/evaluator-disclosure.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { approvedRecord } from "../fixtures/review-response-proof.js";
import { renderMetaFile, writeMetaCurrentWorkflow } from "../../src/lib/store/kinds/meta/writers.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { createCandidateAttestation, createCandidateReviewResponseEvidence } from "../../src/lib/work-unit/candidate-attestation.js";
import { writeCandidateRecord, readCandidateRecordVersioned } from "../../src/lib/store/kinds/review/candidate/access.js";
import { writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { projectCandidateReviewBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { readLaneResponsePerformance, recordLaneResponsePerformance, settleLaneAttempt } from "../../src/scripts/review-gate/lane-progress.js";
import { createRepositoryReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { readIncrementalPredecessorResponseEvidence } from "../../src/scripts/review-gate/policy/review-policy-evidence.js";
import { handleReviewPrePublication, handleReviewLocalPrepare, handleReviewLocalAttest, handleReviewReduce } from "../../src/handlers/review.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import type { ReviewLaneJudgment } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import type { ReviewResult } from "../../src/scripts/review-gate/core/review-result.js";
import { useInRepoStore } from "../helpers/in-repo-store-override.js";
import { LocalAttestCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { timeLimit } from "../helpers/time-limit.js";

async function subject() {
  const h = await createReviewRepositoryHarness(); onTestFinished(h.cleanup);
  const selected = h.inRepo;
  useInRepoStore();
  const { cwd } = selected;
  const realExec = selected.exec;
  const exec: GitExec = async (command, args, options) => {
    if (command !== "gh") return realExec(command, args, options);
    if (args[0] === "pr" && args[1] === "list") return { stdout: "[]", stderr: "" };
    throw new Error(`Unexpected host invocation: ${args.join(" ")}`);
  };
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const name = "example", branch = "feat/example";
  const remote = await git("remote", "get-url", "origin");
  await git("remote", "set-url", "origin", "git@github.com:owner/repo.git");
  await git("config", `url.${remote}.insteadOf`, "git@github.com:owner/repo.git");
  await git("config", "arc.identity", "andrew");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    "branch.base: main\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: 1\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/worktree-marker.json\n.arc/user/\n");
  await writeFile(join(cwd, "source.ts"), "export const value = 0;\n");
  await git("add", "."); await git("commit", "-m", "Configure project");
  await git("push", "origin", "main");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "source.ts"), "export const value = 1;\n");
  await git("commit", "-am", "Implement feature");
  const collect = async () => {
    const observed = await collectGitCandidateSubject({ cwd, name, baseBranch: "main", exec });
    if (observed.status !== "collected") throw new Error(observed.detail);
    return observed.target;
  };
  const original = await collect();
  const candidate = { schemaVersion: 1 as const, semanticsVersion: "candidate-attestation/v1" as const,
    subject: original.subject, attestation: createCandidateAttestation({ workUnit: name, subject: original.subject,
      baseRevision: original.revision, attestedBy: "andrew", attestedAt: "2026-10-27T12:00:00Z",
      verificationEvidenceRef: "test://verified" }), transitions: [], lineageAttestations: [] };
  const fields = { state: "Active" as const, owner: "andrew", branch, workClass: "Light" as const, taskList: "tasks-example.md",
    currentWorkflow: "process-task-loop" as const, candidateId: candidate.attestation.candidateId };
  const tasks = "# Task List\n\n## **Phase 1:** Build\n\n### `[x]` **1.1 Complete**\n"
    + "\n## **Phase 2:** Verification\n\n### `[x]` **2.1 Complete verification**\n";
  await mkdir(join(cwd, ".arc/active"), { recursive: true });
  await writeFile(join(cwd, ".arc/active/meta-example.md"), renderMetaFile(name, fields));
  await writeFile(join(cwd, ".arc/active/tasks-example.md"), tasks);
  const store = selected.store!;
  const lookup = lifecycleSuccess(await store.lookup({ kind: "claim", claim: { kind: "work-unit", slug: candidate.attestation.workUnit } }));
  const owner = lookup.reference.owner;
  const input = { ...selected, exec, store, workItem: owner };
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: "2026-10-27T12:00:00Z",
    createdFor: { kind: "work-unit", name } });
  await writeCandidateRecord(cwd, name, candidate, null, { store, owner });
  await writeSubmissionBoundary(cwd, projectCandidateReviewBoundary({ workUnit: name,
    candidateId: candidate.attestation.candidateId, candidateSubjectDigest: candidate.subject.subjectDigest }, 1), null, { store, owner });
  await git("add", ".");
  await git("add", "-f", ".arc/system/.internal/candidates/example.json", ".arc/system/.internal/candidates/example.boundary.json");
  if ((await git("diff", "--cached", "--name-only")) !== "") await git("commit", "-m", "Record Candidate");
  const context = createReviewCompositionContext(input);
  if (context.family.mode !== "in-repo") throw new Error("Expected the in-repo review family");
  const { dispositions } = context.family.ports;
  const reader = createRepositoryReviewResultReader(new RepositoryGitCommonStatePublisher(exec, cwd), input);
  const routingFacts = { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary" };
  const invoke = async (handler: typeof handleReviewLocalPrepare | typeof handleReviewLocalAttest | typeof handleReviewReduce,
    request: unknown) => {
    let output = ""; const exits: number[] = [];
    await handler("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
      write: text => { output += text; }, setExitCode: code => exits.push(code) }, undefined, input);
    expect(exits, output).toEqual([]);
    return JSON.parse(output) as unknown;
  };
  const review = async (judgment: ReviewLaneJudgment, findings = false) => {
    const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { schemaVersion: 1,
      evaluatorIdentity: "independent-reviewer", routingFacts, policyJudgment: judgment,
      coverageAdmission: { requestedCoverage: "complete" } }));
    if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
    const attested = LocalAttestCommandEnvelopeSchema.parse(await invoke(handleReviewLocalAttest,
      localReviewResult(prepared.payload, `run-${prepared.payload.request.logicalPass}`, findings ? [{
        findingId: "finding-1", severity: "major", locus: "source.ts:1", evidenceUrlOrId: "source.ts:1" }] : [])));
    if (attested.state !== "attested-current") throw new Error(JSON.stringify(attested));
    if (!findings) await invoke(handleReviewReduce, { schemaVersion: 1, operationId: prepared.payload.operationId });
    return reader.readResult(prepared.payload.operationId);
  };
  const reviewed = await collect();
  const first = await review({});
  const spent = { exhaustedPassCount: 1, nextPass: 2 };
  const result = await review({ ceilingOverride: spent, additionalPassAuthorization: { headSha: first.target.headSha,
    precedingProducerId: first.producerId, completedPasses: 1, nextPass: 2 } }, true);
  expect(result.admission.logicalPass).toBe(2);
  const approve = async (producer: ReviewResult, severity: "major" | "minor", disposition: "fix" | "defer") => {
    const record = approvedRecord(producer, [{ sourceVerification: "verified", verifiedSeverity: severity, disposition }]);
    await dispositions.appendDispositionRecord(record);
    return record;
  };
  const approval = await approve(result, "major", "fix");
  if (approval === null) throw new Error("Expected approved response");
  await writeFile(join(cwd, "source.ts"), "export const value = 2;\n");
  await git("commit", "-am", "Apply approved fix");
  const fixed = await collect();
  const response = createCandidateReviewResponseEvidence({ candidateId: candidate.attestation.candidateId,
    oldTarget: reviewed, newTarget: fixed, dispositionId: approval.currentDispositionSetId, approvedBy: "andrew",
    appliedBy: "andrew", applicability: "focused", approvedVerification: "focused",
    verificationEvidenceRefs: ["test://fix"], implementationChanged: true });
  const saved = await readCandidateRecordVersioned(cwd, name, { store, owner });
  await writeCandidateRecord(cwd, name, { ...candidate, transitions: [response] }, saved.version, { store, owner });
  await recordLaneResponsePerformance(context.family.ports.inFlight, { lane: "standard", repositoryId: result.repositoryId,
    headSha: result.target.headSha, lineage: result.admission.lineage, attemptId: result.producerId,
    dispositionSetId: approval.currentDispositionSetId, producedHeadSha: fixed.revision, candidateResponseId: response.responseId,
    now: "2026-10-27T12:02:00Z" });
  const meta = lifecycleSuccess(await store.read({ reference: lookup.reference }));
  lifecycleSuccess(await store.write({ action: "put", reference: meta.reference, expected: meta.version,
    placement: { kind: "active" }, content: writeMetaCurrentWorkflow(meta.content, "prepare-work-unit"),
    provenance: { verb: "prepare-work-unit", lifecycleAction: "prepare" } }));
  await git("add", ".");
  await git("commit", "-m", "Record response");
  expect(await readIncrementalPredecessorResponseEvidence(result, context.family.ports.dispositions,
    predecessor => readLaneResponsePerformance(context.family.ports.inFlight, predecessor))).toMatchObject({ status: "performed" });
  const prepublish = async (judgments: unknown, expectedExits: number[] = []) => {
    let output = ""; const exits: number[] = [];
    const options = { selfReview: "settled" as const, lanes: "lanes.json", changeSet: "facts.json" };
    await handleReviewPrePublication(name, options, {
      resolveRoot: () => cwd, readText: async source => JSON.stringify(source === "facts.json"
        ? { changeSetState: "known", ...routingFacts } : judgments), write: text => { output += text; },
      setExitCode: code => exits.push(code) }, undefined, input);
    expect(exits, output).toEqual(expectedExits);
    return JSON.parse(output);
  };
  return { ...input, candidate, result, spent, context, prepublish, invoke, reader, routingFacts, approve };
}

it("public post-fix re-entry omits the consumed complete-pass override", async () => {
  const h = await subject();
  const result = await h.prepublish({ standard: { ceilingOverride: h.spent } });
  expect(result, JSON.stringify(result)).toMatchObject({ locus: "candidate-review-pending", policy: { state: "ready", nextAction: "local-prepare",
    payload: { pass: 3, ceilingOverrideApplied: false } } });
}, timeLimit("derived65685ms"));


it.each(["whole-target", "chunked"] as const)(
  "public additional pass retains its clean %s fix-check predecessor across a scope change", async fromScope => {
  const toScope = fromScope === "whole-target" ? "chunked" : "whole-target";
  const h = await subject();
  const request = { schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts: h.routingFacts,
    policyJudgment: { scopeMode: fromScope } };
  const offer = LocalPrepareCommandEnvelopeSchema.parse(await h.invoke(handleReviewLocalPrepare, request));
  if (offer.state !== "coverage-required") throw new Error(JSON.stringify(offer));
  const coverageAdmission = offer.payload.coverageSelectionAction.choices.find(choice => choice.requestedCoverage === "incremental");
  if (coverageAdmission === undefined) throw new Error("Expected the approved fix-check choice");
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await h.invoke(handleReviewLocalPrepare, { ...request, coverageAdmission }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  await h.invoke(handleReviewLocalAttest, localReviewResult(prepared.payload, "clean-fix-check", [],
    evaluatorDisclosureFor(fromScope)));
  await h.invoke(handleReviewReduce, { schemaVersion: 1, operationId: prepared.payload.operationId });
  const predecessor = await h.reader.readResult(prepared.payload.operationId);
  expect(predecessor).toMatchObject({ admission: { logicalPass: 3, scopeMode: fromScope, effectiveCoverage: "incremental" }, originalOutcome: "clean" });
  const judgment: ReviewLaneJudgment = { scopeMode: toScope,
    additionalPassAuthorization: { precedingProducerId: predecessor.producerId, headSha: predecessor.target.headSha,
      completedPasses: 3, nextPass: 4 } };
  const lanes = () => ({ standard: judgment });
  const result = await h.prepublish(lanes());
  expect(result, JSON.stringify(result)).toMatchObject({ locus: "candidate-review-pending", policy: { state: "ready", nextAction: "local-prepare",
    payload: { pass: 4, scope: toScope, sourceId: "delegated-agent", ceilingOverrideApplied: true } } });
  const successor = LocalPrepareCommandEnvelopeSchema.parse(await h.invoke(handleReviewLocalPrepare, { ...request,
    policyJudgment: judgment, coverageAdmission: { requestedCoverage: "complete" } }));
  expect(successor, JSON.stringify(successor)).toMatchObject({ state: "ready", payload: { request: { logicalPass: 4 } } });
  if (successor.state !== "ready") throw new Error("Expected complete-successor preparation");
  await h.invoke(handleReviewLocalAttest, localReviewResult(successor.payload, "clean-complete-successor", [],
    evaluatorDisclosureFor(toScope)));
  await h.invoke(handleReviewReduce, { schemaVersion: 1, operationId: successor.payload.operationId });
  const completed = await h.reader.readResult(successor.payload.operationId);
  expect(completed).toMatchObject({ admission: { logicalPass: 4, scopeMode: toScope, effectiveCoverage: "complete" } });
  const settled = await h.prepublish({});
  expect(["candidate-convergence-verification-pending", "candidate-publish-ready"]).toContain(settled.locus);
}, timeLimit("derived65685ms"));

it("public additional pass admits the complete successor of a fix check converged on a deferred minor finding", async () => {
  const h = await subject();
  const request = { schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts: h.routingFacts,
    policyJudgment: { scopeMode: "whole-target" } };
  const offer = LocalPrepareCommandEnvelopeSchema.parse(await h.invoke(handleReviewLocalPrepare, request));
  if (offer.state !== "coverage-required") throw new Error(JSON.stringify(offer));
  const coverageAdmission = offer.payload.coverageSelectionAction.choices.find(choice => choice.requestedCoverage === "incremental");
  if (coverageAdmission === undefined) throw new Error("Expected the approved fix-check choice");
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await h.invoke(handleReviewLocalPrepare, { ...request, coverageAdmission }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const attested = LocalAttestCommandEnvelopeSchema.parse(await h.invoke(handleReviewLocalAttest, localReviewResult(prepared.payload,
    "minor-fix-check", [{ findingId: "finding-minor", severity: "minor", locus: "source.ts:1", evidenceUrlOrId: "source.ts:1" }])));
  if (attested.state !== "attested-current") throw new Error(JSON.stringify(attested));
  const predecessor = await h.reader.readResult(prepared.payload.operationId);
  expect(predecessor).toMatchObject({ admission: { logicalPass: 3, effectiveCoverage: "incremental" }, originalOutcome: "findings" });
  const deferred = await h.approve(predecessor, "minor", "defer");
  if (deferred === null) throw new Error("Expected approved response");
  await settleLaneAttempt(h.context.family.ports.inFlight, { lane: "standard", repositoryId: predecessor.repositoryId,
    headSha: predecessor.target.headSha, lineage: predecessor.admission.lineage, attemptId: predecessor.producerId,
    dispositionSetId: deferred.currentDispositionSetId, producedHeadSha: predecessor.target.headSha,
    now: "2026-10-27T12:04:00Z" });
  const lanes = (standard: ReviewLaneJudgment) => ({ standard });
  const judgment: ReviewLaneJudgment = { scopeMode: "whole-target", additionalPassAuthorization: {
    precedingProducerId: predecessor.producerId, headSha: predecessor.target.headSha, completedPasses: 3, nextPass: 4 } };
  const result = await h.prepublish(lanes(judgment));
  expect(result, JSON.stringify(result)).toMatchObject({ locus: "candidate-review-pending", policy: { state: "ready",
    nextAction: "local-prepare", payload: { pass: 4, coverage: "complete", ceilingOverrideApplied: true } } });
  const successor = LocalPrepareCommandEnvelopeSchema.parse(await h.invoke(handleReviewLocalPrepare, { ...request,
    policyJudgment: judgment, coverageAdmission: { requestedCoverage: "complete" } }));
  expect(successor, JSON.stringify(successor)).toMatchObject({ state: "ready", payload: { request: { logicalPass: 4 } } });
}, timeLimit("derived65685ms"));
