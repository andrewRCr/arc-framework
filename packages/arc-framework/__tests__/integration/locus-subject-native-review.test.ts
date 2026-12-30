/** Production locus callbacks recover portable pending fixes without checkout projections. */
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { mkdir, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { inProcessReview, localReviewResult } from "../helpers/in-process-review.js";
import { criteriaWalkLaunch } from "../helpers/review-protocol.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { reviewEvidenceFixture } from "../fixtures/review-evidence.js";
import { writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { singletonPendingBoundary } from "../fixtures/review-boundary.js";
import { singletonReadinessFixture } from "../helpers/store/publication-fixture.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { writeMetaCurrentWorkflow } from "../../src/lib/store/kinds/meta/writers.js";
import { recordReferences, sameReference } from "../../src/lib/store/identity.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { RepositoryDeliveryPlanStore } from "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import { deliverySingleMemberStackPlanFixture } from "../fixtures/delivery-plan.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { runDerivedLocusStateProbe } from "../../src/handlers/derived-locus-state-probe.js";
import { composeSessionInitStatus } from "../../src/handlers/status.js";
import { createSessionStatusContext } from "../../src/handlers/status/session-context.js";
import { compileSessionInitAgenda } from "../../src/commands/agenda/compile.js";
import { createAgendaReadPort } from "../../src/commands/agenda/compile-input.js";
import { assertSessionInitProbeResult } from "../../src/commands/status/schema.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { SingletonPublicationBoundarySchema } from "../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { publishNativeReviewApproval } from "../../src/scripts/review-gate/runtime/native-review-approval.js";
import { composeReviewDispositionRecord } from "../../src/lib/store/kinds/review/evidence/composed-record.js";
import { createRepositoryReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { resolveReviewSourceInvocation } from "../../src/scripts/review-gate/runtime/source-invocation.js";
import { bindReviewSourceReference, parseReviewSourceReference } from "../../src/scripts/review-gate/core/review-source-reference.js";
import { LocalAttestCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { timeLimit } from "../helpers/time-limit.js";

async function singletonCheckout(workflow?: "prepare-work-unit" | "integrate-work-unit") {
  const h = await createReviewRepositoryHarness(); onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const projectId = "123e4567-e89b-42d3-a456-426614174099", name = "example", branch = "topic/opaque";
  await h.reference.seedProject(projectId);
  await git("config", "arc.identity", "andrew");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    "branch.base: main\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: 4\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await writeFile(join(cwd, "example.ts"), "export const value = 0;\n");
  await git("add", "."); await git("commit", "-m", "Configure project");
  await git("update-ref", "refs/remotes/origin/main", "HEAD");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "example.ts"), "export const value = 1;\n");
  await git("commit", "-am", "Implement example");
  const primary = await h.reference.seedMeta(name, { owner: "andrew", branch: null, workClass: "Light",
    design: ["spec-example.md"], taskList: "tasks-example.md",
    ...(workflow === "integrate-work-unit" && { state: "Integrating", currentWorkflow: workflow }),
  }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  await h.reference.seed(recordReferences["work-item/spec"](primary.reference.owner), "# Example\n");
  await h.reference.seed(recordReferences["work-item/task-list"](primary.reference.owner),
    "# Task List\n\n## **Phase 1:** Build\n\n### `[x]` **1.1 Complete**\n\n## Success Criteria\n\n- [x] The example is built.\n");
  if (workflow === "prepare-work-unit") {
    const meta = lifecycleSuccess(await h.reference.store.read({ reference: primary.reference }));
    lifecycleSuccess(await h.reference.store.write({ action: "put", reference: meta.reference, expected: meta.version,
      placement: { kind: "active" }, content: writeMetaCurrentWorkflow(meta.content, workflow),
      provenance: { verb: workflow, lifecycleAction: "prepare" } }));
  }
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: "2026-10-20T15:00:00Z",
    createdFor: boundWorkUnitSubject(primary) });
  const probe = () => runDerivedLocusStateProbe({ ...h.native, identity: "andrew", baseBranch: "main", archiveCadence: "manual" });
  const projectedBoundary = async () => {
    const context = (await probe()).active?.context;
    if (context?.kind !== "resolved") throw new Error(`Expected a resolved locus: ${JSON.stringify(context)}`);
    return context.integrationBoundary;
  };
  const boundary = singletonPendingBoundary(primary.reference.owner, await git("rev-parse", "HEAD"));
  return { h, cwd, exec, git, projectId, name, branch, primary, probe, projectedBoundary, boundary };
}

it("keeps the preparing singleton in execution until review starts", async () => {
  const { probe, projectedBoundary } = await singletonCheckout("prepare-work-unit");
  expect((await probe()).active?.context).toMatchObject({ kind: "resolved", sessionType: "execution" });
  expect(await projectedBoundary()).toBeNull();
});

it("keeps private-plan detection at a fixed read count as completed aliases grow", async () => {
  const { h, cwd, exec, name, probe } = await singletonCheckout("prepare-work-unit");
  const store = h.reference.store;
  const list = vi.spyOn(store, "list"), lookup = vi.spyOn(store, "lookup");
  onTestFinished(() => { list.mockRestore(); lookup.mockRestore(); });
  const read = async () => {
    list.mockClear();
    lookup.mockClear();
    const frame = await probe();
    expect(frame.active?.context).toMatchObject({ kind: "resolved" });
    return { transitionLists: list.mock.calls.filter(([input]) => input.kind === "lineage/transition").length,
      completedAliases: lookup.mock.calls.filter(([input]) => input.kind === "slug" && input.slug.startsWith("old-finished-")).length };
  };
  const withoutPlan = await read();
  const plan = deliverySingleMemberStackPlanFixture(undefined, name);
  const plans = new RepositoryDeliveryPlanStore(new RepositoryGitCommonStatePublisher(exec, cwd), DeliveryPlanV1Codec);
  expect(await plans.publishCurrent(plan.planId, plan, null)).toMatchObject({ status: "ok" });
  const withPlan = await read();
  for (let index = 0; index < 12; index++) {
    const record = await h.reference.seedMeta(`finished-${index}`, { state: "Shipped", currentWorkflow: null,
      completed: "2026-10-01", prUrl: "https://example.test/pull/1" },
    { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
    const stored = [...store.state.records.values()].find(value => sameReference(value.reference, record.reference));
    if (stored === undefined) throw new Error("Expected the completed fixture record");
    stored.formerSlugs.push(`old-finished-${index}`);
  }
  expect(withPlan).toEqual(withoutPlan);
  expect(await read()).toEqual(withoutPlan);
}, timeLimit("derived65685ms"));

it.each([
  ["prepare-work-unit", "prepublication", "verify-work-unit"],
  ["integrate-work-unit", "integration", "integrate-work-unit"],
] as const)("keeps active status readable and stops the agenda during %s when the boundary read is refused", async (workflow, sessionType,
  resolved) => {
  const { h, cwd, exec, primary, branch, projectId, boundary: pending } = await singletonCheckout(workflow);
  const store = h.reference.store, { owner } = primary.reference;
  const boundary = workflow === "integrate-work-unit"
    ? SingletonPublicationBoundarySchema.parse({ ...pending, locus: "publication-claimed",
      readinessBinding: await singletonReadinessFixture({ cwd, exec, store, owner, repositoryId: projectId }),
      nextAction: { kind: "continue-publication", command: `git push origin ${branch}`, interactionText: "Continue publication." } })
    : pending;
  await writeSubmissionBoundary(cwd, boundary, null, { store, owner });
  const reference = recordReferences["review/integration-boundary"](owner);
  const condition = "The stored boundary's objects are missing.";
  const remedy = "Restore or fetch the missing boundary objects, then retry.";
  const read = store.read.bind(store);
  const fault = vi.spyOn(store, "read").mockImplementation(async input => sameReference(input.reference, reference)
    ? { status: "refused", refusal: { code: "state-unresolvable", class: "recoverable", reference,
      historyRefs: [], condition, remedy: { text: remedy } } } : read(input));
  onTestFinished(() => { fault.mockRestore(); });
  const run = async () => {
    const raw = createRawGitExec(cwd);
    const context = await createSessionStatusContext(cwd, exec, raw, raw, undefined, { store });
    const { result } = await composeSessionInitStatus(context);
    assertSessionInitProbeResult(result);
    const compiled = await compileSessionInitAgenda({
      envelope: result, signals: {}, answers: { answered: {}, done: [] },
      read: createAgendaReadPort(cwd, exec), entry: context,
    });
    if (!compiled.ok) throw new Error(JSON.stringify(compiled.refusal));
    return { active: result.active, agenda: compiled.agenda };
  };

  const refused = await run();
  expect(fault.mock.calls.some(([input]) => sameReference(input.reference, reference))).toBe(true);
  fault.mockRestore();
  const repaired = await run();
  const activeMeta = { resolution: "single", path: expect.stringMatching(/\/meta-example\.md$/u),
    taskListPath: expect.stringMatching(/\/tasks-example\.md$/u) };
  expect(repaired.active).toMatchObject({ ok: true, value: { ...activeMeta, sessionType, currentWorkflow: resolved,
    integrationBoundary: boundary, warnings: [] } });
  expect(refused.active, JSON.stringify(refused.active)).toMatchObject({ ok: true, value: { ...activeMeta, sessionType: null,
    integrationBoundary: null, warnings: expect.arrayContaining([expect.stringContaining(condition), expect.stringContaining(remedy)]) } });
  expect(repaired.agenda.steps.at(-1)).toMatchObject({ type: "gate", kind: "proceed" });
  expect(refused.agenda.steps.at(-1)).toMatchObject({ type: "gate", kind: "stop", autoProceed: false });
  const rendered = refused.agenda.steps.flatMap(step => step.type === "render" || step.type === "note" ? [step.text] : []).join("\n");
  expect(rendered).toContain(condition);
  expect(rendered).toContain(remedy);
});

it("recovers a stored pending fix after execution pruning and keeps its source owner through slug reuse", async () => {
  const { h, cwd, exec, git, projectId, name, branch, primary, probe, projectedBoundary, boundary }
    = await singletonCheckout();
  await writeSubmissionBoundary(cwd, boundary, null, { store: h.reference.store, owner: primary.reference.owner });
  const invocation = { ...h.native, workItem: primary.reference.owner };
  const launch = criteriaWalkLaunch(await inProcessReview.size(cwd, { schemaVersion: 1, forLaunch: true }, invocation));
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await inProcessReview.prepare(cwd, { schemaVersion: 1, launch,
    evaluatorIdentity: "independent-reviewer", routingFacts: { contentKind: "code-bearing", reviewRisk: "routine",
      changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary" } }, invocation));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const attested = LocalAttestCommandEnvelopeSchema.parse(await inProcessReview.attest(cwd, {
    ...localReviewResult(prepared.payload, "pending-native-review", [{ findingId: "fix-1", severity: "major",
      locus: "example.ts:1", evidenceUrlOrId: "source:example.ts:1" }]), operationRef: prepared.payload.operationRef,
  }, invocation));
  if (attested.state !== "attested-current") throw new Error(JSON.stringify(attested));
  const context = createReviewCompositionContext(invocation);
  if (context.family.mode !== "stored") throw new Error("Expected stored review ports");
  const stored = await context.family.ports.outcomes.read(prepared.payload.operationId);
  if (stored === null) throw new Error("Expected actual producer outcome");
  await publishNativeReviewApproval({ ...context.family.ports, readProjectId: context.projectId,
    record: composeReviewDispositionRecord(stored.value, [{ ...reviewEvidenceFixture(stored.value, "fix"),
      binding: { kind: "singleton", singleton: { workUnit: boundary.workUnit, uid: boundary.ownerUid, headSha: boundary.headSha } } }], primary.reference.owner),
    now: () => "2026-10-20T15:01:00Z" });
  const meta = lifecycleSuccess(await h.reference.store.read({ reference: primary.reference }));
  lifecycleSuccess(await h.reference.store.write({ action: "put", reference: meta.reference, expected: meta.version, placement: { kind: "active" },
    content: writeMetaCurrentWorkflow(meta.content, "prepare-work-unit"), provenance: { verb: "prepare-work-unit", lifecycleAction: "prepare" } }));
  await writeFile(join(cwd, "example.ts"), "export const value = 2;\n");
  await git("commit", "-am", "Apply approved fix");
  const publisher = new RepositoryGitCommonStatePublisher(exec, cwd);
  for (const namespace of ["in-flight", "sources", "evidence"] as const) {
    const location = { root: "review-gate", namespace } as const;
    for (const entry of await publisher.snapshot(location)) if (entry.kind === "file") {
      await publisher.update(location, entry.name, () => ({ kind: "delete", result: undefined }));
    }
    expect(await publisher.snapshot(location)).toEqual([]);
  }
  for (const path of [".arc/active/tasks-example.md", ".arc/system/.internal/candidates/example.json",
    ".arc/system/.internal/candidates/example.boundary.json"]) await expect(access(join(cwd, path))).rejects.toThrow();
  expect((await probe()).active?.context).toMatchObject({ kind: "resolved", sessionType: "prepublication",
    workflow: "verify-work-unit", branch });
  expect(await projectedBoundary()).toEqual(boundary);
  const approved = await context.family.ports.dispositions.readDispositionRecord(prepared.payload.operationId);
  if (approved?.source.kind !== "attested-local") throw new Error("Expected native local source");
  const source = parseReviewSourceReference(approved.source.receiptRef, "attested-local", true);
  expect(source).toMatchObject({ workItem: primary.reference.owner, durableRef: stored.value.attemptId });
  const original = await resolveReviewSourceInvocation(h.native, approved.source.receiptRef, "attested-local");
  const result = await createRepositoryReviewResultReader(publisher, original.invocation).readResult(prepared.payload.operationId);
  expect(result.target).toEqual(stored.value.target);
  const current = lifecycleSuccess(await h.reference.store.read({ reference: primary.reference }));
  lifecycleSuccess(await h.reference.store.write({ action: "remove", reference: current.reference, expected: current.version,
    provenance: { verb: "remove", lifecycleAction: "remove" } }));
  const replacement = await h.reference.seedMeta(name, { owner: "andrew" });
  const forged = bindReviewSourceReference({ ...source, workItem: replacement.reference.owner, repositoryId: projectId });
  await expect(resolveReviewSourceInvocation(invocation, forged, "attested-local")).rejects.toThrow("operation reference names another work item");
  const restored = await resolveReviewSourceInvocation(h.native, approved.source.receiptRef, "attested-local");
  expect(await createRepositoryReviewResultReader(publisher, restored.invocation).readResult(prepared.payload.operationId)).toEqual(result);
  // Reinstall the original primary by exact UID; the replacement slug cannot become its authority.
  const replacementMeta = lifecycleSuccess(await h.reference.store.read({ reference: replacement.reference }));
  lifecycleSuccess(await h.reference.store.write({ action: "remove", reference: replacementMeta.reference, expected: replacementMeta.version,
    provenance: { verb: "remove", lifecycleAction: "remove" } }));
  lifecycleSuccess(await h.reference.store.write({ action: "put", reference: current.reference, expected: null,
    content: current.content, placement: current.placement, links: current.links, provenance: { verb: "restore", lifecycleAction: "create" } }));
  expect(await projectedBoundary()).toEqual(boundary);
}, timeLimit("derived43790ms"));
