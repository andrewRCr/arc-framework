/** Publication handlers keep the selected record through Candidate evidence and a concurrent name clash. */
import { randomUUID } from "node:crypto";
import { createReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { deliverySingleMemberStackPlanFixture } from "../fixtures/delivery-plan.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { RepositoryDeliveryPlanStore } from "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import { deriveDeliveryResidueLocators } from "../../src/lib/delivery/residue-reaping.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { runTaskClose } from "../../src/lib/work-unit/verbs/task-close.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { acceptReviewStop } from "../helpers/accept-review-stop.js";
import { runHandlerAt } from "../helpers/handler.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { createClashDouble } from "../helpers/store/clash-double.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { readStoredSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { encodePrePublicationReplayV2 } from "../../src/scripts/review-gate/policy/pre-publication-replay.js";
import { handleReviewPrePublication } from "../../src/handlers/review.js";
import { buildExecutorContext } from "../../src/lib/work-unit/executor-context.js";
import { createUserIOContext } from "../../src/lib/io-context.js";
import type { VerbBase } from "../../src/handlers/lifecycle-shared.js";
import type { ExecuteTransitionContext } from "../../src/lib/work-unit/lifecycle-executor.js";
const state = vi.hoisted(() => ({ base: undefined as VerbBase | undefined, executor: undefined as ExecuteTransitionContext | undefined }));
vi.mock("../../src/handlers/lifecycle-shared.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/handlers/lifecycle-shared.js")>(),
  resolveVerbBase: () => Promise.resolve(state.base),
  buildExecutor: () => Promise.resolve({ executor: state.executor, settings: { "branch.base": "main" } }),
}));
import { handlePublish } from "../../src/handlers/lifecycle.js";
import { timeLimit } from "../helpers/time-limit.js";
beforeEach(() => { vi.resetAllMocks(); state.base = undefined; state.executor = undefined; });
afterEach(() => { vi.restoreAllMocks(); });

async function seedPrivateMember(cwd: string, exec: GitExec, git: (...args: string[]) => Promise<string>) {
  const plan = deliverySingleMemberStackPlanFixture(undefined, "example");
  const plans = new RepositoryDeliveryPlanStore(new RepositoryGitCommonStatePublisher(exec, cwd), DeliveryPlanV1Codec);
  expect(await plans.publishCurrent(plan.planId, plan, null)).toMatchObject({ status: "ok" });
  const derived = deriveDeliveryResidueLocators(plan, resolve(cwd, await git("rev-parse", "--git-common-dir")));
  if (derived.status !== "derived" || derived.locators[0] === undefined) throw new Error("Expected a private delivery member");
  const { candidateRef, gatePath } = derived.locators[0];
  await git("update-ref", candidateRef, "HEAD");
  await mkdir(dirname(gatePath), { recursive: true });
  await git("worktree", "add", "--detach", gatePath, "HEAD");
}

it.each([[true, false], [false, false], [true, true]] as const)(
  "publication retains exact Candidate and unit selection, explicit=%s, delivery=%s", async (explicit, delivery) => {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd } = h.native;
  const exec: typeof h.native.exec = async (command, args, options) => {
    if (command === "gh") return { stdout: args[1] === "list" ? "[]" : "{}", stderr: "" };
    if (args.join(" ") === "config --get remote.origin.url") return { stdout: "https://github.com/owner/repository.git", stderr: "" };
    return h.native.exec(command, args, options);
  };
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const projectId = "123e4567-e89b-42d3-a456-426614174099", branch = "feat/example";
  await h.reference.seedProject(projectId);
  await git("config", "arc.identity", "test-user");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    `branch.base: main\nreview.standard_sources: ${delivery ? "[]" : "[codex-pr]"}\n`);
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  await git("push", "origin", "HEAD:refs/heads/main");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "implementation.ts"), "export const value = true;\n");
  await git("add", "implementation.ts");
  await git("commit", "-m", "Implement example");
  const primary = await h.reference.seedMeta("example", { taskList: "tasks-example.md", branch: null, design: ["spec-example.md"] }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  if (!explicit) await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "test-user",
    createdAt: "2026-10-14T00:00:00Z", createdFor: boundWorkUnitSubject(primary) });
  const { owner } = primary.reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the unit generation");
  const tasks = await h.reference.seed(recordReferences["work-item/task-list"](owner),
    verificationTaskList(" ").replace("## **Phase", "## Success Criteria\n\n## **Phase"));
  if (!delivery) {
    const spec = await h.reference.seed(recordReferences["work-item/spec"](owner), "# Example specification\n");
    await createReviewLaunch(h.reference.store, owner, { schemaVersion: 1, id: randomUUID(), repositoryId: projectId,
      recordedAt: new Date().toISOString(), artifacts: { design: [{ part: "spec", version: spec.version }], taskList: tasks.version },
      binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha: await git("rev-parse", "HEAD") } },
      criteria: [], skippedReads: [{ read: "criteria", reason: "no-reader" }] }, []);
  }
  const collected = await collectGitCandidateSubject({ cwd, name: "example", baseBranch: "main", exec });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const attestation = createCandidateAttestation({ workUnit: "example", subject: collected.target.subject,
    baseRevision: collected.target.revision, attestedBy: "test-user", attestedAt: "2026-10-14T00:00:00Z",
    verificationEvidenceRef: "test://publication-selection" });
  if (delivery) {
    await seedPrivateMember(cwd, exec, git);
    await h.reference.seedCandidate(primary.reference.owner, { schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
      subject: collected.target.subject, attestation, transitions: [], lineageAttestations: [] });
  }
  if (!delivery) await acceptReviewStop(cwd, { ...h.native, exec, workItem: primary.reference.owner });
  let reviewOutput = "";
  const review = delivery ? { resume: encodePrePublicationReplayV2({ selfReview: "settled",
    candidateId: attestation.candidateId, candidateSubjectDigest: collected.target.subject.subjectDigest }) }
    : { selfReview: "settled" as const, lanes: "lanes.json" };
  await handleReviewPrePublication("example", review, {
    resolveRoot: () => cwd, write: text => { reviewOutput += text; }, setExitCode: () => undefined,
    readText: async () => "{}",
  }, undefined, { ...h.native, exec, workItem: primary.reference.owner });
  expect(JSON.parse(reviewOutput), reviewOutput).toMatchObject({
    ...(delivery ? { schemaVersion: 2, locus: "candidate-publish-ready", target: { kind: "delivery-member" } }
      : { schemaVersion: 3, locus: "publication-ready",
        verificationTask: { id: "1.1", state: "open", projectedState: "closed",
          closeArgv: ["arc", "task", "close", "1.1", "--state-only"] } }),
  });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: tasks.reference })).content).toBe(tasks.content);
  if (!delivery) {
    await expect(runTaskClose({ cwd, slug: "example", exec, baseBranch: "main", store: h.reference.store,
      projectId: async () => projectId }, { ids: ["1.1"], stateOnly: true })).resolves.toMatchObject({ status: "closed", changed: true });
  }
  const readBoundary = () => readStoredSubmissionBoundaryVersioned(cwd, "example", { store: h.reference.store, owner: primary.reference.owner });
  const ready = await readBoundary();
  const closedPrimary = lifecycleSuccess(await h.reference.store.read({ reference: primary.reference }));
  const other = await h.reference.seedMeta("other");
  const store = createClashDouble(h.reference.store, { slug: "example", holders: [primary.reference, other.reference],
    mode: explicit ? "mid-verb" : "clash" });
  const io = { ...createUserIOContext(), exec };
  state.base = { cwd, identity: "test-user", io, store };
  state.executor = buildExecutorContext({ cwd, io, store, projectId: async () => projectId, identity: "test-user", teamMode: false, internalTemplateDir: "/templates" });
  const result = await runHandlerAt(cwd, () => handlePublish(explicit ? "example" : undefined, { json: true }));
  expect(result.exitCode, result.stdout + result.stderr).toBe(explicit ? 0 : 1);
  if (delivery) {
    const publication = JSON.parse(result.stdout) as unknown;
    expect(publication).not.toHaveProperty("verificationTask");
    expect(publication).toMatchObject({ mergeGate: { state: "none-declared", tree: await git("rev-parse", "HEAD^{tree}") } });
  }
  expect(JSON.parse(result.stdout)).toMatchObject(explicit ? { status: "published",
    ...(delivery ? {} : { verificationTask: { id: "1.1", state: "closed" } }) }
    : { status: "rejected", refusal: { code: "ambiguous-match", candidates: expect.arrayContaining([
      { ...primary.reference, owner: { ...primary.reference.owner, name: "example" } },
      { ...other.reference, owner: { ...other.reference.owner, name: "example" } },
    ]) } });
  const after = lifecycleSuccess(await h.reference.store.read({ reference: primary.reference }));
  expect(after.fields).toMatchObject({ state: explicit ? "Integrating" : "Active" });
  if (!explicit) {
    expect(after).toEqual(closedPrimary);
    expect(await readBoundary()).toEqual(ready);
  }
  expect(lifecycleSuccess(await h.reference.store.read({ reference: other.reference }))).toEqual(other);
}, timeLimit("derived43790ms"));
