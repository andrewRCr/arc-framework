/** Review authority retains one manifest while live selectors change between dependent reads. */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createUserIOContext } from "../../src/lib/io-context.js";
import { publishCandidateWithReviewBoundary } from "../../src/handlers/lifecycle-delivery-review.js";
import { collectCandidateSubjectTarget } from "../helpers/candidate-subject.js";
import { createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { writeCandidateRecord } from "../../src/lib/store/kinds/review/candidate/access.js";
import { writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { readLifecycleMetaFields, recordPut } from "../../src/lib/store/lifecycle-write.js";
import { boundaryV2Fixture } from "../fixtures/review-boundary.js";
import { IntegrationBoundaryLocusV2Schema } from "../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { StoredReviewResultReader } from "../../src/scripts/review-gate/hosts/local/stored-result-reader.js";
import { bindNativeReviewOperationReference } from "../../src/scripts/review-gate/core/review-operation-reference.js";
import { reviewEvidenceFixture } from "../fixtures/review-evidence.js";
import { publishNativeConditionalPass } from "../../src/scripts/review-gate/runtime/native-conditional-pass.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { reviewOutcomeKey } from "../../src/lib/store/kinds/review/outcome/key.js";
import { bindReviewSourceReference } from "../../src/scripts/review-gate/core/review-source-reference.js";
import { handleReviewReduce, handleReviewRespond } from "../../src/handlers/review.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { makeGitExec } from "../helpers/integration.js";
import { expect, it, vi } from "vitest";
import { competingReviewRoots } from "../helpers/store/competing-review-roots.js";
import { success } from "../helpers/store/suite-tools.js";
import { runReviewRootRepair } from "../../src/lib/store/review-root-repair.js";
import { createReviewEvidencePort } from "../../src/lib/store/kinds/review/evidence/access.js";
import { createReviewResponsePort } from "../../src/lib/store/kinds/review/evidence-root-selection/responses.js";
import type { Store } from "../../src/lib/store/contract.js";
import type { ListInput } from "../../src/lib/store/read.js";
import type { OwnerIdentity } from "../../src/lib/store/identity.js";
import { FrontlineReviewWorkError } from "../../src/lib/store/kinds/review/stored-frontline.js";
import { deriveReviewReadinessBinding } from "../../src/lib/store/kinds/review/integration-boundary/readiness.js";
import { laneSubjectOwner } from "../../src/scripts/review-gate/core/lane-admission.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { publishNativeReviewPerformance } from "../../src/scripts/review-gate/runtime/native-review-performance.js";

type Reader = "composed-key" | "composed-list" | "native-key" | "native-list";
const cases = (["default", "separate"] as const).flatMap(layout =>
  (["composed-key", "composed-list", "native-key", "native-list"] as const).map(reader => ({ layout, reader })));

it.each(cases)("keeps $reader authority at its original manifest ($layout)", async ({ layout, reader }) => {
  const f = await competingReviewRoots(layout);
  await choose(f, f.defer.value.dispositionSet.dispositionSetId);
  let moved = false;
  const anchor = reader.startsWith("composed") ? "review/evidence" : "review/outcome";
  const store = new Proxy(f.b.store, { get(target, key) {
    if (key === "list") return async (input: ListInput) => {
      const result = await target.list(input);
      if (!moved && input.kind === anchor) {
        moved = true;
        await choose(f, f.fix.value.dispositionSet.dispositionSetId);
      }
      return result;
    };
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  } }) satisfies Store;
  expect(await selectedId(store, f.owner, f.outcome.attemptId, reader)).toBe(f.defer.value.dispositionSet.dispositionSetId);
  expect(moved).toBe(true);
  expect(await selectedId(f.b.store, f.owner, f.outcome.attemptId, reader)).toBe(f.fix.value.dispositionSet.dispositionSetId);
}, 120_000);

it.each(cases)("refuses invalid $reader authority captured before a concurrent repair ($layout)", async ({ layout, reader }) => {
  const f = await competingReviewRoots(layout);
  await choose(f, f.defer.value.dispositionSet.dispositionSetId);
  const record = await f.nativeA.evidence.readDispositionRecord(f.outcome.attemptId);
  if (record === null) throw new Error("Expected the independent offline approval");
  await publishNativeReviewPerformance({ ...f.nativeA, record, performance: { schemaVersion: 1,
    producerId: f.outcome.attemptId, dispositionSetId: f.fix.value.dispositionSet.dispositionSetId,
    originatingHeadSha: f.outcome.target.headSha, producedHeadSha: "e".repeat(40), performedAt: "2026-11-03T10:02:00Z" } });
  success(await f.a.store.push());
  success(await f.b.store.pull());
  let repaired = false;
  const anchor = reader.startsWith("composed") ? "review/evidence" : "review/outcome";
  const store = new Proxy(f.b.store, { get(target, key) {
    if (key === "list") return async (input: ListInput) => {
      const result = await target.list(input);
      if (!repaired && input.kind === anchor) {
        repaired = true;
        await choose(f, f.fix.value.dispositionSet.dispositionSetId);
      }
      return result;
    };
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  } }) satisfies Store;
  await expect(selectedId(store, f.owner, f.outcome.attemptId, reader)).rejects.toMatchObject({
    refusal: { code: "record-malformed", rule: "review.evidence-root-selection.policy" } });
  expect(repaired).toBe(true);
  expect(await selectedId(f.b.store, f.owner, f.outcome.attemptId, reader)).toBe(f.fix.value.dispositionSet.dispositionSetId);
}, 120_000);

it.each((["default", "separate"] as const).flatMap(layout =>
  (["local", "frontline"] as const).map(source => ({ layout, source }))))(
  "reads an immutable $source result despite unresolved response roots ($layout)", async ({ layout, source }) => {
  const f = await competingReviewRoots(layout, source);
  expect(await f.nativeB.responses.read(f.outcome.attemptId, "producer-result"))
    .toEqual({ status: "found", outcome: expect.objectContaining({ value: f.outcome }), authority: "not-requested" });
  const authority = f.nativeB.responses.read(f.outcome.attemptId, "authority");
  if (source === "frontline") await expect(authority).rejects.toBeInstanceOf(FrontlineReviewWorkError);
  else await expect(authority).rejects.toMatchObject({ refusal: { code: "record-malformed", rule: "review.evidence.root" } });
  await f.a.git(["update-ref", `refs/arc/work/${f.owner.uid}`, f.seedState]);
  expect(await f.nativeA.responses.read(f.outcome.attemptId, "authority"))
    .toEqual({ status: "found", outcome: expect.objectContaining({ value: f.outcome }), authority: "loaded", evidence: [] });
}, 120_000);

it("refuses response and disposition reads while publication readiness binds the standard lane", async () => {
  const f = await competingReviewRoots("default", "frontline");
  const standard = await f.nativeB.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({
    target: f.outcome.target, lineage: f.outcome.lineage, vehicle: { kind: "work-unit", identity: f.owner.name },
  })));
  const input = { subjectOwner: laneSubjectOwner(f.outcome.lineage), inFlight: [],
    decisions: { status: "absent" as const } };
  const outcomes = success(await f.b.store.list({ family: "review", kind: "review/outcome", owner: f.owner }));
  const evidence = success(await f.b.store.list({ family: "review", kind: "review/evidence", owner: f.owner }));
  if (outcomes.status !== "complete" || evidence.status !== "complete") throw new Error("Expected complete review facts");
  const standardOnly = deriveReviewReadinessBinding({ ...input,
    outcomes: { ...outcomes, records: outcomes.records.filter(record => record.reference.key === standard.reference.key) },
    evidence: { ...evidence, records: [] } });
  expect(standardOnly.status).toBe("complete");
  expect(deriveReviewReadinessBinding({ ...input, outcomes, evidence })).toEqual(standardOnly);
  const reads = await Promise.allSettled([f.nativeB.responses.list(), f.nativeB.evidence.listDispositionRecords(),
    f.nativeB.evidence.readDispositionRecord(f.outcome.attemptId)]);
  expect(reads).toEqual(Array.from({ length: 3 }, () => ({
    status: "rejected", reason: expect.any(FrontlineReviewWorkError),
  })));
}, 120_000);

it("refuses publication when its readiness read meets competing frontline roots", async () => {
  const { b, owner, nativeB, outcome } = await competingReviewRoots("default", "frontline");
  const cwd = b.root, workUnit = owner.name, branch = "feat/example";
  const repository = outcome.target.repositoryId;
  await b.git(["switch", "-c", branch]);
  await writeFile(join(cwd, "example.ts"), "export const example = true;\n");
  await b.git(["add", "example.ts"]);
  await b.git(["commit", "-m", "Implement example"]);
  const reference = recordReferences["work-item/meta"](owner);
  const meta = success(await b.store.read({ reference }));
  success(await b.store.write({ ...recordPut(meta, { links: { branches: [
    { repository, ref: branch, linkedAs: "adopted", excluded: [] },
  ] } }), provenance: { verb: "fixture", lifecycleAction: "link" } }));
  const primary = success(await b.store.read({ reference }));
  expect(success(readLifecycleMetaFields(primary)).state).toBe("Active");

  const target = await collectCandidateSubjectTarget({ cwd, name: workUnit, baseBranch: "main", exec: b.exec });
  const attestation = createCandidateAttestation({ workUnit, subject: target.subject, baseRevision: target.revision,
    attestedBy: "test-user", attestedAt: "2026-11-03T10:00:00Z", verificationEvidenceRef: "verified" });
  await writeCandidateRecord(cwd, workUnit, { schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    attestation, subject: target.subject, transitions: [], lineageAttestations: [] }, null, { store: b.store, owner });
  const boundary = IntegrationBoundaryLocusV2Schema.parse({ ...boundaryV2Fixture("candidate-publish-ready"),
    workUnit, candidateId: attestation.candidateId, candidateSubjectDigest: target.subject.subjectDigest, reservation: null });
  await writeSubmissionBoundary(cwd, boundary, null, { store: b.store, owner });
  const boundaryRef = recordReferences["review/integration-boundary"](owner);
  const stored = success(await b.store.read({ reference: boundaryRef }));
  const before = success(await b.store.version());

  // Standard readiness filters frontline facts. Read response authority at the listing port to surface its refusal.
  const readAuthority = vi.fn(() => nativeB.responses.read(outcome.attemptId, "authority"));
  const store = Object.create(b.store) as Store;
  store.list = async input => {
    if (input.kind === "review/evidence") await readAuthority();
    return b.store.list(input);
  };
  const io = createUserIOContext();
  io.exec = b.exec;
  const output: string[] = [];
  const exitCode = process.exitCode;
  const write = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output.push(String(chunk)); return true; });
  try {
    await publishCandidateWithReviewBoundary({ cwd, identity: "test-user", io, store }, workUnit, { json: true },
      primary, reference);
    const error = new FrontlineReviewWorkError("unit");
    expect(readAuthority).toHaveBeenCalledOnce();
    expect(JSON.parse(output.join(""))).toMatchObject({ status: "rejected", reason: error.message,
      remedy: { invariant: error.message, text: error.remedy.text, argv: ["arc", "publish", workUnit] } });
    expect(process.exitCode).toBe(1);
  } finally {
    write.mockRestore();
    process.exitCode = exitCode;
  }
  expect(success(await b.store.version())).toBe(before);
  expect(success(await b.store.read({ reference })).content).toBe(primary.content);
  expect(success(await b.store.read({ reference: boundaryRef })).content).toBe(stored.content);
}, 120_000);

it("reports competing roots while reducing a standard operation through its portable reference", async () => {
  const f = await competingReviewRoots("default", "frontline");
  const { owner, outcome } = f;
  const standard = ReviewOutcomeSchema.parse(localOutcome({ target: outcome.target,
    vehicle: { kind: "work-unit", identity: owner.name } }));
  await f.nativeB.outcomes.create(standard);
  const request = { schemaVersion: 1, operationId: standard.attemptId,
    operationRef: bindNativeReviewOperationReference({ repositoryId: standard.target.repositoryId,
      workItem: owner, operationId: standard.attemptId }) };
  const result = await runReviewCommand(f, handleReviewReduce, request);
  expect(result.exitCode).toBe(1);
  const error = new FrontlineReviewWorkError("unit");
  expect(result.json).toMatchObject({ error: { code: "corrupt-state", message: error.message },
    remedy: { invariant: error.message, text: error.remedy.text, argv: ["arc", "review", "reduce", "-"], stdin: request } });
}, 120_000);

it("reports a competing-root refusal from the stored result authority reader in the response JSON", async () => {
  const f = await competingReviewRoots("default", "frontline");
  const standard = ReviewOutcomeSchema.parse(localOutcome({ target: f.outcome.target,
    vehicle: { kind: "work-unit", identity: f.owner.name } }));
  await f.nativeB.outcomes.create(standard);
  const request = { schemaVersion: 1, source: { kind: "attested-local", receiptRef: bindReviewSourceReference({
    repositoryId: standard.target.repositoryId, workItem: f.owner, operationId: standard.attemptId,
    durableRef: reviewOutcomeKey(standard), kind: "attested-local",
  }) }, conditionalNextPassWithdrawal: {
    conditionalPassAuthorizationId: f.fix.value.dispositionSet.dispositionSetId,
    dispositionSetId: f.fix.value.dispositionSet.dispositionSetId, withdrawnBy: f.fix.value.approval.approvedBy,
  } };
  const read = vi.spyOn(f.nativeB.responses, "read");
  const reader = new StoredReviewResultReader(f.nativeB);
  const respond = vi.fn(() => reader.readAuthority(f.outcome.attemptId));
  const result = await runReviewCommand(f, handleReviewRespond, request, { respond });

  expect(respond).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledExactlyOnceWith(f.outcome.attemptId, "authority");
  const selectionFailure = await read.mock.results[0]?.value?.catch((error: unknown) => error);
  expect(selectionFailure).toBeInstanceOf(FrontlineReviewWorkError);
  await expect(respond.mock.results[0]?.value).rejects.toBe(selectionFailure);
  const error = new FrontlineReviewWorkError("unit");
  expect(result.json).toMatchObject({ error: { code: "invalid-input", message: error.message },
    remedy: { text: error.remedy.text } });
  expect(result.exitCode).toBe(1);
}, 120_000);

it("reports the Errand remedy when withdrawal reads a snapshot with competing frontline roots", async () => {
  const f = await competingReviewRoots("default", "frontline", "Errand");
  const { errand, owner } = f;
  await f.b.git(["switch", "-c", errand.branch]);
  await writeWorktreeMarker(f.b.root, { spawnedByArc: false, spawningIdentity: errand.owner,
    createdAt: errand.createdAt, provisioning: "ready", createdFor: {
      kind: "errand", slug: errand.slug, claimId: errand.claimId,
    } });
  const standard = ReviewOutcomeSchema.parse(localOutcome({ target: f.outcome.target, outcome: "findings",
    findings: f.outcome.findings, vehicle: { kind: "errand", identity: owner.name, claimId: errand.claimId },
    authority: { authorIdentity: errand.owner }, lineage: { kind: "head-bound", vehicleKind: "errand",
      vehicleIdentity: errand.claimId, headSha: f.outcome.target.headSha } }));
  await f.nativeB.outcomes.create(standard);
  const approved = await f.nativeB.evidence.create(reviewEvidenceFixture(standard, "fix"));
  const dispositionSetId = approved.value.dispositionSet.dispositionSetId;
  const grant = await publishNativeConditionalPass({ ...f.nativeB, capture: { lane: standard.lane,
    repositoryId: standard.target.repositoryId, headSha: standard.target.headSha, lineage: standard.lineage,
    producerId: standard.attemptId, dispositionSetId, authorizedBy: approved.value.approval.approvedBy,
    exhaustedPassCount: standard.logicalPass, nextPass: standard.logicalPass + 1, now: "2026-11-03T10:00:00Z" } });
  const source = { kind: "attested-local", receiptRef: bindReviewSourceReference({
    repositoryId: standard.target.repositoryId, workItem: owner, operationId: standard.attemptId,
    durableRef: reviewOutcomeKey(standard), kind: "attested-local",
  }) };
  const request = { schemaVersion: 1, source, conditionalNextPassWithdrawal: {
    conditionalPassAuthorizationId: reviewDecisionKey(grant.value), dispositionSetId, withdrawnBy: errand.owner,
  } };
  const result = await runReviewCommand(f, handleReviewRespond, request);
  expect(result.json).toMatchObject({ error: { code: "invalid-input",
    message: new FrontlineReviewWorkError().message }, remedy: new FrontlineReviewWorkError("Errand").remedy });
  expect(result.exitCode).toBe(1);
}, 120_000);

async function runReviewCommand(f: Awaited<ReturnType<typeof competingReviewRoots>>,
  command: typeof handleReviewReduce | typeof handleReviewRespond, request: unknown,
  execution: Partial<Pick<NonNullable<Parameters<typeof handleReviewRespond>[1]>, "respond">> = {}) {
  const output: string[] = [], exitCodes: number[] = [];
  await command("-", { ...execution, resolveRoot: () => f.b.root, readText: async () => JSON.stringify(request),
    write: text => { output.push(text); }, setExitCode: code => { exitCodes.push(code); } }, undefined,
  { exec: makeGitExec(f.b.root), store: f.b.store, projectId: f.nativeB.readProjectId });
  return { json: JSON.parse(output.join("")) as unknown, exitCode: exitCodes.at(-1) };
}

async function choose(f: Awaited<ReturnType<typeof competingReviewRoots>>, selectedRoot: string): Promise<void> {
  const request = { schemaVersion: 1, operation: "preview", workItem: f.owner, producerId: f.outcome.attemptId };
  const preview = success(await runReviewRootRepair({ store: f.b.store, request, now: () => "2026-11-03T10:00:00Z" }));
  if (preview.state !== "preview-ready") throw new Error("Expected an explicit choice");
  success(await runReviewRootRepair({ store: f.b.store, now: () => "2026-11-03T10:00:01Z", request: { ...request,
    operation: "apply", basis: preview.basis, selectedRoot, decidedBy: "andrew", reason: "Continue the chosen branch." } }));
}

async function selectedId(store: Store, owner: OwnerIdentity, producerId: string, reader: Reader): Promise<string | undefined> {
  const evidence = createReviewEvidencePort(store, owner), responses = createReviewResponsePort(store, owner);
  if (reader === "composed-key") return (await evidence.readDispositionRecord(producerId))?.currentDispositionSetId;
  if (reader === "composed-list") return (await evidence.listDispositionRecords())[0]?.currentDispositionSetId;
  if (reader === "native-list") return (await responses.list()).evidence.at(-1)?.value.dispositionSet.dispositionSetId;
  const response = await responses.read(producerId, "authority");
  return response.status === "found" ? response.evidence.at(-1)?.value.dispositionSet.dispositionSetId : undefined;
}
