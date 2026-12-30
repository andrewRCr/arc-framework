/** Native applicability selection completes in the store with no projected record to stage. */
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { expect, it, onTestFinished, vi } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { handleCandidateApplicabilityResolve } from "../../src/handlers/candidate.js";
import { runActiveStatus } from "../../src/commands/active/status.js";
import { runDerivedLocusStateProbe } from "../../src/handlers/derived-locus-state-probe.js";
import { writeMetaCurrentWorkflow } from "../../src/lib/store/kinds/meta/writers.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { handleReviewPrePublication, handleReviewResolve } from "../../src/handlers/review.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { TransientIdentityRecordSchema } from "../../src/lib/errand/identity-record.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { deliveryStackPlanForWorkUnitFixture } from "../fixtures/delivery-plan.js";
import { deliveryStateFixture } from "../fixtures/delivery-state.js";
import { DeliveryReviewMemberVehicleSchema } from "../../src/lib/delivery/review-vehicle.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { RepositoryDeliveryPlanStore, RepositoryDeliveryStateStore } from "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import { createCandidateAttestation, candidateReviewApplicabilitySelections } from "../../src/lib/work-unit/candidate-attestation.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { readGitCandidateTargetBase } from "../../src/lib/work-unit/git-candidate-effective-target.js";
import { AttestCommandInputSchema, attestCandidateWithReviewBoundary, publishCandidateWithReviewBoundary } from "../../src/handlers/lifecycle-delivery-review.js";
import { createUserIOContext, createRawGitExec } from "../../src/lib/io-context.js";
import { projectGitReviewContributionApplicability } from "../../src/scripts/review-gate/policy/git-review-contribution-applicability.js";
import { readCandidateRecordVersioned } from "../../src/lib/store/kinds/review/candidate/access.js";
import { removeWorktreeMarker, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { projectGitCandidateApplicability } from "../../src/lib/work-unit/git-candidate-applicability.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/index.js";
import { lackingEndedHistory } from "../helpers/store/ended-history.js";
import { timeLimit } from "../helpers/time-limit.js";

async function selection(options: { archived?: boolean; liveNamesake?: boolean; bound?: boolean; errand?: boolean } = {}) {
  const { archived = false, errand = false } = options;
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const projectId = "123e4567-e89b-42d3-a456-426614174099", branch = errand ? "chore/example" : "feat/example";
  await h.reference.seedProject(projectId);
  await git("config", "arc.identity", "test-user");
  await git("config", `url.${h.origin}.insteadOf`, "https://github.com/owner/repository.git");
  await git("remote", "set-url", "origin", "https://github.com/owner/repository.git");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "branch.base: main\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure project");
  await git("update-ref", "refs/remotes/origin/main", "HEAD");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "feature.txt"), "reviewed\n");
  await git("add", "feature.txt");
  await git("commit", "-m", "Implement feature");
  const collected = await collectGitCandidateSubject({ cwd, name: "example", baseBranch: "main", exec });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const links = { branches: [{ repository: projectId, ref: branch, linkedAs: "adopted" as const, excluded: [] }] };
  const claimId = "1".repeat(32);
  const errandRecord = TransientIdentityRecordSchema.parse({
    version: 3, kind: "errand", purpose: "errand", slug: "example", branch: "chore/example", claimId, owner: "test-user",
    origin: "description", originEntry: null, intent: "Review a change", state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-20T12:00:00Z", updatedAt: "2026-10-20T12:00:00Z",
  });
  if (errandRecord.kind !== "errand") throw new Error("Expected Errand record");
  const primary = errand ? await h.reference.seedErrand(errandRecord, links)
    : await h.reference.seedMeta("example", { branch: null, taskList: "tasks-example.md",
      ...(archived ? { state: "Shipped", currentWorkflow: null } : {}) },
    archived ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } : { kind: "active" }, links);
  if (!errand) await h.reference.seed(recordReferences["work-item/task-list"](primary.reference.owner), verificationTaskList("x"));
  if (options.liveNamesake === true) await h.reference.seedMeta("example", { branch: null }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: "feat/example-next", linkedAs: "created", excluded: [] }] });
  const record = { schemaVersion: 1 as const, semanticsVersion: "candidate-attestation/v1" as const,
    subject: collected.target.subject, attestation: createCandidateAttestation({ workUnit: "example", subject: collected.target.subject,
      baseRevision: collected.target.revision, attestedBy: "test-user", attestedAt: "2026-10-20T12:00:00Z",
      verificationEvidenceRef: "test://verification" }), transitions: [], lineageAttestations: [] };
  const saved = errand ? { version: record.attestation.candidateId }
    : await h.reference.seedCandidate(primary.reference.owner, record);
  const marker = { spawningIdentity: "test-user", createdAt: "2026-10-20T12:00:00Z" };
  await writeWorktreeMarker(cwd, errand
    ? { ...marker, spawnedByArc: true, provisioning: "ready", createdFor: { kind: "errand", slug: "example", claimId } }
    : { ...marker, spawnedByArc: false, createdFor: boundWorkUnitSubject(primary) });
  await writeFile(join(cwd, "feature.txt"), "changed\n");
  await git("commit", "-am", "Adjust feature");
  const currentHead = await git("rev-parse", "HEAD");
  const basis = await readGitCandidateTargetBase({ cwd, revision: currentHead, baseBranch: "main", exec });
  if (basis.status !== "resolved") throw new Error(basis.detail);
  const base = basis.base;
  const projection = await projectGitReviewContributionApplicability({ selector: { schemaVersion: 1, repositoryId: projectId,
    repository: "owner/repository", pullRequest: 42, lane: "standard", sourceId: "codex-pr", priorAttemptId: "attempt-prior",
    priorHead: collected.target.revision, currentHead, priorBase: base, currentBase: base }, exec: createRawGitExec(cwd),
    observeEndpoints: async () => ({ head: currentHead, base }) });
  if (projection.state !== "decision-required") throw new Error("Expected a bounded change to the reviewed contribution");
  const request = { kind: "review-applicability-selection", offer: { schemaVersion: 1, kind: "review-applicability-selection",
    workUnitId: "example", expectedRecordVersion: saved.version, candidateId: record.attestation.candidateId,
    projection, choices: ["covered", "review-required"], interactionText: "Classify the review residual." },
    selection: { selectedBy: "test-user", selectedAt: "2026-10-20T12:01:00Z", choice: "covered" } };
  const current = await collectGitCandidateSubject({ cwd, name: "example", baseBranch: "main", exec });
  if (current.status !== "collected") throw new Error(current.detail);
  const candidateId = record.attestation.candidateId;
  const decision = await projectGitCandidateApplicability({
    request: { candidateId, baselineTarget: collected.target, currentTarget: current.target, currentBase: base },
    exec: createRawGitExec(cwd), observeEndpoints: async () => ({ candidateHead: currentHead, baseHead: base }),
  });
  if (decision.state !== "decision-required") throw new Error("Expected a bounded change to the Candidate subject");
  const versionRequest = { schemaVersion: 1, expectedRecordVersion: saved.version, candidateId, priorTarget: collected.target,
    currentTarget: current.target, currentBase: base, projectionDigest: decision.projectionDigest,
    residualDigest: decision.residualDigest, selectedBy: "test-user", choice: "covered" };
  const invocation = { cwd, exec, projectId: h.reference.projectId,
    ...(options.bound === false || errand ? {} : { workItem: primary.reference.owner }) };
  const invoke = async (store: Store = h.reference.store, payload: unknown = request) => {
    let output = "";
    const exits: number[] = [];
    await handleCandidateApplicabilityResolve("example", "-", undefined, { readText: async () => JSON.stringify(payload),
      write: text => { output += text; }, setExitCode: code => exits.push(code) },
    { ...invocation, store });
    return { exits, result: JSON.parse(output) };
  };
  return { h, cwd, git, primary, invoke, invocation, request, versionRequest };
}

function trapCandidateAccess(store: Store) {
  const read = store.read.bind(store);
  const write = store.write.bind(store);
  const batch = store.batch.bind(store);
  const attempts: string[] = [];
  store.read = input => {
    if (input.reference.kind === "review/candidate") {
      attempts.push("read");
      throw new Error("Unexpected Candidate read");
    }
    return read(input);
  };
  store.write = input => {
    if (input.reference.kind === "review/candidate") {
      attempts.push("write");
      throw new Error("Unexpected Candidate write");
    }
    return write(input);
  };
  store.batch = input => {
    if (input.writes.some(item => item.reference.kind === "review/candidate")) {
      attempts.push("batch write");
      throw new Error("Unexpected Candidate batch write");
    }
    return batch(input);
  };
  return () => expect(attempts).toEqual([]);
}

it.each([
  ["owned", {}],
  ["completed from a free primary", { archived: true, bound: false, freePrimary: true }],
  ["completed beside a live namesake", { archived: true, liveNamesake: true, bound: false }],
] as const)("refuses both selection families for a %s singleton before reading its retained Candidate",
  async (_label, options) => {
    const { h, cwd, git, primary, invoke, versionRequest } = await selection(options);
    if ("freePrimary" in options) {
      await removeWorktreeMarker(cwd);
      await git("switch", "main");
    }
    const store = "archived" in options && options.archived
      ? lackingEndedHistory(h.reference.store, primary.reference.owner) : h.reference.store;
    const assertNoCandidateAccess = trapCandidateAccess(store);
    for (const request of [undefined, versionRequest]) {
      expect(await invoke(store, request)).toMatchObject({ exits: [1], result: {
        state: "execution-unavailable", detail: expect.stringContaining("takes no coverage choice"),
        remedy: { argv: ["arc", "review", "pre-publication", "example"] },
      } });
    }
    assertNoCandidateAccess();
    expect(await git("diff", "--cached", "--name-only")).toBe("");
  }, timeLimit("derived43790ms"));

it("enters singleton pre-publication after the selection refusal", async () => {
  const { h, cwd, git, invocation, invoke } = await selection();
  expect(await invoke()).toMatchObject({ exits: [1], result: { remedy: { argv: ["arc", "review", "pre-publication", "example"] } } });
  const assertNoCandidateAccess = trapCandidateAccess(h.reference.store);
  let output = "";
  const exits: number[] = [];
  await handleReviewPrePublication("example", {}, {
    resolveRoot: () => cwd, write: text => { output += text; }, setExitCode: code => exits.push(code),
  }, undefined, { ...invocation, store: h.reference.store });
  expect(exits, output).toEqual([]);
  expect(JSON.parse(output)).toMatchObject({ schemaVersion: 3, locus: "review-pending", headSha: await git("rev-parse", "HEAD") });
  assertNoCandidateAccess();
}, timeLimit("derived43790ms"));

it("runs the singleton refusal's remedy for the marked generation beside its live namesake", async () => {
  const { h, cwd, git, primary, invocation, invoke } = await selection({ archived: true, liveNamesake: true, bound: false });
  const assertNoCandidateAccess = trapCandidateAccess(h.reference.store);
  expect(await invoke()).toMatchObject({ exits: [1], result: { remedy: { argv: ["arc", "review", "pre-publication", "example"] } } });
  let output = "";
  const exits: number[] = [];
  await handleReviewPrePublication("example", {}, {
    resolveRoot: () => cwd, write: text => { output += text; }, setExitCode: code => exits.push(code),
  }, undefined, { ...invocation, store: h.reference.store });
  expect(exits, output).toEqual([]);
  expect(JSON.parse(output)).toMatchObject({ schemaVersion: 3, ownerUid: boundWorkUnitSubject(primary).uid,
    headSha: await git("rev-parse", "HEAD") });
  assertNoCandidateAccess();
}, timeLimit("derived43790ms"));

it("refuses both selection families for an Errand before reading a Candidate", async () => {
  const { h, cwd, git, invocation, invoke, versionRequest } = await selection({ errand: true });
  const assertNoCandidateAccess = trapCandidateAccess(h.reference.store);
  for (const request of [undefined, versionRequest]) {
    expect(await invoke(h.reference.store, request)).toMatchObject({ exits: [1], result: {
      state: "execution-unavailable", detail: expect.stringContaining("Errand"),
      remedy: { argv: ["arc", "review", "resolve", "-"] },
    } });
  }
  const request = { schemaVersion: 1, lane: "standard", target: { repository: "owner/repository", pullRequest: null,
    headSha: await git("rev-parse", "HEAD") }, completedPasses: 0, attempts: [],
    standardReview: { obligation: "required", reasons: ["sensitive-change-set"], retrigger: "full-final", count: 1,
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest } };
  let output = "";
  const exits: number[] = [];
  await handleReviewResolve("-", {
    resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
    write: text => { output += text; }, setExitCode: code => exits.push(code),
  }, undefined, { ...invocation, store: h.reference.store });
  expect(exits, output).toEqual([]);
  expect(JSON.parse(output)).toMatchObject({ mode: "review-resolve", closure: { blockers: [] } });
  assertNoCandidateAccess();
}, timeLimit("derived43790ms"));

it("replays a private plan selection until its plan is removed, then refuses before Candidate access", async () => {
  const { h, cwd, git, primary, invoke, invocation } = await selection();
  const plan = deliveryStackPlanForWorkUnitFixture("example");
  const plans = new RepositoryDeliveryPlanStore(new RepositoryGitCommonStatePublisher(invocation.exec, cwd), DeliveryPlanV1Codec);
  expect(await plans.publishCurrent(plan.planId, plan, null)).toMatchObject({ status: "ok" });

  expect(await invoke()).toMatchObject({ exits: [], result: { state: "resolved", nextAction: "continue" } });
  const selected = await readCandidateRecordVersioned(cwd, "example", { store: h.reference.store, owner: primary.reference.owner });
  if (selected.record === null) throw new Error("Expected the stored selection");
  expect(candidateReviewApplicabilitySelections(selected.record)).toMatchObject([{ choice: "covered", selectedBy: "test-user" }]);
  expect(await invoke()).toMatchObject({ exits: [], result: { state: "exact-replay", nextAction: "continue" } });
  expect(await readCandidateRecordVersioned(cwd, "example", { store: h.reference.store, owner: primary.reference.owner })).toEqual(selected);
  expect(await plans.removeCurrent(plan.planId, plan.planDigest)).toMatchObject({ status: "ok", value: { removed: true } });
  const assertNoCandidateAccess = trapCandidateAccess(h.reference.store);
  expect(await invoke()).toMatchObject({ exits: [1], result: { detail: expect.stringContaining("takes no coverage choice") } });
  assertNoCandidateAccess();
  expect(await git("diff", "--cached", "--name-only")).toBe("");
}, timeLimit("derived43790ms"));

type SelectionFixture = Awaited<ReturnType<typeof selection>>;

async function seedMemberSelection(fixture: SelectionFixture) {
  const { invocation, cwd, git, request } = fixture;
  const selector = request.offer.projection.selector;
  const plan = deliveryStackPlanForWorkUnitFixture("example");
  const publisher = new RepositoryGitCommonStatePublisher(invocation.exec, cwd);
  const plans = new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec);
  expect(await plans.publishCurrent(plan.planId, plan, null)).toMatchObject({ status: "ok" });
  const initial = deliveryStateFixture(plan);
  await git("switch", "-c", "member-two");
  await writeFile(join(cwd, "second.txt"), "second member\n");
  await git("add", "second.txt");
  await git("commit", "-m", "Implement second member");
  const secondHead = await git("rev-parse", "HEAD");
  await git("switch", "feat/example");
  const state = { ...initial, target: { ref: "refs/heads/main",
    coordinates: { head: selector.currentBase, tree: await git("rev-parse", `${selector.currentBase}^{tree}`) } },
    members: await Promise.all(initial.members.map(async (member, index) => {
      const head = index === 0 ? selector.currentHead : secondHead;
      return { ...member, ref: index === 0 ? "refs/heads/feat/example" : "refs/heads/member-two",
        changeRequest: { providerId: "github", changeRequestId: String(42 + index) },
        coordinates: { base: index === 0 ? selector.currentBase : selector.currentHead,
          head, tree: await git("rev-parse", `${head}^{tree}`) } };
    })),
  };
  expect(await new RepositoryDeliveryStateStore(publisher).publish(plan.planId, state, 0)).toMatchObject({ status: "ok" });
  const member = plan.members[0];
  if (member === undefined) throw new Error("Expected a delivery member");
  const coordinates = { planId: plan.planId, deliverableId: member.deliverableId, workUnitId: plan.workUnitId };
  return projectMemberSelection(fixture, coordinates);
}

async function projectMemberSelection({ cwd, request }: SelectionFixture,
  coordinates: { planId: string; deliverableId: string; workUnitId: string }) {
  const { selector } = request.offer.projection;
  const vehicle = (head: string) => DeliveryReviewMemberVehicleSchema.parse({ ...coordinates, head, kind: "delivery-member" });
  const projection = await projectGitReviewContributionApplicability({
    selector: { ...selector, priorVehicle: vehicle(selector.priorHead), currentVehicle: vehicle(selector.currentHead) },
    exec: createRawGitExec(cwd), observeEndpoints: async () => ({ head: selector.currentHead, base: selector.currentBase }),
  });
  if (projection.state !== "decision-required") throw new Error("Expected a bounded change to the member contribution");
  return { ...request, offer: { ...request.offer, projection } };
}

it("checks every batch member before reading the owning Candidate and keeps exact member replay", async () => {
  const fixture = await selection();
  const { h, invoke } = fixture;
  const exact = await seedMemberSelection(fixture);
  const vehicle = exact.offer.projection.selector.currentVehicle;
  if (vehicle === undefined) throw new Error("Expected a delivery member");
  const wrong = await projectMemberSelection(fixture, { ...vehicle, deliverableId: exact.offer.projection.projectionDigest });
  const kind = "review-applicability-selection-batch";
  const { projection, ...offer } = exact.offer;
  const batch = { kind, offer: { ...offer, kind, projections: [projection, wrong.offer.projection] }, selection: exact.selection };

  expect(await invoke(h.reference.store, exact)).toMatchObject({ exits: [], result: { state: "resolved", nextAction: "continue" } });
  expect(await invoke(h.reference.store, exact)).toMatchObject({ exits: [], result: { state: "exact-replay", nextAction: "continue" } });
  const assertNoCandidateAccess = trapCandidateAccess(h.reference.store);
  expect(await invoke(h.reference.store, batch)).toMatchObject({ exits: [1], result: {
    state: "execution-unavailable", detail: expect.stringContaining("different delivery member"),
  } });
  assertNoCandidateAccess();
}, timeLimit("derived43790ms"));

it("refuses a member-shaped request naming a singleton before reading a Candidate", async () => {
  const fixture = await selection();
  const plan = deliveryStackPlanForWorkUnitFixture("example");
  const first = plan.members[0];
  if (first === undefined) throw new Error("Expected a delivery member");
  const request = await projectMemberSelection(fixture, { planId: plan.planId, workUnitId: plan.workUnitId,
    deliverableId: first.deliverableId });
  const assertNoCandidateAccess = trapCandidateAccess(fixture.h.reference.store);
  expect(await fixture.invoke(fixture.h.reference.store, request)).toMatchObject({ exits: [1], result: {
    detail: expect.stringContaining("takes no coverage choice"),
  } });
  assertNoCandidateAccess();
}, timeLimit("derived43790ms"));

it.each(["active status", "checkout locus"] as const)("reports a preparing singleton in %s without Candidate authority",
  async (command) => {
  const { h, primary, invocation } = await selection();
  lifecycleSuccess(await h.reference.store.write({ ...recordPut(primary, {
    content: writeMetaCurrentWorkflow(primary.content, "prepare-work-unit"),
  }), provenance: { verb: "prepare-work-unit", lifecycleAction: "prepare" } }));
  const assertNoCandidateAccess = trapCandidateAccess(h.reference.store);
  const input = { ...invocation, store: h.reference.store };
  if (command === "active status") {
    expect(await runActiveStatus(input)).toMatchObject({ candidates: [{ candidateId: null }], warnings: [] });
  } else {
    expect(await runDerivedLocusStateProbe({ ...input, identity: "test-user", baseBranch: "main" }))
      .toMatchObject({ active: { subject: { key: "example" } } });
  }
  assertNoCandidateAccess();
}, timeLimit("derived43790ms"));

async function retireCandidateFixture() {
  const fixture = await selection();
  const { h, cwd, primary, invocation, request } = fixture;
  const { owner } = primary.reference;
  const { candidateId } = request.offer;
  const { subjectDigest } = fixture.versionRequest.priorTarget.subject;
  await h.reference.seedBoundary(owner, { schemaVersion: 2, mode: "pre-publication-review", workUnit: owner.name,
    candidateId, candidateSubjectDigest: subjectDigest, locus: "candidate-review-pending", reservation: null,
    terminus: null, deliveryReviewTermini: [],
    nextAction: { kind: "run-self-review", command: "self-review", interactionText: "Run the Candidate author check." } });
  lifecycleSuccess(await h.reference.store.write({ ...recordPut(primary, {
    content: writeMetaCurrentWorkflow(primary.content, "prepare-work-unit"),
  }), provenance: { verb: "prepare-work-unit", lifecycleAction: "prepare" } }));
  const store = h.reference.store;
  const io = createUserIOContext();
  io.exec = invocation.exec;
  return { ...fixture, cwd, owner, store, io, assertNoCandidateAccess: trapCandidateAccess(store) };
}

it.each(["publish", "active status", "checkout locus"] as const)(
  "routes %s past a retired publication boundary without reading the Candidate", async command => {
    const { cwd, invocation, owner, store, io, assertNoCandidateAccess } = await retireCandidateFixture();
    const next = "arc review pre-publication example";
    if (command === "publish") {
      const output: string[] = [];
      const write = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output.push(String(chunk)); return true; });
      const originalExit = process.exitCode;
      try {
        await publishCandidateWithReviewBoundary({ cwd, identity: "test-user", io, store, workItem: owner }, "example", { json: true });
      } finally {
        write.mockRestore();
        process.exitCode = originalExit;
      }
      expect(JSON.parse(output.join(""))).toMatchObject({ status: "rejected",
        remedy: { argv: next.split(" ") } });
    } else {
      const input = { ...invocation, store };
      const result = command === "active status" ? await runActiveStatus(input)
        : await runDerivedLocusStateProbe({ ...input, identity: "test-user", baseBranch: "main" });
      expect(JSON.stringify(result)).toContain(next);
    }
    assertNoCandidateAccess();
  }, timeLimit("derived43790ms"));

it.each([{}, { scope: "focused", verificationEvidenceRef: "test://verification" }, { newRoot: true }])(
  "directs singleton attestation to pre-publication before collecting the Git subject (%j)", async options => {
    const { cwd, invocation, owner, store, io, assertNoCandidateAccess } = await retireCandidateFixture();
    const version = await store.version();
    const exec = io.exec;
    io.exec = (command, args, context) => {
      if (command === "git" && args.includes("--cached") && args.includes("--no-renames")) {
        throw new Error("Unexpected Git Candidate subject collection");
      }
      return exec(command, args, context);
    };
    const output: string[] = [];
    const write = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output.push(String(chunk)); return true; });
    const originalExit = process.exitCode;
    try {
      await attestCandidateWithReviewBoundary({ cwd, identity: "test-user", io, store, workItem: owner },
        AttestCommandInputSchema.parse({ ...options, name: "example", json: true }));
      expect(process.exitCode).toBe(1);
    } finally {
      write.mockRestore();
      process.exitCode = originalExit;
    }
    expect(JSON.parse(output.join(""))).toMatchObject({ status: "rejected", reason: expect.stringContaining("has no private delivery plan"),
      remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
    expect(await store.version()).toEqual(version);
    let resumed = "";
    await handleReviewPrePublication("example", {}, { resolveRoot: () => cwd,
      write: text => { resumed += text; }, setExitCode: () => {} }, undefined, { ...invocation, store });
    expect(JSON.parse(resumed)).toMatchObject({ schemaVersion: 3, locus: "review-pending" });
    assertNoCandidateAccess();
  }, timeLimit("derived43790ms"));
