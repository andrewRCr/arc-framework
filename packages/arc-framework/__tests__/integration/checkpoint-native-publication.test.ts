/** Native checkpoint composition retains the publication boundary's format and decision references. */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { createNativeDeliveryReviewRepository } from "../helpers/store/native-delivery-repository.js";
import { createIntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint-composition.js";
import { createProjectIdentityReader } from "../../src/lib/store/project-identity.js";
import { deriveReviewReadinessBinding } from "../../src/lib/store/kinds/review/integration-boundary/readiness.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { projectPublicationBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { runIntegrationCheckpoint } from "../../src/scripts/integration/checkpoint-reconcile.js";
import { checkpointDependencies } from "../helpers/integration-checkpoint.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { randomUUID } from "node:crypto";
import { createReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { timeLimit } from "../helpers/time-limit.js";

it.each([false, true])("only merges in the named unit's linked checkout (branch switches after planning: %s)", async switched => {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const project = "123e4567-e89b-42d3-a456-426614174099";
  await h.reference.seedProject(project);
  await git("switch", "-c", "first-topic");
  await writeFile(join(cwd, "feature.ts"), "export const feature = true;\n");
  await git("add", "feature.ts");
  await git("commit", "-m", "Set the feature head");
  const head = await git("rev-parse", "HEAD");
  await git("branch", "second-topic");
  await git("switch", "main");
  await writeFile(join(cwd, "base.ts"), "export const base = true;\n");
  await git("add", "base.ts");
  await git("commit", "-m", "Advance the base");
  await git("push", "origin", "main");
  const base = await git("rev-parse", "HEAD");
  const subject = await h.reference.seedMeta("first", { branch: null, taskList: "tasks-first.md", design: ["spec-first.md"] },
    { kind: "active" }, { branches: [{ repository: project, ref: "first-topic", linkedAs: "adopted", excluded: [] }] });
  const { owner } = subject.reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the design unit's generation");
  const spec = await h.reference.seed(recordReferences["work-item/spec"](owner), "# First specification\n");
  const tasks = await h.reference.seed(recordReferences["work-item/task-list"](owner),
    verificationTaskList(" ").replace("## **Phase", "## Success Criteria\n\n## **Phase"));
  const second = await h.reference.seedMeta("second", { branch: null, taskList: "tasks-second.md", design: ["spec-second.md"] }, { kind: "active" }, {
    branches: [{ repository: project, ref: "second-topic", linkedAs: "adopted", excluded: [] }],
  });
  await h.reference.seed(recordReferences["work-item/spec"](second.reference.owner), "# Second specification\n");
  await h.reference.seed(recordReferences["work-item/task-list"](second.reference.owner),
    verificationTaskList(" ").replace("## **Phase", "## Success Criteria\n\n## **Phase"));
  const walk = await createReviewLaunch(h.reference.store, owner, { schemaVersion: 1, id: randomUUID(), repositoryId: project,
    recordedAt: new Date().toISOString(), artifacts: { design: [{ part: "spec", version: spec.version }], taskList: tasks.version },
    binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha: head } },
    criteria: [], skippedReads: [{ read: "criteria", reason: "no-reader" }] }, []);
  await git("switch", switched ? "first-topic" : "second-topic");
  const observedExec = vi.fn(exec);
  const deps = createIntegrationCheckpointDependencies({ cwd, exec: observedExec, store: h.reference.store,
    workItem: subject.reference.owner, projectId: h.reference.projectId });
  const planned = checkpointDependencies();
  const request = { schemaVersion: 1, workUnit: "first" } as const;
  const run = (switchBeforeMerge: boolean) => runIntegrationCheckpoint(request, { ...deps,
    readDrift: async workUnit => ({ ...await planned.readDrift(workUnit), baseOid: base, headOid: head }),
    readMovementObservation: async () => {
      if (switchBeforeMerge) await git("switch", "second-topic");
      return { feasibility: { state: "clean", base, head }, admission: { state: "mergeable",
        repository: "owner/repo", changeRequest: 42, baseRef: "main", base, head } };
    },
  });
  const result = await run(switched);
  expect(result).toMatchObject({ state: "blocked", reason: "composition-unavailable",
    remedy: { argv: ["arc", "integrate", "checkpoint", "first"], text: expect.stringContaining("checkout") } });
  expect(observedExec.mock.calls.some(([, args]) => args.includes("merge"))).toBe(false);
  expect(await git("rev-parse", "second-topic")).toBe(head);
  await git("switch", "first-topic");

  await expect(run(false)).resolves.toMatchObject({ state: "blocked",
    remedy: { argv: ["arc", "review", "pre-publication", "first"] } });
  expect(await git("rev-parse", "HEAD")).toBe(head);

  const readinessBinding = deriveReviewReadinessBinding({ inFlight: [],
    singletonFacts: [{ reference: walk.reference, content: JSON.stringify(walk.value) }],
    subjectOwner: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid } });
  if (readinessBinding.status !== "complete") throw new Error(readinessBinding.condition);
  await writeSubmissionBoundary(cwd, { schemaVersion: 3, mode: "integration-boundary", workUnit: owner.name, ownerUid: owner.uid,
    headSha: head, locus: "publication-claimed", readinessBinding: readinessBinding.digest, reservation: null,
    nextAction: { kind: "continue-publication", command: "arc review pre-publication first",
      interactionText: "Continue integration on the approved head." } }, null, { store: h.reference.store, owner });
  await expect(run(false)).resolves.toMatchObject({ state: "reconciled", payload: { expectedHead: head, expectedBase: base } });
  expect(await git("rev-parse", "HEAD")).not.toBe(head);
}, timeLimit("derived43790ms"));

it("composes checkpoint readiness with a stored native terminus decision key", async () => {
  const h = await createNativeDeliveryReviewRepository();
  const decisions = createReviewDecisionPort(h.reference.store, h.primary.reference.owner);
  const decision = await decisions.create({ schemaVersion: 1, subject: { lineage: { kind: "candidate",
    candidateId: h.boundary.candidateId }, headSha: null, subjectDigest: h.boundary.candidateSubjectDigest },
    lane: "standard", choice: { kind: "terminus" }, decidedBy: "andrew", decidedAt: "2026-11-01T12:00:00Z",
    basis: { passCount: 1 } });
  const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", h.access);
  await writeSubmissionBoundary(h.cwd, projectPublicationBoundary({ workUnit: "example", branch: "member-2",
    candidateId: h.boundary.candidateId, candidateSubjectDigest: h.boundary.candidateSubjectDigest,
    reservation: null, terminus: reviewDecisionKey(decision.value), readinessBinding: canonicalDigest({ ready: true }),
    changeRequest: { repository: "owner/repo", pullRequest: 42 } }, 2), snapshot.version, h.access);
  const dependencies = createIntegrationCheckpointDependencies({ cwd: h.cwd, exec: h.realExec,
    store: h.reference.store, workItem: h.primary.reference.owner, projectId: createProjectIdentityReader(h.reference.store) });
  const baseRevision = await h.git("rev-parse", "main");
  const candidate = await dependencies.readCandidate("example", baseRevision);
  if (candidate === null || !("status" in candidate) || candidate.status !== "current") throw new Error(JSON.stringify(candidate));
  const composed = await dependencies.composeReady({ workUnit: "example", baseRevision, candidate,
    lifecycle: await dependencies.readLifecycle("example"), delivery: { status: "not-applicable" } });
  expect(composed).toMatchObject({ approvedHead: h.heads[1], requirementSummary: { conclusion: "satisfied" },
    statusSummary: { changeRequest: { pullRequest: 42, headSha: h.heads[1] }, requiredChecks: "green",
      checkEvidence: [{ name: "CI", witness: { repository: "owner/repo", pullRequest: 42, headSha: h.heads[1], event: "pull_request" } }] } });
}, timeLimit("derived65685ms"));
