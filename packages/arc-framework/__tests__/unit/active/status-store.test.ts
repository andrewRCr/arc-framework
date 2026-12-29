/** Active status projects native review authority without materialized metadata fields, in any checkout layout. */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { runActiveStatus, runActiveSessionInitStatus } from "../../../src/commands/active/status.js";
import { createReviewHarness } from "../../helpers/store/review-harness.js";
import { candidateFixture } from "../../helpers/store/tracked-write-fixture.js";
import { projectDurableCandidateTarget } from "../../helpers/candidate.js";
import { writeWorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { boundWorkUnitSubject } from "../../helpers/store/bound-checkout.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";
import { singletonPendingBoundary } from "../../fixtures/review-boundary.js";
import { recordReferences, type Store, type StoreRecord } from "../../../src/lib/store/index.js";
import { lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { writeMetaCurrentWorkflow } from "../../../src/lib/store/kinds/meta/writers.js";
import { beginProjectionCommand, projectionProcessState, recordEngineStoreCapability }
  from "../../../src/lib/store/projection/process-state.js";
import { SlugSchema } from "../../../src/lib/kernel/schema/slug.js";


it.each([
  ["full", "unprojected"], ["session-init", "unprojected"], ["full", "nested"], ["session-init", "nested"],
] as const)("projects the stored Integrating boundary and linked branch in %s status (%s layout)", async (mode, layout) => {
  const h = createReviewHarness(), cwd = await mkdtemp(join(tmpdir(), "arc-active-review-store-"));
  onTestFinished(async () => rm(cwd, { recursive: true, force: true }));
  const path = layout === "nested" ? ".arc/active/current/meta-example.md" : ".arc/active/meta-example.md";
  if (layout === "nested") {
    onTestFinished(() => { beginProjectionCommand(); });
    recordEngineStoreCapability(cwd, true);
    projectionProcessState().layoutContexts.set(cwd, Promise.resolve({ layout: { claim: SlugSchema.parse("example"),
      layoutActive: "nested" } }));
  }
  const primary = await h.seedMeta("example", { state: "Integrating", currentWorkflow: "integrate-work-unit" }, { kind: "active" },
    { branches: [{ repository: "project", ref: "refs/heads/feat/example", linkedAs: "created", excluded: [] },
      { repository: "other-project", ref: "feat/foreign", linkedAs: "created", excluded: [] }] });
  const boundary = await seedSingletonBoundary(h, primary);
  await writeWorktreeMarker(cwd, { spawnedByArc: false, createdFor: boundWorkUnitSubject(primary),
    spawningIdentity: "andrew", createdAt: "2026-10-19T00:00:00.000Z" });
  const git = scriptGitExec([{ match: ["rev-parse", "--abbrev-ref", "HEAD"], responses: [{ stdout: "feat/example" }] }]);
  const options = { cwd, store: h.store, projectId: async () => "project", exec: git.exec,
    projectCandidateTarget: projectDurableCandidateTarget };
  if (mode === "full") {
    expect(await runActiveStatus(options)).toMatchObject({ candidates: [{ path,
      candidateId: null, branch: "feat/example", integrationBoundary: boundary }], warnings: [] });
  } else {
    expect(await runActiveSessionInitStatus(options)).toMatchObject({ resolution: "single", path,
      sessionType: "integration", integrationBoundary: boundary, warnings: [] });
  }
});

it.each(["full", "session-init"] as const)("resumes execution with a retained Candidate in %s status", async mode => {
  const h = createReviewHarness(), cwd = await mkdtemp(join(tmpdir(), "arc-active-reopened-store-"));
  onTestFinished(async () => rm(cwd, { recursive: true, force: true }));
  const primary = await h.seedMeta("example", { state: "Active", currentWorkflow: "process-task-loop", taskList: "tasks-example.md" });
  await h.seedCandidate(primary.reference.owner, candidateFixture());
  await writeWorktreeMarker(cwd, { spawnedByArc: false, createdFor: boundWorkUnitSubject(primary),
    spawningIdentity: "andrew", createdAt: "2026-10-19T00:00:00.000Z" });
  const git = scriptGitExec([{ match: ["rev-parse", "--abbrev-ref", "HEAD"], responses: [{ stdout: "feat/example" }] }]);
  const options = { cwd, store: h.store, projectId: async () => "project", exec: git.exec,
    projectCandidateTarget: async () => { throw new Error("Execution must not project historical Candidate authority"); },
    readPendingCandidateReviewFixAuthority: async () => { throw new Error("Execution must not read Candidate fix authority"); } };
  if (mode === "full") expect(await runActiveStatus(options)).toMatchObject({ candidates: [{ candidateId: null }], warnings: [] });
  else expect(await runActiveSessionInitStatus(options)).toMatchObject({ resolution: "single", sessionType: "execution",
    integrationBoundary: null, warnings: [] });
});

async function seedSingletonBoundary(h: ReturnType<typeof createReviewHarness>, primary: StoreRecord) {
  const owner = primary.reference.owner;
  const boundary = singletonPendingBoundary(owner);
  await h.seed(recordReferences["review/integration-boundary"](owner), JSON.stringify(boundary));
  return boundary;
}

/** Bind a scratch checkout's marker to the held work unit and read its status through the given store. */
async function boundStatus(primary: StoreRecord, store: Store, projectCandidateTarget = projectDurableCandidateTarget) {
  const cwd = await mkdtemp(join(tmpdir(), "arc-active-candidate-store-"));
  onTestFinished(async () => rm(cwd, { recursive: true, force: true }));
  await writeWorktreeMarker(cwd, { spawnedByArc: false, createdFor: boundWorkUnitSubject(primary),
    spawningIdentity: "andrew", createdAt: "2026-10-19T00:00:00.000Z" });
  const git = scriptGitExec([{ match: ["rev-parse", "--abbrev-ref", "HEAD"], responses: [{ stdout: "feat/example" }] }]);
  const options = { cwd, store, projectId: async () => "project", exec: git.exec, projectCandidateTarget };
  return { cwd, full: () => runActiveStatus(options), session: () => runActiveSessionInitStatus(options) };
}

it("resolves a stored repository-relative Task List and its notes in the bound checkout's nested layout", async () => {
  const h = createReviewHarness();
  const meta = await h.seedMeta("example", { taskList: ".arc/active/tasks-example.md" });
  const owner = meta.reference.owner;
  const tasks = await h.seed(recordReferences["work-item/task-list"](owner), "# Task List\n");
  const notes = await h.seed(recordReferences["work-item/notes"](owner), "# Notes\n");
  const status = await boundStatus(meta, h.store);
  recordEngineStoreCapability(status.cwd, h.store.capabilities.stateOffBranch);
  onTestFinished(() => { beginProjectionCommand(); });

  const current = ".arc/active/current";
  await mkdir(join(status.cwd, current), { recursive: true });
  await writeFile(join(status.cwd, current, "tasks-example.md"), tasks.content);
  await writeFile(join(status.cwd, current, "notes-example.md"), notes.content);

  const result = await status.session();
  expect(result).toMatchObject({ resolution: "single", path: `${current}/meta-example.md`, warnings: [] });
  expect(result).toMatchObject({
    taskListPath: `${current}/tasks-example.md`,
    companions: { notes: `${current}/notes-example.md` },
  });
});

/** hold an active work unit in preparation with its task list complete */
async function preparingWorkUnit(h: ReturnType<typeof createReviewHarness>): Promise<StoreRecord> {
  const seeded = await h.seedMeta("example", { state: "Active", taskList: "tasks-example.md" });
  await h.seed(recordReferences["work-item/task-list"](seeded.reference.owner),
    "# Task List\n\n## **Phase 1:** Build\n\n### `[x]` **1.1 Complete**\n");
  const meta = lifecycleSuccess(await h.store.read({ reference: seeded.reference }));
  lifecycleSuccess(await h.store.write({ action: "put", reference: meta.reference, expected: meta.version,
    placement: { kind: "active" }, content: writeMetaCurrentWorkflow(meta.content, "prepare-work-unit"),
    provenance: { verb: "prepare-work-unit", lifecycleAction: "prepare" } }));
  return lifecycleSuccess(await h.store.read({ reference: seeded.reference }));
}

/** hold an integrating work unit linked to its branch */
async function integratingWorkUnit(h: ReturnType<typeof createReviewHarness>): Promise<StoreRecord> {
  return h.seedMeta("example", { state: "Integrating", currentWorkflow: "integrate-work-unit", branch: "feat/previous" },
    { kind: "active" }, { branches: [{ repository: "project", ref: "refs/heads/feat/example", linkedAs: "created", excluded: [] }] });
}

it("preserves the exact stored Active prepublication boundary in full and session-init status", async () => {
  const h = createReviewHarness();
  const primary = await preparingWorkUnit(h);
  const boundary = await seedSingletonBoundary(h, primary);
  const status = await boundStatus(primary, h.store);
  expect(await status.full()).toMatchObject({ candidates: [{ integrationBoundary: boundary }], warnings: [] });
  expect(await status.session()).toMatchObject({ sessionType: "prepublication", currentWorkflow: "prepare-work-unit",
    integrationBoundary: boundary, warnings: [] });
});

it.each([
  [" ", "x", "execution"],
  ["x", " ", "prepublication"],
] as const)("projects the reopened singleton with implementation [%s] and verification [%s] as %s",
  async (implementation, verification, sessionType) => {
    const h = createReviewHarness();
    const currentWorkflow = implementation === " " ? "process-task-loop" : "verify-work-unit";
    const primary = await h.seedMeta("example", { state: "Active", currentWorkflow, taskList: "tasks-example.md" });
    await h.seed(recordReferences["work-item/task-list"](primary.reference.owner),
      `# Task List\n\n## **Phase 1:** Build\n\n### \`[${implementation}]\` **1.1 Build the example**\n\n`
      + `## **Phase 2:** Verification\n\n### \`[${verification}]\` **2.1 Verify the result**\n`);
    const boundary = await seedSingletonBoundary(h, primary);
    const status = await boundStatus(primary, h.store);
    const integrationBoundary = sessionType === "execution" ? null : boundary;
    expect.soft(await status.full()).toMatchObject({ candidates: [{ integrationBoundary }], warnings: [] });
    expect(await status.session()).toMatchObject({ currentWorkflow, sessionType, integrationBoundary, warnings: [] });
  });

it.each([
  ["Integrating", "integrate-work-unit", "integration"],
  ["Active", "prepare-work-unit", "prepublication"],
  ["Active", "verify-work-unit", "prepublication"],
] as const)("retains %s status at %s when only the boundary read is refused, and resumes after repair", async (state, workflow, sessionType) => {
  const h = createReviewHarness();
  const primary = workflow === "verify-work-unit" ? await h.seedMeta("example", { state, currentWorkflow: workflow })
    : state === "Integrating" ? await integratingWorkUnit(h) : await preparingWorkUnit(h);
  const boundary = await seedSingletonBoundary(h, primary);
  const status = await boundStatus(primary, h.store);
  const condition = "The stored boundary's objects are missing.";
  const remedy = "Fetch the missing boundary objects and retry.";
  const read = h.store.read.bind(h.store);
  h.store.read = async input => input.reference.kind === "review/integration-boundary"
    ? { status: "refused", refusal: { code: "state-unresolvable", class: "recoverable", reference: input.reference,
      historyRefs: [], condition, remedy: { text: remedy } } } : read(input);
  const [full, session] = await Promise.allSettled([status.full(), status.session()]);
  h.store.read = read;

  const path = ".arc/active/meta-example.md";
  const candidate = { path, state, candidateId: null, ...(state === "Integrating" && { branch: "feat/example" }) };
  expect(await status.full()).toMatchObject({ candidates: [{ ...candidate, integrationBoundary: boundary }], warnings: [] });
  expect(await status.session()).toMatchObject({ path, sessionType, integrationBoundary: boundary, warnings: [] });

  const warnings = expect.arrayContaining([expect.stringContaining(condition), expect.stringContaining(remedy)]);
  expect.soft(full).toMatchObject({ status: "fulfilled", value: { candidates: [{ path, state, candidateId: null, integrationBoundary: null }], warnings } });
  expect.soft(session).toMatchObject({ status: "fulfilled", value: { resolution: "single", path,
    currentWorkflow: workflow, sessionType: null, integrationBoundary: null, warnings } });
});
