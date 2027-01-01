/** Native local review defaults publish portable results from their authenticated checkout owner. */
import { mkdir, writeFile } from "node:fs/promises";
import { launchSizing, localPrepareRequest } from "../helpers/review-protocol.js";
import { join } from "node:path";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { expect, it, onTestFinished, vi } from "vitest";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { ReviewRespondPrintedEnvelopeSchema } from "../../src/scripts/review-gate/review-respond-continuations.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { followsCancelledRead } from "../../src/lib/store/kinds/review/decision/held-additional-pass.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { OwnerIdentitySchema, RecordReferenceSchema, recordReferences } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { resolveReviewSourceInvocation } from "../../src/scripts/review-gate/runtime/source-invocation.js";
import { createRepositoryReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { prepareLocalReview } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { resolveLocalReviewInvocation } from "../../src/scripts/review-gate/runtime/local-review-invocation.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { resolveNativeExtraPassJudgment } from "../../src/scripts/review-gate/runtime/native-extra-pass.js";
import { publishNativeReviewApproval } from "../../src/scripts/review-gate/runtime/native-review-approval.js";
import { composeReviewDispositionRecord } from "../../src/lib/store/kinds/review/evidence/composed-record.js";
import { validateApprovedDispositionRecordForResult } from "../../src/scripts/review-gate/core/review-result-disposition.js";
import { reviewEvidenceFixture } from "../fixtures/review-evidence.js";
import type { ReviewInvocationInput } from "../../src/scripts/review-gate/runtime/invocation.js";
import { parseNativeReviewOperationReference } from "../../src/scripts/review-gate/core/review-operation-reference.js";
import { bindReviewSourceReference, parseReviewSourceReference } from "../../src/scripts/review-gate/core/review-source-reference.js";
import { handleReviewLocalPrepare, handleReviewLocalAttest, handleReviewLocalResume, handleReviewReduce, handleReviewPrePublication,
  handleReviewChunkingResolve, handleReviewRespond, handleReviewLocalCancel, handleReviewResolve }
  from "../../src/handlers/review.js";
import { fixtureRenameProvenance } from "../helpers/store/suite-tools.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { randomUUID } from "node:crypto";
import { createReviewLaunch, listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { recordLocalResultConfirmation } from "../../src/lib/store/kinds/review/launch/local-confirmation.js";
import { reviewOutcomeLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { LocalAttestCommandEnvelopeSchema, LocalCancelCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema, LocalResumeCommandEnvelopeSchema, ReduceCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { printedRespond } from "../helpers/printed-respond.js";
import { handleReviewStop } from "../../src/handlers/review-stop.js";
import { ReviewStopCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-stop-continuation.js";
import { continueAfterResolve, ReviewResolvePrintedEnvelopeSchema } from "../../src/scripts/review-gate/review-resolve-continuations.js";
import { projectReviewResolveCommandResult } from "../../src/scripts/review-gate/review-resolve-envelope.js";
import { resolveReviewPolicy, StandardReviewPolicyCommandRequestSchema } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { firstReviewNextPassContext } from "../fixtures/review-next-pass.js";
import { readCriteriaCompanion } from "../../src/scripts/review-gate/runtime/response-look-facts.js";
import { localReadStep } from "../../src/handlers/review-pre-publication-step.js";

async function localReviewCheckout(forLaunch = false, maxPasses = 4) {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const hostUrl = "https://github.com/owner/repository.git";
  await git("config", `url.${h.origin}.insteadOf`, hostUrl);
  await git("remote", "set-url", "origin", hostUrl);
  const projectId = "123e4567-e89b-42d3-a456-426614174099", branch = "topic/opaque";
  await h.reference.seedProject(projectId);
  const primary = await h.reference.seedMeta("example", { owner: "andrew", branch: null, workClass: "Light",
    ...(forLaunch ? { design: ["spec-example.md"], taskList: "tasks-example.md" } : {}) }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  await git("config", "arc.identity", "andrew");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    `branch.base: main\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: ${maxPasses}\n`);
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  const bin = join(cwd, ".arc/system/.internal/host-bin");
  await mkdir(bin, { recursive: true });
  const body = "const a=process.argv.slice(2);\n"
    + "if(a[0]==='pr'&&a[1]==='list') console.log('[]');\n"
    + "else if(a[0]==='repo'&&a[1]==='view') console.log(JSON.stringify({nameWithOwner:'owner/repository'}));\n"
    + "else {console.error('Unexpected gh invocation',a);process.exit(1);}\n";
  const hostPath = await writeFakeProgram(bin, "gh", { runtime: "node", basePath: process.env.PATH ?? "", body });
  vi.stubEnv("PATH", hostPath);
  onTestFinished(() => { vi.unstubAllEnvs(); });
  await writeFile(join(cwd, "example.ts"), "export const value = 0;\n");
  await git("add", ".");
  await git("commit", "-m", "Configure local review");
  const base = await git("rev-parse", "HEAD");
  await git("push", "origin", "main");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "example.ts"), "export const value = 1;\n");
  await git("commit", "-am", "Implement example");
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: "2026-10-20T15:00:00Z",
    createdFor: { kind: "work-unit", name: "example" } });
  const invoke = async (handler: typeof handleReviewLocalPrepare | typeof handleReviewLocalAttest
    | typeof handleReviewLocalResume | typeof handleReviewReduce | typeof handleReviewChunkingResolve | typeof handleReviewRespond
    | typeof handleReviewLocalCancel | typeof handleReviewResolve | typeof handleReviewStop,
  request: unknown, invocation = h.native, expectedExitCodes: readonly number[] | null = []) => {
    let output = "";
    const exitCodes: number[] = [];
    await handler("-", { resolveRoot: () => invocation.cwd, readText: async () => JSON.stringify(request),
      write: text => { output += text; }, setExitCode: code => exitCodes.push(code) }, undefined, invocation);
    if (expectedExitCodes !== null) expect(exitCodes, output).toEqual(expectedExitCodes);
    return JSON.parse(output) as unknown;
  };
  return { h, cwd, exec, git, base, projectId, primary, invoke };
}

it.each(["clean", "findings"] as const)("replays a %s result and approved evidence through actual defaults after pruning, rename, and slug reuse on two clones", async outcome => {
  const { h, cwd, exec, git, projectId, primary, invoke } = await localReviewCheckout(true);
  const generation = primary.reference.owner;
  if (generation.type !== "work-item" || generation.uid === undefined) throw new Error("Expected a design-unit generation");
  const headSha = await git("rev-parse", "HEAD");
  const branch = await git("branch", "--show-current");
  const launch = await fixtureLocalLaunch({ h, git, base: await git("rev-parse", "main"), primary, invoke }, true);
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { schemaVersion: 1,
    launch,
    evaluatorIdentity: "independent-reviewer", routingFacts: { contentKind: "code-bearing", reviewRisk: "routine",
      changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary" } }));
  expect(prepared.state).toBe("ready");
  if (prepared.state !== "ready" || prepared.payload.operationRef === undefined) throw new Error("Expected a native admission");
  const operationRef = prepared.payload.operationRef;
  expect(parseNativeReviewOperationReference(operationRef).workItem).toEqual(primary.reference.owner);
  let pendingOutput = "";
  await handleReviewPrePublication("example", { selfReview: "settled" }, { resolveRoot: () => cwd,
    write: text => { pendingOutput += text; }, setExitCode: () => {} }, undefined, h.native);
  const pending: { remedy: { stdin: unknown } } = JSON.parse(pendingOutput);
  expect(pending, pendingOutput).toMatchObject({ error: { code: "review-in-progress" },
    remedy: { argv: ["arc", "review", "local", "resume", "-"] } });
  const emitted = pending.remedy.stdin;
  expect(emitted).toMatchObject({ schemaVersion: 1, operationId: prepared.payload.operationId, operationRef });
  expect(LocalResumeCommandEnvelopeSchema.parse(await invoke(handleReviewLocalResume, emitted)))
    .toMatchObject({ payload: { operationId: prepared.payload.operationId } });
  const findings = outcome === "clean" ? [] : [{ findingId: "retained-finding", severity: "major",
    locus: "example.ts:1", evidenceUrlOrId: "source:example.ts:1" }];
  const request = { ...localReviewResult(prepared.payload, "default-native-review", findings), operationRef };
  const attested = LocalAttestCommandEnvelopeSchema.parse(await invoke(handleReviewLocalAttest, request));
  expect(attested.state).toBe("attested-current");
  if (attested.state !== "attested-current") throw new Error("Expected a completed native attestation");
  expect(attested.payload.sourceRef).toBeDefined();
  const outcomes = createReviewOutcomePort(h.reference.store, primary.reference.owner);
  const stored = await outcomes.read(prepared.payload.operationId);
  expect(stored?.value).toMatchObject({ outcome, target: { repositoryId: projectId },
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: generation.uid, headSha } });
  if (stored === null) throw new Error("Expected the actual producer outcome");
  const readFamily = async (invocation: ReviewInvocationInput) => {
    const selected = await resolveReviewSourceInvocation(invocation, attested.payload.receiptRef, "attested-local");
    const context = createReviewCompositionContext(selected.invocation);
    if (context.family.mode !== "stored") throw new Error("Expected the stored review family");
    return { ...context.family.ports, readProjectId: context.projectId };
  };
  const family = await readFamily(h.native);
  const approval = outcome === "clean" ? null : await publishNativeReviewApproval({ ...family,
    record: composeReviewDispositionRecord(stored.value, [{ ...reviewEvidenceFixture(stored.value),
      binding: { kind: "singleton", singleton: { workUnit: generation.name, uid: generation.uid, headSha } } }],
    primary.reference.owner), now: () => "2026-10-20T15:01:00Z" });
  const reducedState = outcome === "clean" ? "advisory-complete" : "settled";
  const continuation = { schemaVersion: 1, operationId: prepared.payload.operationId, operationRef };
  expect(LocalResumeCommandEnvelopeSchema.parse(await invoke(handleReviewLocalResume, continuation)).state).toBe("review-complete");
  expect(ReduceCommandEnvelopeSchema.parse(await invoke(handleReviewReduce, continuation)).state).toBe(reducedState);
  expect(LocalAttestCommandEnvelopeSchema.parse(await invoke(handleReviewLocalAttest, request)).state).toBe("attested-current");
  expect(await outcomes.read(prepared.payload.operationId)).toEqual(stored);
  const readResult = async (invocation: ReviewInvocationInput) => {
    const selected = await resolveReviewSourceInvocation(invocation, attested.payload.receiptRef, "attested-local");
    const publisher = new RepositoryGitCommonStatePublisher(invocation.exec, invocation.cwd);
    return createRepositoryReviewResultReader(publisher, selected.invocation).readResult(prepared.payload.operationId);
  };
  const originalResult = await readResult(h.native);
  const originalDisposition = await family.evidence.readDispositionRecord(prepared.payload.operationId);
  if (originalDisposition !== null) expect(validateApprovedDispositionRecordForResult(originalDisposition, originalResult))
    .toEqual(originalDisposition);
  const publisher = new RepositoryGitCommonStatePublisher(exec, cwd);
  for (const namespace of ["in-flight", "sources", "evidence"] as const) {
    const location = { root: "review-gate", namespace } as const;
    const records = await publisher.snapshot(location);
    if (namespace === "sources") expect(records.length).toBeGreaterThan(0);
    for (const entry of records) if (entry.kind === "file") {
      await publisher.update(location, entry.name, () => ({ kind: "delete", result: undefined }));
    }
    expect(await publisher.snapshot(location)).toEqual([]);
  }
  const owner = (name: string) => OwnerIdentitySchema.parse({ ...primary.reference.owner, name });
  const disposition = (name: string) => originalDisposition?.source.kind !== "attested-local" ? originalDisposition
    : { ...originalDisposition, source: { ...originalDisposition.source, receiptRef: bindReviewSourceReference({
      ...parseReviewSourceReference(originalDisposition.source.receiptRef, "attested-local", true), workItem: owner(name) }) } };
  const completedReplay = async (invocation: ReviewInvocationInput, name: string = primary.reference.owner.name) => {
    const replay = LocalAttestCommandEnvelopeSchema.parse(await invoke(handleReviewLocalAttest, request, invocation));
    expect(replay).toMatchObject({ state: "attested-current", payload: { persistedVersion: 0, receiptRef: attested.payload.receiptRef } });
    expect(replay.payload).not.toHaveProperty("sourceRef");
    const resumed = LocalResumeCommandEnvelopeSchema.parse(await invoke(handleReviewLocalResume, continuation, invocation));
    expect(resumed).toMatchObject({ state: "review-complete", payload: { persistedVersion: 0, receiptRef: attested.payload.receiptRef } });
    expect(resumed.payload).not.toHaveProperty("sourceRef");
    expect(await invoke(handleReviewReduce, continuation, invocation)).toMatchObject({ state: reducedState,
      payload: { persistedVersion: 0 } });
    expect(await readResult(invocation)).toEqual({ ...originalResult, workItem: owner(name) });
    const selected = await readFamily(invocation);
    expect(await selected.evidence.readDispositionRecord(prepared.payload.operationId)).toEqual(disposition(name));
    if (approval !== null) expect(await selected.evidence.read(approval.value.dispositionSet.dispositionSetId)).toEqual({
      ...approval, reference: { ...approval.reference, owner: owner(name) } });
    expect(await outcomes.read(prepared.payload.operationId)).toEqual({ ...stored, reference: { ...stored.reference,
      owner: owner(name) } });
  };
  await completedReplay(h.native);
  const renamedReference = RecordReferenceSchema.parse({ ...primary.reference,
    owner: { ...primary.reference.owner, name: "renamed-example" } });
  const renamedContent = primary.content.replace("# Metadata: example", "# Metadata: renamed-example");
  lifecycleSuccess(await h.reference.store.write({ ...recordPut(primary, { content: renamedContent }), reference: renamedReference,
    provenance: fixtureRenameProvenance }));
  const renamed = lifecycleSuccess(await h.reference.store.read({ reference: renamedReference }));
  expect(renamed.reference.owner).toEqual({ ...primary.reference.owner, name: "renamed-example" });
  await completedReplay(h.native, "renamed-example");
  lifecycleSuccess(await h.reference.store.write({ action: "remove", reference: renamed.reference,
    expected: renamed.version, provenance: { verb: "remove", lifecycleAction: "remove" } }));
  const replacement = await h.reference.seedMeta("example", { owner: "andrew", branch: null });
  expect(replacement.reference.owner).not.toEqual(primary.reference.owner);
  await completedReplay(h.native, "renamed-example");
  await git("push", "origin", "main", branch);
  const secondGit = async (...args: string[]) => h.secondNative.exec("git", args, { cwd: h.secondNative.cwd });
  await secondGit("fetch", "origin");
  await secondGit("merge", "--ff-only", "origin/main");
  await secondGit("switch", "-c", branch, "--track", `origin/${branch}`);
  await secondGit("config", "arc.identity", "andrew");
  await completedReplay(h.secondNative, "renamed-example");
}, 60_000);

async function launchableLocalReview(maxPasses?: number) {
  const fixture = await localReviewCheckout(true, maxPasses);
  const { h, cwd, exec, git, base, projectId, primary, invoke } = fixture;
  const launch = await fixtureLocalLaunch(fixture, false);
  const { owner } = primary.reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const target = await deriveLocalReviewTarget({ exec, cwd, repositoryId: projectId, baseRef: "main" });
  const outcomes = createReviewOutcomePort(h.reference.store, owner);
  await outcomes.create(ReviewOutcomeSchema.parse(localOutcome({ target, outcome: "terminal-failure",
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid, headSha: target.headSha } })));
  const request = { schemaVersion: 1, evaluatorIdentity: "independent-reviewer",
    routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary" } };
  return { h, owner, base, git, outcomes, invoke, launch, request, target };
}

async function fixtureLocalLaunch({ h, git, base, primary, invoke }:
  Pick<Awaited<ReturnType<typeof localReviewCheckout>>, "h" | "git" | "base" | "primary" | "invoke">,
  criteriaReaderUnavailable: boolean) {
  await git("update-ref", "refs/remotes/origin/main", base);
  const { owner } = primary.reference;
  await h.reference.seed(recordReferences["work-item/spec"](owner), "# Example\n");
  await h.reference.seed(recordReferences["work-item/task-list"](owner),
    "# Task List\n\n- **Design:** spec-example.md\n\n## Success Criteria\n\n- [x] The value changes.\n");
  const sizing = await invoke(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", headSha: await git("rev-parse", "HEAD"), diffBaseSha: base, baseRef: "main" } });
  return { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", ...(criteriaReaderUnavailable ? { criteriaReaderUnavailable } : {}),
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "source:example.ts", deviation: null }] };
}

it("requires sizing and a launch for the first local review of a design unit", async () => {
  const fixture = await localReviewCheckout(true);
  const { h, primary, invoke } = fixture;
  const request = localPrepareRequest();
  const launch = await fixtureLocalLaunch(fixture, true);
  expect(await invoke(handleReviewLocalPrepare, request, h.native, [1])).toMatchObject({
    error: { code: "invalid-input", message: expect.stringMatching(/changeset resolve.*local prepare/u) },
  });
  expect(await listReviewLaunches(h.reference.store, primary.reference.owner)).toEqual([]);
  expect(await invoke(handleReviewLocalPrepare, { ...request, launch })).toMatchObject({ state: "ready" });
}, 60_000);

it("admits and attests a launched redo at logical pass two after an older failed pass", async () => {
  const { h, owner, base, outcomes, invoke, launch, request } = await launchableLocalReview();
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch }));
  if (prepared.state !== "ready") throw new Error("Expected a fresh local admission");
  const saved = (await listReviewLaunches(h.reference.store, owner))[0]?.value;
  expect(saved).toMatchObject({ codeRead: { kind: "local", orderedRead: null, baseTipSha: base, logicalPass: 2, retryGeneration: 0 } });
  const result = await invoke(handleReviewLocalAttest, {
    ...localReviewResult(prepared.payload, "launched-redo", []), operationRef: prepared.payload.operationRef,
  });
  expect(result).toMatchObject({ state: "attested-current" });
  const stored = (await outcomes.read(prepared.payload.operationId))?.value;
  if (stored === undefined) throw new Error("Expected the durable outcome");
  expect(stored).toMatchObject({ logicalPass: 2, outcome: "clean" });
  expect(await createReviewDecisionPort(h.reference.store, owner).list()).toMatchObject({
    status: "complete", records: [{ value: {
      choice: { kind: "local-result-confirmed", requestId: reviewOutcomeLaunchRequestId(stored) },
      subject: { headSha: stored.target.headSha },
    } }],
  });
  expect(saved).toMatchObject({ codeRead: { requestId: reviewOutcomeLaunchRequestId(stored) } });
  const { family } = createReviewCompositionContext({ ...h.native, workItem: owner });
  expect(await family.ports.inFlight.readOperationSnapshot()).toMatchObject({ status: "complete",
    records: expect.arrayContaining([expect.objectContaining({ state: expect.objectContaining({
      kind: "lane-progress", completedPasses: 1,
    }) })]) });
}, 60_000);

async function prepareHeldLocalPass() {
  const fixture = await launchableLocalReview();
  const { request, launch, invoke } = fixture;
  const currentLaunch = { ...launch, criteriaReaderUnavailable: true };
  const first = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch: currentLaunch }));
  if (first.state !== "ready") throw new Error(JSON.stringify(first));
  await invoke(handleReviewLocalAttest, {
    ...localReviewResult(first.payload, "original-complete-pass", []), operationRef: first.payload.operationRef,
  });
  const headSha = first.payload.target.headSha;
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch: currentLaunch,
    coverageAdmission: { requestedCoverage: "complete" },
    policyJudgment: { additionalPassAuthorization: {
      headSha, precedingProducerId: first.payload.operationId, completedPasses: 1, nextPass: 3,
    } },
  }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  expect(prepared.payload.operationId).not.toBe(first.payload.operationId);
  return { ...fixture, launch: currentLaunch, prepared: prepared.payload };
}

it("releases a held local pass only after recovering its receipt at the same head", async () => {
  const { h, owner, git, invoke, outcomes, prepared } = await prepareHeldLocalPass();
  const { operationId, operationRef, target: { headSha } } = prepared;
  const store = h.reference.store;
  const interrupted = new Proxy(store, { get(backend, key) {
    if (key !== "write") return Reflect.get(backend, key, backend) as unknown;
    return async (input: Parameters<typeof store.write>[0]) => {
      const result = await backend.write(input);
      if (input.reference.kind === "review/outcome" && result.status === "ok") throw new Error("Interrupted after receipt");
      return result;
    };
  } });
  const attest = { ...localReviewResult(prepared, "held-complete-pass", []), operationRef };
  await invoke(handleReviewLocalAttest, attest,
    { ...h.native, store: interrupted }, null);
  expect((await outcomes.read(operationId))?.value.local?.receipt).toBeDefined();
  const resolve = (head: string) => invoke(handleReviewResolve,
    { ...responsePolicyRequestFixture({ headSha: head }), completedPasses: 0, attempts: [] }, h.native, null);
  expect(await resolve(headSha)).toMatchObject({ closure: { blockers: [
    { kind: "code-read-pending", headSha }, { kind: "additional-pass-owed", headSha },
  ] } });
  expect(await invoke(handleReviewLocalResume, { schemaVersion: 1, operationId, operationRef })).toMatchObject({ state: "review-complete" });
  expect(await resolve(headSha)).toMatchObject({ closure: { blockers: [] } });
  const decisions = await createReviewDecisionPort(store, owner).list();
  expect(decisions).toMatchObject({ status: "complete", records: expect.arrayContaining([
    expect.objectContaining({ value: expect.objectContaining({
      choice: expect.objectContaining({ kind: "local-result-confirmed", outcomeKey: operationId }),
    }) }),
  ]) });
  await git("commit", "--allow-empty", "-m", "Advance after confirmation");
  expect(await invoke(handleReviewLocalAttest, attest, h.native, null)).toMatchObject({
    state: "stale-target", payload: { receiptRecorded: true },
  });
  expect(await resolve(await git("rev-parse", "HEAD"))).toMatchObject({ closure: { blockers: [], retired: [] } });
}, 60_000);

it.each(["before-append", "after-append", "before-replay"] as const)(
  "keeps a held local pass when the head moves %s", async when => {
    const { h, owner, git, invoke, outcomes, prepared } = await prepareHeldLocalPass();
    const { operationId, operationRef, target } = prepared;
    const attest = { ...localReviewResult(prepared, "held-stale-pass", []), operationRef };
    const move = () => git("commit", "--allow-empty", "-m", "Advance while the pass runs");
    const store = h.reference.store;
    const modified = new Proxy(store, { get(backend, key) {
      if (key !== "write") return Reflect.get(backend, key, backend) as unknown;
      return async (input: Parameters<typeof store.write>[0]) => {
        const result = await backend.write(input);
        if (input.reference.kind === "review/outcome" && result.status === "ok") {
          if (when === "after-append") await move();
          if (when === "before-replay") throw new Error("Interrupted after receipt");
        }
        return result;
      };
    } });
    if (when === "before-append") await move();
    const first = await invoke(handleReviewLocalAttest, attest, { ...h.native, store: modified }, null);
    const replay = when === "before-replay";
    if (replay) await move();
    const recorded = when !== "before-append";
    const checked = replay ? await invoke(handleReviewLocalAttest, attest, h.native, null) : first;
    expect(checked).toMatchObject({ state: "stale-target", payload: { receiptRecorded: recorded } });
    expect((await outcomes.read(operationId))?.value.local?.receipt !== undefined).toBe(recorded);
    if (recorded) expect(await invoke(handleReviewReduce, { schemaVersion: 1, operationId, operationRef }, h.native, null))
      .toMatchObject({ state: "stale-target" });
    const headSha = await git("rev-parse", "HEAD");
    const lookup = responsePolicyRequestFixture({ headSha });
    expect(await invoke(handleReviewResolve, { ...lookup, completedPasses: 0, attempts: [] }, h.native, null)).toMatchObject({
      closure: { blockers: [{ kind: "additional-pass-owed", headSha }], retired: [{ headSha: target.headSha }] },
    });
    const decisions = await createReviewDecisionPort(store, owner).list();
    if (decisions.status !== "complete") throw new Error(decisions.reason);
    expect(decisions.records.some(({ value }) => value.choice.kind === "local-result-confirmed"
      && value.choice.outcomeKey === operationId)).toBe(false);
    const progress = createReviewCompositionContext({ ...h.native, workItem: owner }).family.ports.inFlight.nativeFacts;
    expect(await progress?.readLaunchedPassProgress?.(operationId)).toBeUndefined();
  }, 60_000);

it("keeps a confirmed held pass's starting point and historical response after the head moves", async () => {
  const { h, owner, git, invoke, outcomes, prepared } = await prepareHeldLocalPass();
  const { target, operationRef } = prepared;
  const finding = { findingId: "historical-held-finding", severity: "major", locus: "example.ts:1", evidenceUrlOrId: "source:example.ts:1" };
  const attested = LocalAttestCommandEnvelopeSchema.parse(await invoke(handleReviewLocalAttest, {
    ...localReviewResult(prepared, "held-findings", [finding]), operationRef,
  }));
  if (attested.state !== "attested-current") throw new Error(JSON.stringify(attested));
  await git("commit", "--allow-empty", "-m", "Advance after confirmation");
  const headSha = await git("rev-parse", "HEAD");
  const request = responsePolicyRequestFixture({ headSha });
  expect(await invoke(handleReviewResolve, { ...request, attempts: [], completedPasses: 0 }, h.native, null)).toMatchObject({
    closure: { blockers: [{ kind: "findings-undisposed", producerId: prepared.operationId, headSha: target.headSha }], retired: [] },
  });
  expect(await readLatestReviewStartingPoint({ ...h.native, store: h.reference.store, owner, outcomes, repositoryId: target.repositoryId }))
    .toEqual({ kind: "read", startingPoint: { headSha: target.headSha, diffBaseSha: target.diffBaseSha } });
  const response = await invoke(handleReviewRespond, withReviewReport({
    schemaVersion: 1, source: { kind: "attested-local", receiptRef: attested.payload.receiptRef },
    proposal: { severityGatingPolicy: { minorGating: "record-only" },
      findings: [{ findingId: finding.findingId, sourceVerification: "verified", verificationRefs: ["source:example.ts:1"],
        verifiedSeverity: "major", disposition: "fix", title: "Incorrect value", issue: "The value is incorrect.",
        rationale: "The source confirms the finding.", recommendation: "Correct the value.", openQuestions: [] }] },
  }), h.native, null);
  expect(response).toMatchObject({ state: "awaiting-approval", payload: {
    approvalPolicyBinding: { finalAttempt: { reviewOperationId: prepared.operationId } },
  } });
}, 60_000);

it("keeps a single held pass through cancellation and a retry of its launch", async () => {
  const { h, owner, invoke, prepared, request, launch } = await prepareHeldLocalPass();
  const store = h.reference.store;
  const original = (await listReviewLaunches(store, owner)).at(-1)?.value;
  const heldPass = original?.codeRead?.heldPass;
  if (original === undefined || heldPass === undefined) throw new Error("Expected the launch to name the hold");
  const effective = { ...original, id: randomUUID(), supersedes: original.id,
    recordedAt: new Date(Date.parse(original.recordedAt) + 1).toISOString() };
  await createReviewLaunch(store, owner, effective, []);
  const { operationId, operationRef, target: { headSha } } = prepared;
  const cancel = { schemaVersion: 1, operationId, operationRef };
  const cancelled = LocalCancelCommandEnvelopeSchema.parse(await invoke(handleReviewLocalCancel, cancel));
  if (cancelled.state !== "cancelled" || !("continuation" in cancelled)) throw new Error(JSON.stringify(cancelled));
  expect(cancelled.continuation).toMatchObject({ argv: ["arc", "review", "local", "prepare", "-"],
    stdin: { schemaVersion: 1, retryOfLaunchId: effective.id } });
  expect(await invoke(handleReviewLocalCancel, cancel)).toMatchObject({ state: "cancelled", continuation: cancelled.continuation });
  const lookup = responsePolicyRequestFixture({ headSha });
  expect(await invoke(handleReviewResolve, { ...lookup, completedPasses: 0, attempts: [] }, h.native, null)).toMatchObject({
    closure: { blockers: [{ kind: "additional-pass-owed", headSha, decisionKey: heldPass }] },
  });
  const originalTerms = { ...request, launch, coverageAdmission: { requestedCoverage: "complete" } };
  expect(await invoke(handleReviewLocalPrepare, originalTerms, h.native, [1])).toMatchObject({ error: {
    message: expect.stringMatching(/approval.*cancelled.*retryOfLaunchId/),
  } });
  const replacement = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...originalTerms,
    ...cancelled.continuation.stdin as object,
  }));
  if (replacement.state !== "ready") throw new Error(JSON.stringify(replacement));
  expect(replacement.payload.operationId).not.toBe(operationId);
  expect((await listReviewLaunches(store, owner)).at(-1)?.value.codeRead).toMatchObject({
    heldPass, logicalPass: original.codeRead?.logicalPass, retryGeneration: 1,
  });
  const decisions = await createReviewDecisionPort(store, owner).list();
  if (decisions.status !== "complete") throw new Error(decisions.reason);
  expect(decisions.records.filter(({ value }) => value.choice.kind === "held-additional-pass").map(record => record.reference.key))
    .toEqual([heldPass]);
}, 60_000);

/** the commands a session follows after cancelling a held pass's read */
function heldPassCommands({ h, invoke, request, launch }: Awaited<ReturnType<typeof prepareHeldLocalPass>>) {
  const cancel = async ({ operationId, operationRef }: { operationId: string; operationRef?: string }) => LocalCancelCommandEnvelopeSchema.parse(
    await invoke(handleReviewLocalCancel, { schemaVersion: 1, operationId, operationRef })) as unknown as {
    continuation: { stdin: object }; retry?: { stdin: object } };
  const prepare = (stdin: object | undefined, evaluatorIdentity = request.evaluatorIdentity) => invoke(handleReviewLocalPrepare,
    { ...request, launch, coverageAdmission: { requestedCoverage: "complete" }, ...stdin, evaluatorIdentity }, h.native, null);
  const resolve = async (headSha: string) => await invoke(handleReviewResolve,
    { ...responsePolicyRequestFixture({ headSha }), completedPasses: 0, attempts: [] }, h.native, null) as { continuation?: { stdin: object } };
  return { cancel, prepare, resolve };
}

it("replaces a cancelled held pass on a fresh approval once each read it launched has ended", async () => {
  const fixture = await prepareHeldLocalPass(), { h, owner, invoke, prepared } = fixture, { cancel, prepare, resolve } = heldPassCommands(fixture);
  const store = h.reference.store, { target: { headSha } } = prepared;
  const decisions = async () => {
    const listing = await createReviewDecisionPort(store, owner).list();
    if (listing.status !== "complete") throw new Error(listing.reason);
    return listing.records;
  };
  const holds = async () => (await decisions()).flatMap(({ reference, value: { choice } }) =>
    choice.kind === "held-additional-pass" ? [{ key: String(reference.key), choice }] : []);
  const follows = async (producerId: string) => {
    const outcomes = await createReviewOutcomePort(store, owner).list(), [held] = await holds();
    if (outcomes.status !== "complete" || held === undefined) throw new Error("Expected the held pass and its outcomes");
    return followsCancelledRead({ kind: "producer", producerId }, held, { outcomes: outcomes.records.map(({ value }) => value),
      launches: (await listReviewLaunches(store, owner)).map(({ value }) => value), decisions: (await decisions()).map(({ value }) => value) });
  };
  const approval = (producerId: string) => ({ policyJudgment: { additionalPassAuthorization:
    { headSha, basis: { kind: "producer", producerId }, completedPasses: 1, nextPass: 4 } } });

  expect(await follows(prepared.operationId)).toBe(false);
  const first = await cancel(prepared);
  expect(first.retry).toMatchObject({ stdin: approval(prepared.operationId) });
  expect(await follows(prepared.operationId)).toBe(true);
  expect(await prepare(first.continuation.stdin, "another-independent-reviewer")).toMatchObject({ error: { code: "invalid-input",
    message: expect.stringContaining(JSON.stringify(approval(prepared.operationId))) } });

  const retried = LocalPrepareCommandEnvelopeSchema.parse(await prepare(first.continuation.stdin));
  if (retried.state !== "ready") throw new Error(JSON.stringify(retried));
  expect(await follows(prepared.operationId)).toBe(false);
  expect(await prepare(first.retry?.stdin, "another-independent-reviewer")).toMatchObject({ error: { message: expect.stringContaining("holds the lane") } });
  const second = await cancel(retried.payload);
  expect(second).not.toHaveProperty("retry");
  expect(second.continuation).toMatchObject({ awaits: "owner-decision", stdin: approval(retried.payload.operationId) });
  const repeated = await cancel(prepared);
  expect(repeated).not.toHaveProperty("retry");
  expect(repeated.continuation).toMatchObject({ awaits: "owner-decision", stdin: approval(prepared.operationId) });
  // the step that still names the pass leads to what can follow, and not to a retry that is already spent
  const spent = await prepare((await resolve(headSha)).continuation?.stdin);
  expect(spent).toMatchObject({ error: { message: expect.stringContaining(JSON.stringify(approval(retried.payload.operationId))) } });
  expect(spent).toMatchObject({ error: { message: expect.not.stringContaining("name its last launch in retryOfLaunchId") } });

  const replaced = LocalPrepareCommandEnvelopeSchema.parse(await prepare(second.continuation.stdin, "another-independent-reviewer"));
  if (replaced.state !== "ready") throw new Error(JSON.stringify(replaced));
  expect(replaced.payload.request).toMatchObject({ evaluatorIdentity: "another-independent-reviewer" });
  expect((await holds()).map(({ choice }) => choice.generation).sort()).toEqual([1, 2]);
  await invoke(handleReviewLocalAttest, { ...localReviewResult(replaced.payload, "replacing-pass", []), operationRef: replaced.payload.operationRef });
  expect(await resolve(headSha)).toMatchObject({ closure: { blockers: [] } });
}, 60_000);

it.each(["its retry", "another reviewer's replacement"] as const)("offers and accepts no retry of a cancelled held pass once %s is clean", async ending => {
  const fixture = await prepareHeldLocalPass(), { invoke, prepared } = fixture, { cancel, prepare, resolve } = heldPassCommands(fixture);
  const first = await cancel(prepared);
  const rerun = LocalPrepareCommandEnvelopeSchema.parse(await (ending === "its retry" ? prepare(first.continuation.stdin)
    : prepare(first.retry?.stdin, "another-independent-reviewer")));
  if (rerun.state !== "ready") throw new Error(JSON.stringify(rerun));
  await invoke(handleReviewLocalAttest, { ...localReviewResult(rerun.payload, "concluding-pass", []), operationRef: rerun.payload.operationRef });

  const repeated = await cancel(prepared);
  expect(repeated).not.toHaveProperty("retry");
  expect(repeated.continuation.stdin).not.toHaveProperty("retryOfLaunchId");
  expect(await prepare(first.continuation.stdin)).toMatchObject({ error: { code: "invalid-input",
    message: expect.stringContaining("has since been reviewed, replaced or stopped; run arc review resolve -") } });
  expect(await resolve(prepared.target.headSha)).toMatchObject({ closure: { blockers: [] } });
}, 60_000);

it("replaces a cancelled first pass held after a stop on the approval it prints, at a scope of its own", async () => {
  const { h, invoke, request, launch, target: { headSha } } = await launchableLocalReview();
  const offer = ReviewStopCommandEnvelopeSchema.parse(await invoke(handleReviewStop, { schemaVersion: 1, action: "offer" }));
  if (offer.state !== "offered") throw new Error("Expected a stop offer");
  const stop = await invoke(handleReviewStop, { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The code read.", reason: "Proceed." } }) as { payload: { reference: { key: string } } };
  const prepare = (stdin: object | undefined, evaluatorIdentity = request.evaluatorIdentity, scope = {}) => invoke(handleReviewLocalPrepare,
    { ...request, launch: { ...launch, criteriaReaderUnavailable: true, ...scope }, coverageAdmission: { requestedCoverage: "complete" }, ...stdin,
      evaluatorIdentity }, h.native, null);
  const approval = (basis: object) => ({ policyJudgment: { additionalPassAuthorization: { headSha, basis, completedPasses: 0, nextPass: 1 } } });
  const held = LocalPrepareCommandEnvelopeSchema.parse(await prepare(approval({ kind: "accepted-stop", decisionKey: stop.payload.reference.key })));
  if (held.state !== "ready") throw new Error(JSON.stringify(held));
  const { operationId, operationRef } = held.payload;
  const cancelled = await invoke(handleReviewLocalCancel, { schemaVersion: 1, operationId, operationRef }) as unknown as {
    continuation: { stdin: object }; retry?: { stdin: object } };
  const fresh = approval({ kind: "producer", producerId: operationId });
  expect(cancelled.retry).toMatchObject({ stdin: fresh });
  expect(await prepare(cancelled.continuation.stdin, "another-independent-reviewer")).toMatchObject({
    error: { message: expect.stringContaining(JSON.stringify(fresh)) } });
  expect(await prepare(cancelled.retry?.stdin, "another-independent-reviewer", { scope: "chunked" })).toMatchObject({ state: "ready" });
}, 60_000);

it("retires a receipt whose last check saw a move and confirms it if resumed at its original head", async () => {
  const { h, owner, git, invoke, launch, request, outcomes } = await launchableLocalReview();
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch }));
  if (prepared.state !== "ready") throw new Error("Expected a fresh local admission");
  const { operationId, operationRef, target } = prepared.payload;
  const store = h.reference.store;
  const moving = new Proxy(store, { get(backend, key) {
    if (key !== "write") return Reflect.get(backend, key, backend) as unknown;
    return async (input: Parameters<typeof store.write>[0]) => {
      const result = await backend.write(input);
      if (result.status === "ok" && input.reference.kind === "review/outcome") {
        await git("commit", "--allow-empty", "-m", "Move before confirmation");
      }
      return result;
    };
  } });
  expect(await invoke(handleReviewLocalAttest, { ...localReviewResult(prepared.payload, "raced-look", []), operationRef },
    { ...h.native, store: moving }, null)).toMatchObject({ state: "stale-target", payload: { receiptRecorded: true } });
  const [storedLaunch] = await listReviewLaunches(store, owner);
  const resume = { schemaVersion: 1, operationId, operationRef };
  const decisions = createReviewDecisionPort(store, owner);
  expect(await decisions.list()).toMatchObject({ status: "complete", records: [] });
  const progress = createReviewCompositionContext({ ...h.native, workItem: owner }).family.ports.inFlight.nativeFacts;
  expect(await progress?.readLaunchedPassProgress?.(operationId)).toBeUndefined();
  const startingPoint = () => readLatestReviewStartingPoint({ ...h.native, store, owner,
    repositoryId: target.repositoryId, outcomes });
  expect(await startingPoint()).toEqual({ kind: "read", startingPoint: null });
  const headSha = await git("rev-parse", "HEAD");
  const resolve = responsePolicyRequestFixture({ headSha });
  expect(await invoke(handleReviewResolve, { ...resolve, completedPasses: 0, attempts: [] }, h.native, null))
    .toMatchObject({ closure: { retired: [{ launchId: storedLaunch?.value.id, headSha: target.headSha }] } });
  expect(await invoke(handleReviewLocalResume, resume, h.native, null)).toMatchObject({ state: "stale-target" });
  await git("reset", "--hard", target.headSha);
  expect(await invoke(handleReviewLocalResume, resume)).toMatchObject({ state: "review-complete" });
  expect(await progress?.readLaunchedPassProgress?.(operationId)).toMatchObject({ completedPasses: 1, completePasses: 1 });
  expect(await startingPoint()).toEqual({ kind: "read", startingPoint: {
    diffBaseSha: target.diffBaseSha, headSha: target.headSha,
  } });
  const ended = (await outcomes.read(operationId))?.value;
  if (ended === undefined) throw new Error("Expected the stored receipt");
  expect(await decisions.list()).toMatchObject({ status: "complete", records: [
    { value: { choice: { kind: "local-result-confirmed", requestId: reviewOutcomeLaunchRequestId(ended) } } },
  ] });
}, 60_000);

it("ends a launched local dispatch when resolving closure after a head move", async () => {
  const { h, owner, git, invoke, launch, request, outcomes } = await launchableLocalReview();
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch }));
  if (prepared.state !== "ready") throw new Error("Expected a fresh local admission");
  const [saved] = await listReviewLaunches(h.reference.store, owner);
  await writeFile(join(h.native.cwd, ".arc/system/arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
  await git("commit", "-am", "Move the head and disable new review routing");
  const resolve = responsePolicyRequestFixture({ headSha: await git("rev-parse", "HEAD") });
  expect(await invoke(handleReviewResolve, { ...resolve, attempts: [], completedPasses: 0 }, h.native, null)).toMatchObject({
    state: "closure-open", closure: {
      retired: [{ launchId: saved?.value.id, headSha: prepared.payload.target.headSha }],
      blockers: [{ kind: "criteria-read-unfinished" }],
    },
  });
  expect((await outcomes.read(prepared.payload.operationId))?.value).toMatchObject({ outcome: "stale-target" });
  expect(await invoke(handleReviewLocalAttest, { ...localReviewResult(prepared.payload, "late-look", []),
    operationRef: prepared.payload.operationRef }, h.native, null)).toMatchObject({ state: "terminal-operation" });
}, 60_000);

it("clears a cancelled launched dispatch when code review is turned off at its head", async () => {
  const { h, invoke, launch, request, target } = await launchableLocalReview();
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare,
    { ...request, launch: { ...launch, criteriaReaderUnavailable: true } }));
  if (prepared.state !== "ready") throw new Error("Expected a fresh local admission");
  const { operationId, operationRef } = prepared.payload;
  expect(await invoke(handleReviewLocalCancel, { schemaVersion: 1, operationId, operationRef })).toMatchObject({ state: "cancelled" });
  await writeFile(join(h.native.cwd, ".arc/system/arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
  const resolve = responsePolicyRequestFixture({ headSha: target.headSha });
  expect(await invoke(handleReviewResolve, { ...resolve, attempts: [], completedPasses: 0 }, h.native, null))
    .toMatchObject({ state: "no-op", closure: { blockers: [], retired: [] } });
}, 60_000);

async function interruptAfterLaunch({ h, owner, invoke, launch, request }: Awaited<ReturnType<typeof launchableLocalReview>>) {
  const store = h.reference.store;
  const interrupted = new Proxy(store, { get(target, key) {
    if (key !== "batch") return Reflect.get(target, key, target) as unknown;
    return async (input: Parameters<typeof store.batch>[0]) => {
      const result = await target.batch(input);
      if (result.status === "ok" && input.writes.some(write => write.reference.kind === "review/launch")) {
        throw new Error("Interrupted after publishing the launch");
      }
      return result;
    };
  } });
  expect(await invoke(handleReviewLocalPrepare, { ...request, launch }, { ...h.native, store: interrupted }, [1]))
    .toMatchObject({ error: { message: expect.stringContaining("Interrupted after publishing the launch") } });
  const history = await listReviewLaunches(store, owner);
  expect(history).toHaveLength(1);
  return history[0]!.value;
}

it("holds closure on an interrupted launch and resumes it before any pending attempt exists", async () => {
  const fixture = await launchableLocalReview();
  const { h, owner, invoke, request, target } = fixture;
  const { id: launchId } = await interruptAfterLaunch(fixture);
  const resolve = responsePolicyRequestFixture({ headSha: target.headSha });
  expect(await invoke(handleReviewResolve, { ...resolve, attempts: [], completedPasses: 0 }, h.native, null))
    .toMatchObject({ state: "closure-open", closure: { blockers: expect.arrayContaining([
      expect.objectContaining({ kind: "code-read-pending", launchId }),
    ]) } });
  expect(await invoke(handleReviewLocalPrepare, { ...request, launchId })).toMatchObject({ state: "ready" });
  expect((await listReviewLaunches(h.reference.store, owner)).map(record => record.value.id)).toEqual([launchId]);
}, 60_000);

it("retires the intent of an interrupted local launch after an accepted stop at its head", async () => {
  const fixture = await launchableLocalReview();
  const { h, invoke, target } = fixture;
  const { id: launchId } = await interruptAfterLaunch({
    ...fixture, launch: { ...fixture.launch, criteriaReaderUnavailable: true },
  });
  const resolve = { ...responsePolicyRequestFixture({ headSha: target.headSha }), attempts: [], completedPasses: 0 };
  expect(await invoke(handleReviewResolve, resolve, h.native, null)).toMatchObject({
    state: "closure-open", closure: { blockers: [{ kind: "code-read-pending", launchId }] },
  });
  const offer = ReviewStopCommandEnvelopeSchema.parse(await invoke(handleReviewStop, { schemaVersion: 1, action: "offer" }));
  if (offer.state !== "offered") throw new Error("Expected a stop offer");
  expect(await invoke(handleReviewStop, { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The unavailable code read.", reason: "Proceed with the reviewed change." },
  })).toMatchObject({ state: "owner-accepted" });
  expect(await invoke(handleReviewResolve, resolve, h.native, null)).toMatchObject({ state: "owner-accepted", closure: {
    blockers: [], retired: [{ launchId, headSha: target.headSha }], acceptedStop: { kind: "holds" },
  } });
}, 60_000);

it("requires the exact launch ID when fresh preparation would duplicate unadmitted intent", async () => {
  const fixture = await launchableLocalReview();
  const { h, owner, invoke, request, launch } = fixture;
  const { id: launchId } = await interruptAfterLaunch(fixture);
  expect(await invoke(handleReviewLocalPrepare, { ...request, launch }, h.native, [1]))
    .toMatchObject({ error: { message: expect.stringContaining(launchId) } });
  expect(await invoke(handleReviewLocalPrepare, { ...request, launchId })).toMatchObject({ state: "ready" });
  expect((await listReviewLaunches(h.reference.store, owner)).map(record => record.value.id)).toEqual([launchId]);
}, 60_000);

it("refuses a local retry whose launch was superseded before it acquired the review locks", async () => {
  const fixture = await launchableLocalReview();
  const { h, owner, git, base, invoke, request, launch } = fixture;
  const first = await interruptAfterLaunch(fixture);
  const dependencies = createLocalPrepareDependencies(await resolveLocalReviewInvocation(h.native));
  await expect(prepareLocalReview({ ...request, launchId: first.id }, {
    ...dependencies,
    withLaneOperationLock: async (lock, action) => {
      const tree = await git("rev-parse", `${base}^{tree}`);
      const tip = await git("commit-tree", tree, "-p", base, "-m", "Advance the observed base");
      await git("update-ref", "refs/remotes/origin/main", tip);
      expect(await invoke(handleReviewLocalPrepare, { ...request, launchId: first.id, launch })).toMatchObject({ state: "ready" });
      return dependencies.withLaneOperationLock(lock, action);
    },
  })).rejects.toThrow("the local request was superseded; use the new launch to retry preparation");
  const active = (await listReviewLaunches(h.reference.store, owner)).at(-1)?.value;
  expect(active).toMatchObject({ supersedes: first.id });
  expect(await invoke(handleReviewLocalPrepare, { ...request, launchId: active?.id })).toMatchObject({ state: "ready" });
}, 60_000);

it("supersedes unadmitted intent when only the observed base tip changed", async () => {
  const fixture = await launchableLocalReview();
  const { h, owner, git, base, invoke, request, launch, outcomes } = fixture;
  const first = await interruptAfterLaunch(fixture);
  const tree = await git("rev-parse", `${base}^{tree}`);
  const tip = await git("commit-tree", tree, "-p", base, "-m", "Advance the observed base");
  await git("update-ref", "refs/remotes/origin/main", tip);
  expect(await invoke(handleReviewLocalPrepare, { ...request, launchId: first.id }, h.native, [1]))
    .toMatchObject({ error: { message: expect.stringContaining("head or base tip changed") } });
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare,
    { ...request, launchId: first.id, launch }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const history = await listReviewLaunches(h.reference.store, owner);
  expect(history).toHaveLength(2);
  expect(history[1]?.value).toMatchObject({ supersedes: first.id,
    codeRead: { requestId: first.codeRead?.requestId, baseTipSha: tip } });
  expect(await invoke(handleReviewLocalPrepare, { ...request, launchId: first.id }, h.native, [1]))
    .toMatchObject({ error: { message: expect.stringContaining("superseded") } });
  const effective = history[1]?.value;
  if (effective?.codeRead?.kind !== "local" || !("artifacts" in effective)) throw new Error("Expected the replacement launch");
  const { codeRead } = effective;
  const store = h.reference.store;
  const { supersedes: _supersedes, ...foreign } = effective;
  void _supersedes;
  await createReviewLaunch(store, owner, { ...foreign, id: randomUUID(), repositoryId: randomUUID(),
    recordedAt: new Date(Date.parse(effective.recordedAt) + 1).toISOString(),
    artifacts: { ...foreign.artifacts, design: [{ part: "spec", version: foreign.artifacts.taskList }] } }, []);
  const dependencies = createLocalPrepareDependencies(await resolveLocalReviewInvocation(h.native));
  expect.soft(await dependencies.launches?.findRead?.(codeRead.requestId)).toEqual(codeRead);
  expect(await invoke(handleReviewLocalPrepare, request)).toMatchObject({ state: "ready", payload: {
    operationId: prepared.payload.operationId, reviewerPayload: { design: prepared.payload.reviewerPayload.design },
  } });
  const exposed = { ...localReviewResult(prepared.payload, "exposed-review", [],
    evaluatorDisclosure({ given: [{ kind: "author-conclusions", note: "The change is correct." }] })), operationRef: prepared.payload.operationRef };
  await invoke(handleReviewLocalAttest, exposed);
  const separation = { schemaVersion: 1, pendingLocalAttestation: { schemaVersion: 1, ...exposed } };
  const asked = ReviewRespondPrintedEnvelopeSchema.parse(await invoke(handleReviewRespond, separation));
  if (asked.state !== "separation-failure") throw new Error(JSON.stringify(asked));
  const { reference, revision } = asked.payload.ask;
  expect(await invoke(handleReviewRespond, { ...separation, separationReply: { action: "rerun", reference, revision, prepareRequest: request } }))
    .toMatchObject({ state: "rerun-local-review", payload: { prepareInput: { launchId: effective.id } } });
  const finding = { findingId: "replacement-finding", severity: "minor",
    locus: "example.ts:1", evidenceUrlOrId: "source:example.ts:1" };
  await invoke(handleReviewLocalAttest, { ...localReviewResult(prepared.payload, "replacement-review", [finding]),
    operationRef: prepared.payload.operationRef });
  expect(await readCriteriaCompanion({ ...h.native, workItem: owner }, prepared.payload.operationId)).toBe(effective.id);
  const beforeMergeBase = vi.fn(async () => {});
  const { repositoryId, headSha, diffBaseSha } = prepared.payload.target;
  expect(await readLatestReviewStartingPoint({ ...h.native, store, owner, outcomes, repositoryId, beforeMergeBase }))
    .toEqual({ kind: "read", startingPoint: { headSha, diffBaseSha } });
  expect(beforeMergeBase).toHaveBeenCalledTimes(1);
}, 60_000);

async function launchedFindingsProposal() {
  const fixture = await launchableLocalReview();
  const { invoke, launch, request } = fixture;
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare,
    { ...request, launch: { ...launch, criteriaReaderUnavailable: true } }));
  if (prepared.state !== "ready") throw new Error("Expected a fresh local admission");
  const finding = { findingId: "redo-finding", severity: "major", locus: "example.ts:1", evidenceUrlOrId: "source:example.ts:1" };
  const attested = LocalAttestCommandEnvelopeSchema.parse(await invoke(handleReviewLocalAttest, {
    ...localReviewResult(prepared.payload, "findings-redo", [finding]), operationRef: prepared.payload.operationRef,
  }));
  if (attested.state !== "attested-current") throw new Error("Expected a current findings receipt");
  const source = { kind: "attested-local", receiptRef: attested.payload.receiptRef };
  const response = printedRespond(await invoke(handleReviewRespond, withReviewReport({
    schemaVersion: 1, source,
    proposal: { severityGatingPolicy: { minorGating: "record-only" },
      findings: [{ findingId: finding.findingId, sourceVerification: "verified", verificationRefs: ["source:example.ts:1"],
        verifiedSeverity: "major", disposition: "fix", title: "Incorrect value", issue: "The value is incorrect.",
        rationale: "The source confirms the finding.", recommendation: "Correct the value.", openQuestions: [] }] },
  })));
  return { ...fixture, response, source, prepared };
}

it("reports one completed pass in the response to findings on logical pass two", async () => {
  const { response, prepared } = await launchedFindingsProposal();
  expect(response).toMatchObject({ payload: {
    approvalPolicyBinding: { completedPasses: 1, finalAttempt: { reviewOperationId: prepared.payload.operationId } },
    provisionalPassAssessment: { admittedLogicalPass: 2, ceilingPassCount: 1,
      positionText: expect.stringContaining("complete passes 1 of 4"), nextActivityText: expect.stringContaining("fix check, round 1") },
  } });
}, 60_000);

it("holds the pass an approved fix takes at count one, for the allocator's next pass three", async () => {
  const { h, owner, outcomes, response, source, prepared, invoke } = await launchedFindingsProposal();
  if (response.state !== "awaiting-approval" || prepared.state !== "ready") throw new Error("Expected a proposal");
  const { proposal } = response.payload;
  const outcome = (await outcomes.read(prepared.payload.operationId))?.value;
  if (outcome?.requirement === undefined) throw new Error("Expected the stored requirement");
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = outcome.requirement;
  const policyRequest = responsePolicyRequestFixture({ repository: "owner/repository",
    headSha: outcome.target.headSha, reviewOperationId: outcome.attemptId, completedPasses: 1,
    standardReview: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } });
  const approved = await invoke(handleReviewRespond, withReviewReport({ schemaVersion: 1, source,
    dispositions: { ...proposal, state: "approved", approval: { schemaVersion: 2, semanticsVersion: "review-gate/v2",
      targetId: proposal.dispositionSet.targetId, dispositionSetId: proposal.dispositionSet.dispositionSetId,
      approvedBy: "andrew", approvedAt: "2026-10-20T15:01:00Z" } },
    policyRequest: { ...policyRequest, ceilingOverride: { target: policyRequest.target, lane: "standard",
      exhaustedPassCount: 1, nextPass: 3 } },
    conditionalNextPassAuthorization: { authorizedBy: "andrew", exhaustedPassCount: 1, nextPass: 3 },
  }));
  expect(approved).toMatchObject({ state: "ready-to-fix", payload: {
    policy: { state: "findings", payload: { pass: 2, completedPasses: 1 } } } });
  expect(approved).not.toHaveProperty("payload.conditionalPassAuthorizationId");
  const { family } = createReviewCompositionContext({ ...h.native, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected native decisions");
  expect(await family.ports.decisions.list()).toMatchObject({ status: "complete",
    records: expect.arrayContaining([expect.objectContaining({ value: expect.objectContaining({ choice: expect.objectContaining({
      kind: "held-additional-pass", completedPasses: 1, basis: { kind: "producer", producerId: outcome.attemptId } }) }) })]) });
}, 60_000);

it("accepts an exact sparse-pass ceiling reference in the response", async () => {
  const { h, owner, outcomes, response, source, prepared, invoke } = await launchedFindingsProposal();
  if (response.state !== "awaiting-approval" || prepared.state !== "ready") throw new Error("Expected a proposal");
  const { proposal } = response.payload;
  const outcome = (await outcomes.read(prepared.payload.operationId))?.value;
  if (outcome?.requirement === undefined) throw new Error("Expected the stored requirement");
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = outcome.requirement;
  const policyRequest = responsePolicyRequestFixture({ repository: "owner/repository",
    headSha: outcome.target.headSha, reviewOperationId: outcome.attemptId, completedPasses: 1,
    standardReview: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } });
  const facts = createReviewCompositionContext({ ...h.native, workItem: owner }).family.ports.inFlight.nativeFacts;
  if (facts === undefined) throw new Error("Expected native review facts");
  const ceiling = { target: policyRequest.target, lane: "standard" as const, exhaustedPassCount: 1, nextPass: 3 };
  const grant = await resolveNativeExtraPassJudgment({ facts, repositoryId: outcome.target.repositoryId,
    subject: { lineage: outcome.lineage, headSha: outcome.target.headSha, subjectDigest: outcome.target.targetId },
    policyTarget: policyRequest.target, lane: "standard", completedPasses: 1, nextLogicalPass: 3,
    actor: "andrew", now: "2026-10-20T15:01:00Z", ceilingOverride: ceiling });
  const decisionKey = grant.judgment?.ceilingOverride?.decisionKey;
  expect(decisionKey).toEqual(expect.any(String));
  const approved = await invoke(handleReviewRespond, withReviewReport({ schemaVersion: 1, source,
    dispositions: { ...proposal, state: "approved", approval: { schemaVersion: 2, semanticsVersion: "review-gate/v2",
      targetId: proposal.dispositionSet.targetId, dispositionSetId: proposal.dispositionSet.dispositionSetId,
      approvedBy: "andrew", approvedAt: "2026-10-20T15:01:00Z" } },
    policyRequest: { ...policyRequest, ceilingOverride: { ...ceiling, decisionKey } },
    conditionalNextPassAuthorization: { authorizedBy: "andrew", exhaustedPassCount: 1, nextPass: 3 },
  }), h.native, null);
  expect(approved).toMatchObject({ state: "ready-to-fix", payload: { policy: { state: "findings",
    payload: { pass: 2, completedPasses: 1 } } } });
}, 60_000);

it("replaces a cancelled launch at its logical pass and advances the retry generation", async () => {
  const { h, owner, outcomes, invoke, launch, request } = await launchableLocalReview();
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch }));
  if (prepared.state !== "ready") throw new Error("Expected a fresh local admission");
  const [original] = await listReviewLaunches(h.reference.store, owner);
  if (original === undefined) throw new Error("Expected the original launch");
  const cancelled = LocalCancelCommandEnvelopeSchema.parse(await invoke(handleReviewLocalCancel, { schemaVersion: 1,
    operationId: prepared.payload.operationId, operationRef: prepared.payload.operationRef }));
  if (!("continuation" in cancelled)) throw new Error(JSON.stringify(cancelled));
  expect(cancelled).toMatchObject({ state: "cancelled", continuation: { argv: ["arc", "review", "local", "prepare", "-"] } });
  expect(cancelled.continuation.stdin).toEqual({ schemaVersion: 1 });
  expect(cancelled.continuation.supply?.map(({ path }) => path)).toEqual([["evaluatorIdentity"], ["routingFacts"], ["launch"]]);

  expect(await invoke(handleReviewLocalPrepare, { ...request, launch,
    retryOfLaunchId: original.value.id, evaluatorIdentity: "another-independent-reviewer",
  }, h.native, [1])).toMatchObject({ error: { message: expect.stringMatching(/changes the failed review's terms.*original terms/) } });
  expect(await listReviewLaunches(h.reference.store, owner)).toEqual([original]);

  const replacement = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, {
    ...request, launch, retryOfLaunchId: original.value.id,
  }));
  if (replacement.state !== "ready") throw new Error("Expected a replacement local admission");
  expect(replacement.payload.request.requestId).not.toBe(prepared.payload.request.requestId);
  const history = await listReviewLaunches(h.reference.store, owner);
  expect(history.map(({ value }) => value.codeRead)).toMatchObject([
    { logicalPass: 2, retryGeneration: 0 }, { logicalPass: 2, retryGeneration: 1 },
  ]);
  expect(await invoke(handleReviewLocalAttest, {
    ...localReviewResult(replacement.payload, "replacement", []), operationRef: replacement.payload.operationRef,
  })).toMatchObject({ state: "attested-current" });
  expect((await outcomes.read(replacement.payload.operationId))?.value)
    .toMatchObject({ logicalPass: 2, retryGeneration: 1, outcome: "clean" });
}, 60_000);

it("admits the printed held pass at the new head after one completed review", async () => {
  const { h, owner, outcomes, git, base, invoke, launch, request } = await launchableLocalReview();
  const codeLaunch = { ...launch, criteriaReaderUnavailable: true };
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch: codeLaunch }));
  if (prepared.state !== "ready") throw new Error("Expected the first launched admission");
  expect(await invoke(handleReviewLocalAttest, {
    ...localReviewResult(prepared.payload, "prior-clean", []), operationRef: prepared.payload.operationRef,
  })).toMatchObject({ state: "attested-current" });
  const prior = (await outcomes.read(prepared.payload.operationId))?.value;
  if (prior === undefined) throw new Error("Expected a confirmed outcome");
  const basis = { kind: "producer" as const, producerId: prepared.payload.operationId };
  const oldHead = prior.target.headSha;
  const decision = await createReviewDecisionPort(h.reference.store, owner).create({
    schemaVersion: 1, lane: "standard", subject: { lineage: prior.lineage, headSha: oldHead, subjectDigest: null },
    choice: { kind: "held-additional-pass", owner, repositoryId: prior.target.repositoryId, vehicle: "singleton",
      generation: 1, completedPasses: 1, basis }, decidedBy: "andrew", decidedAt: "2026-10-20T15:01:00Z", basis: null,
  });
  await git("commit", "--allow-empty", "-m", "Advance after approval");
  const headSha = await git("rev-parse", "HEAD");
  const policy = responsePolicyRequestFixture({ repository: "owner/repository", headSha });
  const { key: decisionKey } = decision.reference;
  const printed = ReviewResolvePrintedEnvelopeSchema.parse(await invoke(handleReviewResolve, { ...policy, attempts: [],
    invocation: { mode: "force", sourceId: "codex-pr" }, additionalPassAuthorization: {
      target: { ...policy.target, headSha: oldHead }, lane: "standard", precedingProducerId: basis.producerId,
      completedPasses: 1, nextPass: 3, decisionKey,
    },
  }, h.native, null));
  if (!("continuation" in printed) || printed.continuation === undefined) throw new Error("Expected a local step");
  const { continuation } = printed;
  expect(continuation.argv, JSON.stringify(printed)).toEqual(["arc", "review", "local", "prepare", "-"]);
  const sizing = await invoke(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha } });
  expect(await invoke(handleReviewLocalPrepare, { ...continuation.stdin as object,
    evaluatorIdentity: request.evaluatorIdentity, routingFacts: request.routingFacts, launch: { ...codeLaunch, ...launchSizing(sizing) },
  })).toMatchObject({ state: "ready" });
  expect(continuation.stdin).toMatchObject({ policyJudgment: { additionalPassAuthorization: { headSha, basis, decisionKey } } });
  const history = await listReviewLaunches(h.reference.store, owner);
  expect(history.map(({ value }) => value.codeRead)).toMatchObject([
    { logicalPass: 2, retryGeneration: 0 }, { logicalPass: 3, retryGeneration: 0, heldPass: decisionKey },
  ]);
}, 60_000);

it("admits the local read printed by pre-publication with a forced pull-request reviewer", async () => {
  const { h, base, git, invoke, launch, request } = await launchableLocalReview();
  await writeFile(join(h.native.cwd, ".arc/system/arc-config.yml"),
    "branch.base: main\nreview.standard_sources: [delegated-agent, codex-pr]\n");
  await git("commit", "-am", "Configure review sources");
  const sizing = await invoke(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true, scopeSelection: { mode: "whole-target" },
    target: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha: await git("rev-parse", "HEAD") } });
  const step = localReadStep("Run the local read.", {
    judgment: { selfReview: "settled", changeSet: { changeSetState: "known", ...request.routingFacts },
      lanes: { standard: { scopeMode: "whole-target", invocation: { mode: "force", sourceId: "codex-pr" } } } },
    launches: { some: false, atHead: false, owed: true, readsLocally: true },
  }, false);
  expect(step.argv).toEqual(["arc", "review", "local", "prepare", "-"]);
  expect(await invoke(handleReviewLocalPrepare, { ...step.stdin as object, evaluatorIdentity: request.evaluatorIdentity,
    launch: { ...launch, ...launchSizing(sizing), ...(step.stdin as { launch: object }).launch },
  })).toMatchObject({ state: "ready" });
}, 60_000);

it.each(["whole-target", "chunked"] as const)("admits the printed local fallback with %s scope", async mode => {
  const { h, base, git, invoke, launch, request } = await launchableLocalReview();
  await writeFile(join(h.native.cwd, ".arc/system/arc-config.yml"),
    "branch.base: main\nreview.standard_sources: [codex-pr, delegated-agent]\n");
  await git("commit", "-am", "Configure review sources");
  const headSha = await git("rev-parse", "HEAD");
  const sizing = await invoke(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true, scopeSelection: { mode },
    target: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha } });
  const policy = StandardReviewPolicyCommandRequestSchema.parse({
    ...responsePolicyRequestFixture({ headSha, pullRequest: 42 }), completedPasses: 0,
    invocation: { mode: "force", sourceId: "codex-pr" }, attempts: [{ sourceId: "codex-pr", outcome: "rate-limited" }],
  });
  const resolved = resolveReviewPolicy({ ...policy, sources: ["codex-pr", "delegated-agent"], maxPasses: 4,
    nextPassContext: firstReviewNextPassContext });
  const printed = ReviewResolvePrintedEnvelopeSchema.parse(continueAfterResolve(policy, projectReviewResolveCommandResult(resolved)));
  if (!("continuation" in printed) || printed.continuation === undefined) throw new Error("Expected a local fallback");
  expect(printed.continuation.argv).toEqual(["arc", "review", "local", "prepare", "-"]);
  expect(await invoke(handleReviewLocalPrepare, { ...printed.continuation.stdin as object,
    evaluatorIdentity: request.evaluatorIdentity, routingFacts: request.routingFacts, launch: { ...launch, ...launchSizing(sizing) },
  }, h.native)).toMatchObject({ state: "ready" });
}, 60_000);

it("recognizes the ended request after cancellation was interrupted at outcome publication", async () => {
  const { h, owner, invoke, launch, request, outcomes } = await launchableLocalReview();
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch }));
  if (prepared.state !== "ready") throw new Error("Expected a fresh local admission");
  const [original] = await listReviewLaunches(h.reference.store, owner);
  if (original === undefined) throw new Error("Expected the original launch");
  const store = h.reference.store;
  const interrupted = new Proxy(store, { get(target, key) {
    if (key !== "write") return Reflect.get(target, key, target) as unknown;
    return async (input: Parameters<typeof store.write>[0]) => {
      const result = await target.write(input);
      if (result.status === "ok" && input.reference.kind === "review/outcome") {
        throw new Error("Interrupted after writing the review outcome");
      }
      return result;
    };
  } });
  expect(await invoke(handleReviewLocalCancel, { schemaVersion: 1, operationId: prepared.payload.operationId,
    operationRef: prepared.payload.operationRef }, { ...h.native, store: interrupted }, [1]))
    .toMatchObject({ error: { message: expect.stringContaining("Interrupted after writing the review outcome") } });
  const durable = await outcomes.read(prepared.payload.operationId);
  expect(durable?.value.outcome).toBe("terminal-failure");
  expect(await invoke(handleReviewLocalCancel, { schemaVersion: 1, operationId: prepared.payload.operationId,
    operationRef: prepared.payload.operationRef })).toMatchObject({
    state: "cancelled", payload: { outcome: "already-ended", sourceRelease: "released" },
  });
  expect(await invoke(handleReviewLocalPrepare, { ...request, launchId: original.value.id }, h.native, [1]))
    .toMatchObject({ error: { message: expect.stringContaining("already ended with terminal-failure") } });
  expect(await outcomes.read(prepared.payload.operationId)).toEqual(durable);
  expect(await listReviewLaunches(store, owner)).toEqual([original]);
}, 60_000);

it("serializes a concurrent redo and retry and lets each reach its own outcome", async () => {
  const { h, owner, outcomes, invoke, launch, request } = await launchableLocalReview();
  const redo = { ...request, launch };
  const prepare = async (input: unknown) => LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, input));
  const initial = await prepare(redo);
  if (initial.state !== "ready") throw new Error("Expected the original local admission");
  const cancel = (ready: typeof initial) => invoke(handleReviewLocalCancel, { schemaVersion: 1,
    operationId: ready.payload.operationId, operationRef: ready.payload.operationRef });
  await cancel(initial);
  const [original] = await listReviewLaunches(h.reference.store, owner);
  if (original === undefined) throw new Error("Expected the original launch");
  const retry = { ...redo, retryOfLaunchId: original.value.id };
  const contenders = [retry, redo] as const;
  const attempts = await Promise.all(contenders.map(input => invoke(handleReviewLocalPrepare, input, h.native, null)));
  const winners = attempts.flatMap(attempt => {
    const parsed = LocalPrepareCommandEnvelopeSchema.safeParse(attempt);
    return parsed.success && parsed.data.state === "ready" ? [parsed.data] : [];
  });
  expect(winners).toHaveLength(1);
  const winner = winners[0]!;
  const denied = attempts.findIndex(attempt => !LocalPrepareCommandEnvelopeSchema.safeParse(attempt).success);
  expect(attempts[denied]).toMatchObject({ error: { message: expect.stringContaining(winner.payload.operationId) } });
  expect(await cancel(winner)).toMatchObject({ state: "cancelled" });
  const loser = await prepare(contenders[denied]);
  if (loser.state !== "ready") throw new Error("Expected the previously blocked request to enter");
  expect(await invoke(handleReviewLocalAttest, {
    ...localReviewResult(loser.payload, "competing-review", []), operationRef: loser.payload.operationRef,
  })).toMatchObject({ state: "attested-current" });
  expect((await outcomes.read(winner.payload.operationId))?.value.outcome).toBe("terminal-failure");
  expect((await outcomes.read(loser.payload.operationId))?.value.outcome).toBe("clean");
  expect((await listReviewLaunches(h.reference.store, owner)).slice(1).map(({ value }) => value.codeRead))
    .toEqual(expect.arrayContaining([expect.objectContaining({ logicalPass: 2, retryGeneration: 1 }),
      expect.objectContaining({ logicalPass: 3, retryGeneration: 0 })]));
}, 60_000);

it.each(["source", "local-review", "lane-progress"] as const)(
  "recovers the exact launched request after interruption at the %s write", async boundary => {
    const { h, owner, request, launch, invoke } = await launchableLocalReview();
    const input = await resolveLocalReviewInvocation(h.native);
    const dependencies = createLocalPrepareDependencies(input);
    const sourceStore = dependencies.sourceStore;
    const operations = dependencies.operationStore;
    const append = sourceStore.appendSource.bind(sourceStore);
    const publish = operations.publishOperation.bind(operations);
    const interruption = `Interrupted after writing ${boundary}`;
    if (boundary === "source") {
      vi.spyOn(sourceStore, "appendSource").mockImplementation(async source => {
        await append(source);
        throw new Error(interruption);
      });
    } else {
      vi.spyOn(operations, "publishOperation").mockImplementation(async (state, version) => {
        const result = await publish(state, version);
        if (state.kind === boundary) throw new Error(interruption);
        return result;
      });
    }
    const output: string[] = [];
    await handleReviewLocalPrepare("-", { resolveRoot: () => h.native.cwd,
      readText: async () => JSON.stringify({ ...request, launch }), write: value => output.push(value),
      setExitCode: () => {}, prepare: supplied => prepareLocalReview(supplied, dependencies) }, undefined, h.native);
    expect(JSON.parse(output.join(""))).toMatchObject({ error: { message: expect.stringContaining(interruption) } });
    vi.restoreAllMocks();
    const [original] = await listReviewLaunches(h.reference.store, owner);
    if (original === undefined) throw new Error("Expected the original launch");
    const { family } = createReviewCompositionContext({ ...h.native, workItem: owner });
    if (family.mode !== "stored") throw new Error("Expected native claims");
    const claims = await family.ports.inFlight.readReviewPassClaims();
    expect(claims.filter(claim => claim.pendingOperationId !== undefined)).toHaveLength(boundary === "lane-progress" ? 1 : 0);
    const resumed = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request,
      launchId: original.value.id, ...(boundary === "lane-progress" ? { launch } : {}) }));
    if (resumed.state !== "ready") throw new Error("Expected the original request to resume");
    expect(await family.ports.inFlight.readReviewPassClaims()).toEqual(expect.arrayContaining([
      expect.objectContaining({ logicalPass: original.value.codeRead?.logicalPass, retryGeneration: 0,
        pendingOperationId: resumed.payload.operationId }),
    ]));
    expect(await listReviewLaunches(h.reference.store, owner)).toEqual([original]);
  }, 60_000);

it("does not admit a redundant read after a complete result at the local admission ceiling", async () => {
  const { h, owner, base, outcomes, invoke, launch, request, target } = await launchableLocalReview(1);
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const { reasons, rubricDigest, retrigger } = projectStandardReviewObligation(resolveReviewRouting({
    schemaVersion: 1, changeSetState: "known", ...request.routingFacts,
    assurance: { workContext: "work-unit", workClass: "Light" }, activity: { selfReview: true },
  }).decision);
  const earlier = ReviewOutcomeSchema.parse(localOutcome({ target, logicalPass: 5, reasons, rubricDigest, retrigger,
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid, headSha: target.headSha } }));
  await outcomes.create(earlier);
  const basis = launch.sizedAt.basis;
  const requestId = reviewOutcomeLaunchRequestId(earlier);
  if (basis?.kind !== "singleton" || requestId === null) {
    throw new Error("Expected the complete prior launch binding");
  }
  await createReviewLaunch(h.reference.store, owner, { schemaVersion: 1, id: randomUUID(),
    repositoryId: earlier.target.repositoryId, recordedAt: earlier.endedAt, criteria: [], artifacts: basis.artifacts,
    binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha: target.headSha } },
    codeRead: { kind: "local", orderedRead: null, requestId, logicalPass: earlier.logicalPass, retryGeneration: 0, baseTipSha: base } }, []);
  await recordLocalResultConfirmation(h.reference.store, owner, earlier, earlier.endedAt);
  expect(await invoke(handleReviewLocalPrepare, { ...request, launch }, h.native, [1]))
    .toMatchObject({ error: { message: expect.stringContaining("pass-complete/none") } });
  expect(await listReviewLaunches(h.reference.store, owner)).toHaveLength(1);
}, 60_000);

it("allows one replacement of a cancelled launch and starts a fresh pass after a second cancel", async () => {
  const { h, owner, invoke, launch, request, outcomes } = await launchableLocalReview();
  const prepare = async (retryOfLaunchId?: string) => {
    const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch, retryOfLaunchId }));
    if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
    return prepared.payload;
  };
  const cancel = (payload: Awaited<ReturnType<typeof prepare>>) => invoke(handleReviewLocalCancel, {
    schemaVersion: 1, operationId: payload.operationId, operationRef: payload.operationRef,
  });
  const original = await prepare();
  await cancel(original);
  const originalLaunch = (await listReviewLaunches(h.reference.store, owner)).at(-1)!.value;
  const replacement = await prepare(originalLaunch.id);
  await cancel(replacement);
  const replacementLaunch = (await listReviewLaunches(h.reference.store, owner)).at(-1)!.value;
  expect(await invoke(handleReviewLocalPrepare, { ...request, launch, retryOfLaunchId: replacementLaunch.id }, h.native, null))
    .toMatchObject({ error: { message: expect.stringMatching(/one replacement was also cancelled.*Owner-accepted stop at this head.*arc review stop.*new head.*arc review respond.*launch a fresh review/i) } });
  const fresh = await prepare();
  expect(await invoke(handleReviewLocalAttest, {
    ...localReviewResult(fresh, "fresh-pass", []), operationRef: fresh.operationRef,
  })).toMatchObject({ state: "attested-current" });
  expect((await outcomes.read(fresh.operationId))?.value).toMatchObject({ logicalPass: 3, retryGeneration: 0, outcome: "clean" });
}, 60_000);

it.each(["cancel", "attest"] as const)("keeps one result when %s takes the local review lock first", async first => {
  const { h, owner, invoke, launch, request, outcomes } = await launchableLocalReview();
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const { operationId, operationRef } = prepared.payload;
  const operation = { schemaVersion: 1, operationId, operationRef };
  const attestation = { ...localReviewResult(prepared.payload, "racing-review", []), operationRef };
  const reached = cancelRaceBarrier();
  const resume = cancelRaceBarrier();
  const store = new Proxy(h.reference.store, { get(target, key) {
    if (key !== "write") return Reflect.get(target, key, target) as unknown;
    return async (input: Parameters<typeof target.write>[0]) => {
      if (input.reference.kind === (first === "cancel" ? "review/decision" : "review/outcome")) {
        reached.release();
        await resume.promise;
      }
      return target.write(input);
    };
  } });
  const paused = { ...h.native, store };
  const winner = first === "cancel" ? invoke(handleReviewLocalCancel, operation, paused, null)
    : invoke(handleReviewLocalAttest, attestation, paused, null);
  const won = await Promise.race([reached.promise.then(() => true), winner.then(() => false)]);
  expect(won).toBe(true);
  const loser = first === "cancel" ? invoke(handleReviewLocalAttest, attestation, h.native, null)
    : invoke(handleReviewLocalCancel, operation, h.native, null);
  resume.release();
  const [wonResult, lostResult] = await Promise.all([winner, loser]);
  if (first === "cancel") {
    expect(wonResult).toMatchObject({ state: "cancelled" });
    expect(lostResult).toMatchObject({ error: { message: expect.stringContaining("arc review local cancel") } });
    expect(await invoke(handleReviewLocalCancel, operation)).toMatchObject({ state: "cancelled", payload: { outcome: "already-ended" } });
  } else {
    expect(wonResult).toMatchObject({ state: "attested-current" });
    expect(lostResult).toMatchObject({ state: "terminal-operation", nextAction: "resume-review" });
  }
  const ending = await outcomes.read(operationId);
  expect(ending?.value.outcome).toBe(first === "cancel" ? "terminal-failure" : "clean");
  const decisions = await createReviewDecisionPort(h.reference.store, owner).list();
  if (decisions.status !== "complete") throw new Error(decisions.reason);
  expect(decisions.records.filter(({ value }) => value.choice.kind === "local-dispatch-cancelled"))
    .toHaveLength(first === "cancel" ? 1 : 0);
}, 60_000);


function cancelRaceBarrier() {
  let complete: (() => void) | undefined;
  const promise = new Promise<void>(resolve => { complete = resolve; });
  return { promise, release: () => complete?.() };
}

async function preparedDesignRead() {
  const fixture = await launchableLocalReview();
  const { h, owner, invoke, launch, request } = fixture;
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { ...request, launch }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const [original] = await listReviewLaunches(h.reference.store, owner);
  if (original === undefined || !("artifacts" in original.value)) throw new Error("Expected the singleton launch");
  const spec = recordReferences["work-item/spec"](owner);
  const cancel = () => invoke(handleReviewLocalCancel, { schemaVersion: 1, operationId: prepared.payload.operationId,
    operationRef: prepared.payload.operationRef });
  const replace = async () => {
    const sizing = await invoke(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true,
      target: { kind: "change-set", headSha: await fixture.git("rev-parse", "HEAD"), diffBaseSha: fixture.base, baseRef: "main" } });
    return LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare,
      { ...request, launch: { ...launch, ...launchSizing(sizing) }, retryOfLaunchId: original.value.id }));
  };
  return { ...fixture, prepared, original: original.value, bound: original.value.artifacts.design, spec, cancel, replace };
}

it("gives a launched local read the design its launch bound, as text, on admission and replay", async () => {
  const { invoke, request, prepared, original, bound } = await preparedDesignRead();
  const design = [{ part: "spec", version: bound[0].version, content: "# Example\n" }];
  expect(prepared.payload.reviewerPayload.design).toEqual(design);
  expect(await invoke(handleReviewLocalPrepare, { ...request, launchId: original.id })).toMatchObject({ state: "ready",
    payload: { operationId: prepared.payload.operationId, reviewerPayload: { design } } });
}, 60_000);

it.each(["changed", "missing"] as const)("refuses a prepared read whose design is %s since its launch, then its replacement reads the design as it stands",
  async change => {
    const { h, invoke, request, prepared, original, bound, spec, cancel, replace } = await preparedDesignRead();
    const current = lifecycleSuccess(await h.reference.store.read({ reference: spec }));
    lifecycleSuccess(await h.reference.store.write(change === "changed"
      ? { action: "put", reference: spec, expected: current.version, content: "# Amended example\n",
        provenance: { verb: "save", lifecycleAction: "edit" } }
      : { action: "remove", reference: spec, expected: current.version, provenance: { verb: "save", lifecycleAction: "edit" } }));
    const refused = await invoke(handleReviewLocalPrepare, { ...request, launchId: original.id }, h.native, [1]);
    expect(refused).toMatchObject({ error: { message: expect.stringContaining(change === "changed"
      ? `spec-example.md changed after the launch bound version ${bound[0].version}`
      : `spec-example.md, which the launch bound at version ${bound[0].version}, is missing`) } });
    expect(JSON.stringify(refused)).toContain(`arc review local cancel`);
    expect(JSON.stringify(refused)).toContain(`size the changeset and prepare its replacement with a new launch naming retryOfLaunchId ${original.id}`);
    if (change === "missing") await h.reference.seed(spec, "# Restored example\n");
    expect(await cancel()).toMatchObject({ state: "cancelled" });
    const replacement = await replace();
    if (replacement.state !== "ready") throw new Error(JSON.stringify(replacement));
    const restored = lifecycleSuccess(await h.reference.store.read({ reference: spec }));
    expect(replacement.payload.operationId).not.toBe(prepared.payload.operationId);
    expect(replacement.payload.reviewerPayload.design).toEqual([{ part: "spec", version: restored.version,
      content: change === "changed" ? "# Amended example\n" : "# Restored example\n" }]);
  }, 60_000);

it("refuses a prepared read whose design holds a conflict, then replays it once the conflict is resolved", async () => {
  const { h, owner, invoke, request, prepared, original, bound } = await preparedDesignRead();
  const conflict = recordReferences["work-item/conflict-record"](owner, "spec-conflict");
  const read = h.reference.store.read.bind(h.reference.store);
  let held = true;
  h.reference.store.read = async input => {
    const result = await read(input);
    return held && input.reference.kind === "work-item/spec" && result.status === "ok"
      ? { status: "ok", result: { ...result.result, conflicts: [conflict] } } : result;
  };
  expect(await invoke(handleReviewLocalPrepare, { ...request, launchId: original.id }, h.native, [1])).toMatchObject({ error: {
    message: expect.stringContaining(`spec-example.md holds unresolved conflicts. Conflict records: ${JSON.stringify(conflict)}`),
  } });
  held = false;
  expect(await invoke(handleReviewLocalPrepare, { ...request, launchId: original.id })).toMatchObject({ state: "ready",
    payload: { operationId: prepared.payload.operationId,
      reviewerPayload: { design: [{ part: "spec", version: bound[0].version, content: "# Example\n" }] } } });
}, 60_000);
