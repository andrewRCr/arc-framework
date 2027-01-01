/** a stacked delivery's complete GitHub conversations and results */
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { createNativeDeliveryReviewRepository } from "../helpers/store/native-delivery-repository.js";
import { seedNativeClosedDeliveryTasks } from "../helpers/store/native-delivery-refusal.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { mergeCommit, recordGitHub, repository, stackGitHub, testMerge } from "../helpers/stacked-delivery-github.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createStandardReviewReservation, projectPublicationBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { hostedGhRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { resolveReviewStatusForWorkUnit } from "../../src/scripts/review-gate/status-composition.js";
import { runIntegrationCheckpoint } from "../../src/scripts/integration/checkpoint-reconcile.js";
import { createIntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint-composition.js";
import { createIntegrationMergeDependencies } from "../../src/scripts/integration/merge-composition.js";
import { mergeIntegration } from "../../src/scripts/integration/merge.js";
import { handleDeliveryExecution } from "../../src/handlers/delivery-execution.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { writeMetaCurrentWorkflow, writeMetaState } from "../../src/lib/store/kinds/meta/writers.js";
import { integrationCheckpointLocation, persistIntegrationCheckpointComposition, readIntegrationCheckpointComposition } from "../../src/scripts/integration/checkpoint-store.js";
import { composeCanonicalSettlementPlan } from "../../src/scripts/integration/settlement-plan.js";
import { canonicalDigest, SlugSchema } from "../../src/lib/kernel/index.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { RepositoryDeliveryStateStore } from "../../src/lib/delivery/local-stores.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { createCandidateAttestation, serializeCandidateManagedRecord } from "../../src/lib/work-unit/candidate-attestation.js";

type Delivery = Awaited<ReturnType<typeof createNativeDeliveryReviewRepository>>;
const workUnit = "example";
const timeout = 60_000;

async function publishReviewBoundary(h: Delivery, settled: boolean, landedBase?: string) {
  const { candidateId, subjectDigest } = landedBase === undefined
    ? { candidateId: h.boundary.candidateId, subjectDigest: h.boundary.candidateSubjectDigest }
    : await attestTerminal(h, landedBase);
  const reservation = createStandardReviewReservation({ candidateId, sourceId: "delegated-agent",
    target: { kind: "delivery", repository, workUnitId: workUnit, planId: h.plan.planId }, obligation: h.obligation });
  const before = await readSubmissionBoundaryVersioned(h.cwd, workUnit, h.access);
  const boundary = projectPublicationBoundary({
    workUnit, branch: h.branches[1]!, candidateId, candidateSubjectDigest: subjectDigest, reservation,
    changeRequest: { repository, pullRequest: 42 }, readinessBinding: null,
  }, 2);
  if (!settled) {
    await writeSubmissionBoundary(h.cwd, boundary, before.version, h.access);
    return;
  }
  const decisions = createReviewDecisionPort(h.reference.store, h.primary.reference.owner);
  const deliveryReviewTermini = [];
  for (const member of h.state.members) {
    const lineage = { kind: "delivery-member" as const, planId: h.plan.planId, deliverableId: member.deliverableId,
      workUnitId: h.plan.workUnitId };
    const head = member.coordinates!.head;
    const decision = await decisions.create({ schemaVersion: 1, lane: "standard",
      subject: { lineage, headSha: head, subjectDigest: null }, choice: { kind: "terminus" },
      decidedBy: null, decidedAt: null, basis: { passCount: 0 } });
    deliveryReviewTermini.push({ vehicle: { ...lineage, head }, terminus: reviewDecisionKey(decision.value) });
  }
  await writeSubmissionBoundary(h.cwd, { ...boundary, deliveryReviewTermini }, before.version, h.access);
}

async function attestTerminal(h: Delivery, baseRevision: string) {
  const collected = await collectGitCandidateSubject({ cwd: h.cwd, name: workUnit, baseBranch: "main", baseRevision, exec: h.realExec });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const { revision, subject } = collected.target;
  const attestation = createCandidateAttestation({ workUnit, subject, baseRevision: revision,
    attestedBy: "andrew", attestedAt: new Date().toISOString(), verificationEvidenceRef: "test://verified" });
  const store = h.reference.store;
  const reference = recordReferences["review/candidate"](h.primary.reference.owner);
  const current = lifecycleSuccess(await store.read({ reference }));
  lifecycleSuccess(await store.write({ ...recordPut(current, { content: serializeCandidateManagedRecord({
    schemaVersion: 1, semanticsVersion: "candidate-attestation/v1", subject, attestation, transitions: [], lineageAttestations: [],
  }) }), provenance: { verb: "edit", lifecycleAction: "edit" } }));
  return { candidateId: attestation.candidateId, subjectDigest: subject.subjectDigest };
}

async function fixture({ landed = false, settled = false, integrating = false } = {}) {
  const h = await createNativeDeliveryReviewRepository("delivery/example/member-1");
  const initialBase = h.state.target?.coordinates;
  if (initialBase == null) throw new Error("Expected the delivery's protected base");
  await writeWorktreeMarker(h.cwd, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: new Date().toISOString(),
    createdFor: boundWorkUnitSubject(h.primary) });
  await appendFile(join(h.cwd, ".arc/system/arc-config.yml"), "archive.cadence: manual\nmerge.strategy: squash\n");
  await h.git("update-index", "--skip-worktree", ".arc/system/arc-config.yml");
  if (landed) await h.git("push", "origin", `${h.heads[0]}:refs/heads/main`);
  const base = landed ? h.heads[0]! : initialBase.head;
  await seedNativeClosedDeliveryTasks(h);
  await publishReviewBoundary(h, settled, landed ? base : undefined);
  const store = h.reference.store;
  const current = lifecycleSuccess(await store.read({ reference: h.primary.reference }));
  if (integrating) {
    lifecycleSuccess(await store.write({ ...recordPut(current, {
      content: writeMetaCurrentWorkflow(writeMetaState(current.content, "Integrating"), "integrate-work-unit")
        + "\n## Completion Notes\n\nDelivered the work unit.\n",
    }), provenance: { verb: "edit", lifecycleAction: "edit" } }));
  }
  const meta = integrating ? lifecycleSuccess(await store.read({ reference: h.primary.reference })) : current;
  const bypassLog = await guardGitHubRunner(h);
  return { ...h, initialBase, base, meta, bypassLog };
}

async function guardGitHubRunner(h: Delivery) {
  const bypassLog = join(h.cwd, ".git", "github-runner-bypass");
  await writeFile(bypassLog, "");
  const path = process.env.PATH ?? "";
  const bin = path.split(delimiter)[0]!;
  // the repository fixture installs a host shim, so an added path cannot silently bypass the recorder
  const body = [
    `require("node:fs").appendFileSync(${JSON.stringify(bypassLog)}, JSON.stringify(process.argv.slice(2)) + "\\n");`,
    'throw new Error("Use the recording GitHub runner");',
  ].join("\n");
  await writeFakeProgram(bin, "gh", { basePath: path, runtime: "node", body });
  return bypassLog;
}

function bind(h: StackFixture, replies: Parameters<typeof recordGitHub>[0]) {
  const recording = recordGitHub(replies);
  const spy = vi.spyOn(hostedGhRunner, "run").mockImplementation(recording.runner.run);
  onTestFinished(() => { spy.mockRestore(); });
  const exec: GitExec = (command, args, options) => command === "gh"
    ? recording.runner.run(args) : h.realExec(command, args, { ...options, cwd: options?.cwd ?? h.cwd });
  return { invocation: { ...h.native, exec, workItem: h.primary.reference.owner }, assertRequests: async () => {
    expect(recording.requests).toStrictEqual(replies.map(([args]) => args));
    await expect(readFile(h.bypassLog, "utf8")).resolves.toBe("");
  } };
}

const checkOutcomes = ["green", "pending", "failed"] as const;
type Check = typeof checkOutcomes[number];
type StackFixture = Awaited<ReturnType<typeof fixture>>;

function statusBase(h: StackFixture, index: number, requiredChecks: Check) {
  const headSha = h.heads[index]!;
  return {
    schemaVersion: 1, mode: "review-status", target: { repository, headRef: h.branches[index]!, headSha },
    requiredChecks, hostReview: { state: "clear" }, currentBaseOid: h.base, movement: "disjoint",
    baseMovement: {
      coordinates: { repository, changeRequest: 41 + index, base: h.base, head: headSha },
      overlap: { status: "available", substantivePaths: [], regenerablePaths: [] },
    },
  };
}

function reviewMembers(h: StackFixture, state: "discharged" | "outstanding", detail: string) {
  return h.plan.members.map(({ deliverableId, chunkKey, title }, index) => ({
    position: index + 1, memberCount: 2, chunkKey, title,
    target: { repository, pullRequest: 41 + index, headSha: h.heads[index]! },
    vehicle: { kind: "delivery-member", planId: h.plan.planId, deliverableId, workUnitId: workUnit, head: h.heads[index]! },
    state, detail, progress: { completedPasses: 0, completePasses: 0, passCeiling: 2, attempts: [] },
  }));
}

function deliveryStatusRequests(g: ReturnType<typeof stackGitHub>, index: number, check: Check, baseRef: string) {
  const pull = g.pull(index);
  return [g.pull(0), g.pull(1), g.list(index), pull, g.required(index),
    ...(check === "green" ? [pull, ...g.branchPolicy(baseRef), pull] : []), g.review(index)];
}

it.each(checkOutcomes)("reads the selected delivery member with %s required checks", async check => {
  const h = await fixture();
  const g = stackGitHub({ ...h, check });
  const expected = deliveryStatusRequests(g, 0, check, "main");
  const { invocation, assertRequests } = bind(h, expected);
  const result = await resolveReviewStatusForWorkUnit({ ...invocation, workUnitId: workUnit });
  const base = statusBase(h, 0, check);
  const detail = "The reserved standard-review source order beginning at `delegated-agent` has not produced a settled review across the Candidate span.";
  const members = reviewMembers(h, "outstanding", detail);
  const { target, vehicle } = members[0]!;
  const localAction = { schemaVersion: 1, sourceId: "delegated-agent", requestedCoverage: "complete", pass: 1, target, vehicle };
  await assertRequests();
  expect(result).toStrictEqual({
    ...base, state: "review-required", nextAction: "review-local-prepare", obligationLevel: "required",
    action: { ...localAction, statusTarget: base.target },
    routedObligation: { state: "review-required", detail, localAction,
      conjunction: { kind: "delivery", status: "outstanding", members } },
    deliveryCursor: { status: "outstanding", completedMemberCount: 0, memberCount: 2, currentMember: members[0] },
  });
}, timeout);

function deliveryCheckResult(check: Check, target: ReturnType<typeof statusBase>["target"]) {
  if (check === "green") return { state: "settled", nextAction: "continue-reconcile" };
  if (check === "pending") return { state: "checks-pending", nextAction: "rerun-checkpoint" };
  const targetJson = JSON.stringify(target);
  return {
    state: "blocked", nextAction: "stop", reason: "checks-failed", detail: "One or more required checks failed.",
    remedy: {
      invariant: "Review status must be recomposed from an exact current target.",
      argv: ["arc", "review", "status", "--target", targetJson],
      text: "Review status must be recomposed from an exact current target. Resolve the reported condition, then re-run: "
        + `\`arc review status --target '${targetJson}'\`.`,
    },
  };
}

it.each(checkOutcomes)("reads the delivery's own status with %s required checks", async check => {
  const h = await fixture({ settled: true });
  const g = stackGitHub({ ...h, check });
  const expected = deliveryStatusRequests(g, 1, check, h.branches[0]!);
  const { invocation, assertRequests } = bind(h, expected);
  const result = await resolveReviewStatusForWorkUnit({ ...invocation, workUnitId: workUnit });
  const base = statusBase(h, 1, check);
  const members = reviewMembers(h, "discharged",
    "The Design Unit Owner accepted the standard-review terminus for this exact delivery-member head.");
  await assertRequests();
  expect(result).toStrictEqual({
    ...base, ...deliveryCheckResult(check, base.target),
    routedObligation: { state: "settled", detail: "Every retained delivery-member review is discharged.",
      conjunction: { kind: "delivery", status: "discharged", members } },
    deliveryCursor: { status: "discharged", completedMemberCount: 2, memberCount: 2, currentMember: null },
  });
}, timeout);

const topPolicy = {
  schemaVersion: 1, mode: "review-merge-method-resolve", repository, stackPosition: "top", state: "validated",
  nextAction: "use-method", method: "squash", allowedMethods: ["merge", "squash"],
  policyFingerprint: "sha256:dc21d3c0a21358fd235dfa2956cfe9c70a99fc9bf3e0ea247376ec979a94b88f",
} as const;

function checkpointBinding(h: StackFixture) {
  const target = { repository, pullRequest: 42, baseRef: "main", headRef: h.branches[1]!, headSha: h.heads[1]! };
  const owner = h.primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the work-item generation");
  return {
    workUnit, target, lifecycleVersion: h.meta.version, nativeOwnership: { projectId: h.projectId, workItemUid: owner.uid },
    settlementPlan: composeCanonicalSettlementPlan([]), mergeMethod: { ...topPolicy, allowedMethods: [...topPolicy.allowedMethods] },
  };
}

function checkpointLocation(h: StackFixture) {
  return integrationCheckpointLocation({ ...h.native, identity: SlugSchema.parse("andrew"), workUnit,
    store: h.reference.store });
}

function topChecks(g: ReturnType<typeof stackGitHub>, check: "green" | "failed") {
  const pull = g.pull(1);
  return [g.repoView, pull, g.required(1), ...(check === "green" ? [pull, ...g.branchPolicy("main"), pull] : []), pull];
}

function checkpointResult(h: StackFixture, checkpointHandle: string, storageVersion: string) {
  const { target, mergeMethod } = checkpointBinding(h);
  const head = target.headSha, base = h.base;
  const reference = `${head}..${head}`;
  const discharged = "Every derived delivery-member review is discharged (2 checked).";
  const closure = { state: "unevaluated", detail: "This checkpoint's path reads no review closure." };
  return {
    schemaVersion: 1, mode: "integrate-checkpoint", workUnit, state: "ready", nextAction: "request-approval",
    reviewFacts: {
      closure, comparison: closure, heldPass: closure,
      hostReview: { state: "unevaluated", detail: "This checkpoint's path reads no host review." },
      landingFixes: { state: "unevaluated", detail: "This checkpoint's path reads no fixes after publication." },
    },
    payload: {
      approvedHead: head,
      candidateTailDiff: { fromRevision: head, throughRevision: head, reference },
      checkpointHandle, mergeMethod, closure: undefined, mergeGate: undefined, verificationTask: undefined,
      requirementSummary: { conclusion: "satisfied", requirements: [
        { id: "candidate-convergence", state: "satisfied",
          detail: "The current Candidate lineage carries every required convergence attestation." },
        { id: "hosted-review-reservation", state: "satisfied", detail: discharged },
      ] },
      statusSummary: {
        lifecycle: { workUnit, archiveCadence: "manual", storageVersion, state: "integrating",
          position: { phase: "Integrating", location: "active" }, artifactFacts: [], complete: true },
        changeRequest: { ...target, state: "open" },
        requiredChecks: "green",
      },
      movementObservation: {
        movement: "disjoint", integrationEvidenceComplete: true, feasibility: { state: "clean", base, head },
        admission: { repository, changeRequest: 42, baseRef: "main", base, head, state: "mergeable",
          evidenceRef: `github:test-merge:${testMerge}` },
      },
      interlockSurface: { machineEvidence: { state: "clean", text: [
        `Approve merge of ${head} via squash for ${repository}#42.`,
        `Candidate tail: ${reference}`,
        `Named target: main at last observed base ${base}.`,
        "Host policy controls base currency; ARC pins only the approved head.",
        "Required checks are head-bound, not exact base/head-pair evidence.",
        "Base movement during the host's in-call merge window remains a residual race.",
        `Review landed: ${discharged}`,
        "Machine evidence: 9 checks clean.",
      ].join("\n") } },
    },
  };
}

it("composes the delivery checkpoint", async () => {
  const h = await fixture({ landed: true, settled: true, integrating: true });
  const g = stackGitHub({ ...h, landed: true });
  const list = g.list(1), pull = g.pull(1);
  const expected = [list, list, pull, g.testCommit, g.list(0), list, g.pull(0), pull, list, ...topChecks(g, "green"), g.policy];
  const { invocation, assertRequests } = bind(h, expected);
  const storageVersion = lifecycleSuccess(await h.reference.store.version());
  const result = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit }, createIntegrationCheckpointDependencies(invocation));
  await assertRequests();
  if (result.state !== "ready") throw new Error(JSON.stringify(result));
  const { checkpointHandle } = result.payload;
  const checkpoint = await readIntegrationCheckpointComposition(await checkpointLocation(h), checkpointHandle);
  if (checkpoint === null) throw new Error("Expected the persisted checkpoint");
  const { checkpointId } = checkpoint;
  const binding = checkpointBinding(h);
  const digest = canonicalDigest({ domain: "arc.integration-checkpoint-composition/v1", checkpointId, ...binding });
  expect(result).toStrictEqual(checkpointResult(h, `checkpoint-v1:${binding.target.headSha}:${digest}`, storageVersion));
  expect(checkpoint).toStrictEqual({
    schemaVersion: 1, semanticsVersion: "integration-checkpoint-composition/v1", checkpointId, ...binding,
    approvedHead: binding.target.headSha, compositionDigest: digest,
  });
}, timeout);

function mergeResult(h: StackFixture, checkpointHandle: string, check: "green" | "failed") {
  const { target } = checkpointBinding(h);
  const askedAgain = check === "failed";
  const base = { schemaVersion: 1, mode: "integrate-merge", workUnit, approvalAskedAgain: {
    measure: "merge-approval-asked-again", producer: "arc integrate merge", event: "approved binding compared at the merge",
    units: "asks", identity: canonicalDigest({ domain: "arc.landing-measure/merge-approval-asked-again/v1",
      binding: { checkpointHandle }, askedAgain }),
    status: "observed", value: askedAgain ? 1 : 0, changed: askedAgain ? ["head"] : [],
  } };
  if (askedAgain) return {
    ...base, state: "invalidated", nextAction: "checkpoint", reason: "checks-failed",
    detail: "Required checks failed on the exact approved target.",
    coordinates: { approvedTarget: target, observedTarget: target, observedBaseOid: null },
    payload: { checks: [{ name: "build", state: "failed" }] },
    remedy: {
      argv: ["arc", "integrate", "checkpoint", workUnit],
      invariant: "Required checks are green on the exact approved head.",
      text: "Required checks are green on the exact approved head. Land a fix for the failing checks, then re-checkpoint: "
        + "`arc integrate checkpoint example`.",
    },
  };
  return {
    ...base, state: "merged", nextAction: "complete",
    payload: { approvedHead: target.headSha, pullRequest: 42, target, providerMergeId: mergeCommit,
      landingLink: { state: "written" }, closeout: { state: "closed-out", planIds: [h.plan.planId] } },
  };
}

it.each(["green", "failed"] as const)("merges the delivery top with %s required checks", async check => {
  const h = await fixture({ landed: true, settled: true, integrating: true });
  const g = stackGitHub({ ...h, landed: true, check });
  const list = g.list(1), pull = g.pull(1);
  const expected = [list, list, ...topChecks(g, check), list, ...(check === "green"
    ? [g.policy, list, pull, g.testCommit, g.lockRepo, pull, g.merge, g.confirmed, g.confirmed, g.confirmed] : [])];
  const { invocation, assertRequests } = bind(h, expected);
  const binding = checkpointBinding(h);
  const checkpointHandle = await persistIntegrationCheckpointComposition(await checkpointLocation(h), {
    ...binding, approvedHead: binding.target.headSha,
  });
  const result = await mergeIntegration({ schemaVersion: 1, workUnit, checkpointHandle },
    createIntegrationMergeDependencies({ ...invocation, workUnit }));
  await assertRequests();
  expect(result).toStrictEqual(mergeResult(h, checkpointHandle, check));
}, timeout);

function preparedState(h: StackFixture, operationId: string) {
  const member = h.state.members[0]!;
  const snapshot = { target: h.state.target, members: [member] };
  return {
    revision: h.stateRevision + 1,
    value: { ...h.state, activeOperation: {
      operationId, kind: "land", mode: "native", native: { arm: "linked-single", phase: "prepared" },
      effectIdentity: null, stateRevision: h.stateRevision, boundPlanDigest: h.plan.planDigest,
      affectedDeliverableIds: [member.deliverableId], before: snapshot, requested: snapshot,
      effect: { providerId: "github", repository, changeRequestId: "41", headSha: h.heads[0]!,
        baseRef: "main", targetRef: "refs/heads/main", strategy: "merge", mergePolicy: {
          repository, stackPosition: "intermediate", method: "merge", allowedMethods: ["merge", "squash"],
          policyFingerprint: "sha256:db1caedf2f4a8459338245db02b2c56b81e8bda3e0f06685b9e641c52859601d",
        } },
    } },
  };
}

it("prepares the intermediate delivery member using its merge policy", async () => {
  const h = await fixture({ settled: true });
  const g = stackGitHub(h);
  const pull = g.pull(0), list = g.list(0);
  const reads = [pull, g.required(0), pull, ...g.branchPolicy("main"), pull, g.review(0)];
  const expected = [g.policy, g.baseRef, g.baseCommit(h.initialBase.tree), pull, g.pull(1), pull,
    list, pull, g.pull(1), ...reads, list, ...reads];
  const { invocation, assertRequests } = bind(h, expected);
  const member = { deliverableId: h.plan.members[0]!.deliverableId, changeRequestId: "41", headSha: h.heads[0]! };
  const operationId = "prepare-first-member";
  const request = { planId: h.plan.planId, operationId,
    selection: { status: "selected", arm: "linked-single", members: [member], recommendedActionText: "Prepare the linked member." },
    repository, remote: "origin", baseRef: "main", targetRef: "refs/heads/main", treeRoot: h.cwd };
  let output = "";
  const exits: number[] = [];
  await handleDeliveryExecution("native-land-prepare", { input: "-" }, undefined, {
    readText: async () => JSON.stringify(request), write: text => { output += text; }, setExitCode: code => exits.push(code),
  }, invocation);
  await assertRequests();
  expect(exits).toStrictEqual([]);
  const state = preparedState(h, operationId);
  expect(JSON.parse(output)).toStrictEqual({
    schemaVersion: 1, command: "delivery native land-prepare", status: "prepared", operationId, members: [member],
    consequence: "Land only the displayed bottom member at its exact head.", state,
  });
  const store = new RepositoryDeliveryStateStore(new RepositoryGitCommonStatePublisher(h.realExec, h.cwd));
  await expect(store.read(h.plan.planId)).resolves.toStrictEqual({ status: "ok", value: state });
}, timeout);
