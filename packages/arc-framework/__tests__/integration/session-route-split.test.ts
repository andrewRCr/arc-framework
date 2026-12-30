/** session start and recovery select a singleton's two workflows from its recorded state, with no Candidate */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";

import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { acceptReviewStop } from "../helpers/accept-review-stop.js";
import { seedCriteriaWalkAt } from "../helpers/store/review-launch.js";
import { singletonPendingBoundary } from "../fixtures/review-boundary.js";
import { handleReviewPrePublication } from "../../src/handlers/review.js";
import { composeSessionInitStatus } from "../../src/handlers/status.js";
import { handleRecoverStatus } from "../../src/handlers/status/session.js";
import { createSessionStatusContext } from "../../src/handlers/status/session-context.js";
import { assertSessionInitProbeResult, SessionRecoverProbeResultSchema } from "../../src/commands/status/schema.js";
import type { SessionInitProbeResult } from "../../src/commands/status/types.js";
import { emitCompactionSeed } from "../../src/lib/compaction-seed/emitter.js";
import { auditRecoveryState } from "../../src/lib/recover/audit.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { readStoredSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { prepareNativePublicationClaim } from "../../src/lib/store/kinds/review/integration-boundary/publication.js";
import { SingletonPublicationBoundarySchema, type SingletonPublicationBoundary }
  from "../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { readSingletonPublicationReadiness } from "../../src/scripts/review-gate/runtime/readiness-binding.js";
import { writeWorkUnitLandingCommit } from "../../src/scripts/integration/landing-link.js";
import { runSingletonStorePublish } from "../../src/lib/work-unit/verbs/publish-store.js";
import { runReopen } from "../../src/lib/work-unit/verbs/reopen.js";
import { buildStoreCurrentWuReconcile } from "../../src/lib/work-unit/store-current-wu-reconcile.js";
import type { ExecuteTransitionContext } from "../../src/lib/work-unit/lifecycle-executor.js";
import type { CurrentWuReconcileHost } from "../../src/lib/work-unit/side-effects/discharge-dep-edges.js";
import { timeLimit } from "../helpers/time-limit.js";

const name = "example", branch = "feat/example", projectId = "123e4567-e89b-42d3-a456-426614174099";
const VERIFY = ".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md";
const PREPARE = ".arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md";
const INTEGRATE = ".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md";
const LOOP = ".arc/system/workflows/arc/process-task-loop.md";
const WORKFLOWS = [VERIFY, PREPARE, INTEGRATE, LOOP];
// hosted Windows runs integration cases about six times slower than Linux, whose slowest case here takes about 4 s
const caseLimit = timeLimit("derived65685ms");

/** a task list whose implementation task and terminal verification task carry the given markers */
function tasks(implementation: " " | "x", verification: " " | "x"): string {
  return `# Task List: Example\n\n## **Phase 1:** Build\n\n### \`[${implementation}]\` **1.1 Build the example**\n\n`
    + `## **Phase 2:** Verification\n\n### \`[${verification}]\` **2.1 Complete verification**\n\n## Success Criteria\n\n- [x] The example is built.\n`;
}

/** a list holding only the terminal verification task, so no completed identifier constrains its edits */
const VERIFICATION_ONLY = "# Task List: Example\n\n## **Phase 1:** Verification\n\n### `[ ]` **1.1 Complete verification**\n";

async function singletonUnit(initialTasks = tasks("x", " ")) {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd } = h.native, store = h.reference.store;
  let hostState: "absent" | "open" | "draft" = "absent", hostHead = "";
  const exec: typeof h.native.exec = async (command, args, options) => {
    if (command === "gh") {
      const request = { number: 42, state: "OPEN", isDraft: hostState === "draft", headRefName: branch,
        baseRefName: "main", headRefOid: hostHead, url: "https://github.com/owner/repository/pull/42" };
      return { stdout: JSON.stringify(args[1] === "list" ? hostState === "absent" ? [] : [request] : request), stderr: "" };
    }
    if (args.join(" ") === "config --get remote.origin.url") return { stdout: "https://github.com/owner/repository.git", stderr: "" };
    return h.native.exec(command, args, options);
  };
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  await h.reference.seedProject(projectId);
  await git("config", "arc.identity", "test-user");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    "branch.base: main\nsession.remote_sync: disabled\nreview.standard_sources: [codex-pr]\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  await git("push", "origin", "HEAD:refs/heads/main");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "example.ts"), "export const value = 1;\n");
  await git("add", "example.ts");
  await git("commit", "-m", "Implement example");
  const primary = await h.reference.seedMeta(name, { design: ["spec-example.md"], taskList: "tasks-example.md", branch: null }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "test-user", createdAt: "2026-10-20T12:00:00Z",
    createdFor: boundWorkUnitSubject(primary) });
  const owner = primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const taskReference = recordReferences["work-item/task-list"](owner);
  await h.reference.seed(taskReference, initialTasks);
  await h.reference.seed(recordReferences["work-item/spec"](owner), "# Example\n");
  const head = await git("rev-parse", "HEAD");
  const invocation = { ...h.native, exec, workItem: owner };
  const readBoundary = () => readStoredSubmissionBoundaryVersioned(cwd, name, { store, owner });
  return {
    cwd, exec, git, store, owner, head, invocation, readBoundary,
    setHost(state: typeof hostState) { hostState = state; hostHead = head; },
    async writeTasks(content: string) {
      const record = lifecycleSuccess(await store.read({ reference: taskReference }));
      lifecycleSuccess(await store.write({ ...recordPut(record, { content }), provenance: { verb: "task-close", lifecycleAction: "task" } }));
    },
    async removeTasks() {
      const record = lifecycleSuccess(await store.read({ reference: taskReference }));
      lifecycleSuccess(await store.write({ action: "remove", reference: taskReference, expected: record.version,
        provenance: { verb: "task-close", lifecycleAction: "task" } }));
    },
    async restoreTasks(content: string) { await h.reference.seed(taskReference, content); },
    async writeBoundary(boundary: SingletonPublicationBoundary) {
      const { version } = await readBoundary();
      await writeSubmissionBoundary(cwd, boundary, version, { store, owner });
    },
    meta: async () => lifecycleSuccess(await store.read({ reference: primary.reference })).fields,
  };
}
type Unit = Awaited<ReturnType<typeof singletonUnit>>;

/** run session start from the unit's checkout and return its validated envelope */
async function sessionStart(u: Unit): Promise<SessionInitProbeResult> {
  const raw = createRawGitExec(u.cwd);
  const context = await createSessionStatusContext(u.cwd, u.exec, raw, raw, undefined, { store: u.store });
  const { result } = await composeSessionInitStatus(context);
  assertSessionInitProbeResult(result);
  return result;
}

/** run recovery from the unit's checkout and return its validated envelope */
async function recovery(u: Unit) {
  const raw = createRawGitExec(u.cwd);
  const context = await createSessionStatusContext(u.cwd, u.exec, raw, raw, undefined, { store: u.store });
  let output = "";
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output += String(chunk); return true; });
  try { await handleRecoverStatus(context, { json: true }); } finally { stdout.mockRestore(); }
  return SessionRecoverProbeResultSchema.parse(JSON.parse(output));
}

/** emit the seed a compaction would keep from this session start */
async function seedFrom(u: Unit, envelope: SessionInitProbeResult) {
  const emitted = await emitCompactionSeed({ cwd: u.cwd, stateVersion: null, writeSeed: async () => {},
    gitSnapshot: { branch, head: u.head, uncommittedFiles: [] }, envelope });
  if (emitted.status !== "written") throw new Error(JSON.stringify(emitted));
  return emitted.seed;
}

async function audit(u: Unit, seed: Awaited<ReturnType<typeof seedFrom>>) {
  return auditRecoveryState({ seed, recover: await recovery(u), freshBranch: branch, freshHead: u.head, freshRepoRoot: u.cwd,
    freshUncommittedFiles: [], resolveCommittedProgress: async () => ({ advanced: false, files: new Set<string>() }) });
}

/** the session's selected workflow, the workflow documents its load set names, and the boundary it shows */
function selected(result: SessionInitProbeResult) {
  if (!result.active.ok || !result.loadSet.ok || !result.derivedLocusState.ok) throw new Error(JSON.stringify(result.active));
  const context = result.derivedLocusState.value.active?.context;
  return {
    sessionType: result.active.value.sessionType, workflow: result.active.value.currentWorkflow,
    documents: result.loadSet.value.entries.flatMap(entry => WORKFLOWS.includes(entry.path) ? [entry.path] : []),
    taskSlice: result.loadSet.value.entries.some(entry => entry.readMode.kind === "partial-strategic"),
    boundary: result.active.value.integrationBoundary?.locus ?? null,
    cursor: context?.taskCursor?.status ?? null,
  };
}

const firstWorkflow = (boundary: string) => ({ sessionType: "prepublication", workflow: "verify-work-unit", documents: [VERIFY],
  taskSlice: false, boundary });

function resumeCommand(boundary: SingletonPublicationBoundary): SingletonPublicationBoundary {
  return SingletonPublicationBoundarySchema.parse({ ...boundary, nextAction: { ...boundary.nextAction,
    command: `arc review pre-publication ${name} --resume opaque-token` } });
}

it("keeps the first workflow through the reads and the publication ask, whatever the boundary's next action says", async () => {
  const u = await singletonUnit();
  const pending = singletonPendingBoundary(u.owner, u.head);
  await u.writeBoundary(resumeCommand(pending));
  const reads = await sessionStart(u);
  expect(selected(reads)).toMatchObject({ ...firstWorkflow("review-pending"), cursor: "found" });
  const seed = await seedFrom(u, reads);
  expect(await audit(u, seed)).toMatchObject({ status: "ready", stopReasons: [] });

  await u.writeBoundary(pending);
  expect(selected(await sessionStart(u))).toMatchObject({ ...firstWorkflow("review-pending"), cursor: "found" });

  await walkAndStop(u);
  await prePublication(u);
  expect((await u.readBoundary()).boundary).toMatchObject({ locus: "publication-ready" });
  expect(selected(await sessionStart(u))).toMatchObject({ ...firstWorkflow("publication-ready"), cursor: "found" });
  expect(await audit(u, seed)).toMatchObject({ status: "ready", stopReasons: [] });

  await u.writeTasks(tasks("x", "x"));
  expect(selected(await sessionStart(u))).toMatchObject({ ...firstWorkflow("publication-ready"), cursor: "no-open-task" });
  // the route writes no stored workflow, so the preparation guard never sees the open verification task
  expect(await u.meta()).toMatchObject({ state: "Active", currentWorkflow: "process-task-loop" });
}, caseLimit);

it("reaches the first workflow from a verification closeout without a Candidate once review starts", async () => {
  const u = await singletonUnit();
  await u.writeTasks(tasks("x", "x"));
  const closeout = await sessionStart(u);
  expect(selected(closeout)).toMatchObject({ sessionType: "execution", workflow: "verify-work-unit", documents: [VERIFY],
    boundary: null });
  const seed = await seedFrom(u, closeout);
  await u.writeBoundary(singletonPendingBoundary(u.owner, u.head));
  expect(selected(await sessionStart(u))).toMatchObject(firstWorkflow("review-pending"));
  const audited = await audit(u, seed);
  expect(audited, JSON.stringify(audited)).toMatchObject({ status: "ready", stopReasons: [], explainedDrift: [] });
}, caseLimit);

it.each(["plain", "resumed"] as const)("runs a task opened beside a %s pending boundary in the task loop", async command => {
  const u = await singletonUnit();
  await u.writeTasks(tasks(" ", " "));
  const pending = singletonPendingBoundary(u.owner, u.head);
  await u.writeBoundary(command === "plain" ? pending : resumeCommand(pending));
  const started = await sessionStart(u);
  expect(selected(started)).toMatchObject({ sessionType: "execution", workflow: "process-task-loop", documents: [LOOP],
    taskSlice: true, boundary: null, cursor: "found" });
  expect(await audit(u, await seedFrom(u, started))).toMatchObject({ status: "ready" });
}, caseLimit);

it("keeps a malformed task list's own refusal ahead of the first workflow, and its repair restores the route", async () => {
  const u = await singletonUnit(VERIFICATION_ONLY);
  await u.writeBoundary(resumeCommand(singletonPendingBoundary(u.owner, u.head)));
  const seed = await seedFrom(u, await sessionStart(u));
  // a task before any phase leaves the cursor unreadable while the list's grammar still admits the write
  await u.writeTasks(VERIFICATION_ONLY.replace("## **Phase 1:**", "### `[ ]` **0.1 Stray task**\n\n## **Phase 1:**"));
  const malformed = await sessionStart(u);
  expect(selected(malformed)).toMatchObject({ sessionType: "execution", workflow: "process-task-loop", boundary: null,
    cursor: "malformed" });
  const stopped = await audit(u, seed);
  expect(stopped).toMatchObject({ status: "stop", stopReasons: expect.arrayContaining([
    expect.objectContaining({ kind: "task-cursor-malformed" })]) });
  await u.writeTasks(VERIFICATION_ONLY);
  expect(selected(await sessionStart(u))).toMatchObject(firstWorkflow("review-pending"));
  expect(await audit(u, seed)).toMatchObject({ status: "ready" });
}, caseLimit);

it("names a missing task list's remedy before any route, and the remedy restores the first workflow", async () => {
  const u = await singletonUnit(VERIFICATION_ONLY);
  await u.writeBoundary(singletonPendingBoundary(u.owner, u.head));
  await u.removeTasks();
  const missing = await sessionStart(u);
  const row = missing.derivedLocusState.ok ? missing.derivedLocusState.value.entering : null;
  expect(row, JSON.stringify(row)).toMatchObject({ kind: "selected", row: { kind: "unresolved-checkout", diagnostics: [
    expect.objectContaining({ message: expect.stringContaining("Restore the task-list record or repair its meta declaration") }),
  ] } });
  await u.restoreTasks(VERIFICATION_ONLY);
  expect(selected(await sessionStart(u))).toMatchObject(firstWorkflow("review-pending"));
}, caseLimit);

/** walk the criteria and accept a stop in place of the reads, which publication wants together */
async function walkAndStop(u: Unit) {
  await seedCriteriaWalkAt(u.store, u.owner, { repositoryId: projectId, headSha: u.head,
    skippedReads: [{ read: "criteria", reason: "no-reader" }, { read: "code", reason: "owner-accepted" }] });
  await acceptReviewStop(u.cwd, u.invocation);
}

/** run pre-publication once more at the head the unit holds */
async function prePublication(u: Unit) {
  let output = "";
  const exits: number[] = [];
  await handleReviewPrePublication(name, { selfReview: "settled" }, {
    resolveRoot: () => u.cwd, readText: async () => "{}", write: text => { output += text; },
    setExitCode: code => exits.push(code) }, undefined, u.invocation);
  expect(exits, output).toEqual([]);
}

function transitionContext(u: Unit, keepPr: boolean): ExecuteTransitionContext & CurrentWuReconcileHost {
  const forbidden = (): Promise<never> => Promise.reject(new Error("tracked lifecycle access"));
  return { cwd: u.cwd, store: u.store, currentWuReconcile: buildStoreCurrentWuReconcile(u.cwd, u.store),
    indexFs: { readdir: forbidden, readFile: forbidden }, setPhase: forbidden, relocateArtifacts: forbidden,
    reconcileBranch: forbidden, reconcileWorkUnitWorktree: forbidden, writeSoftFields: forbidden,
    writeBranchField: forbidden, writeDesignField: forbidden, writeCurrentWorkflowField: forbidden,
    sideEffects: { "withdraw-pr": Object.assign(async () => undefined, { prepareWithdrawal: async () => ({
      name: "withdraw-pr", run: async () => { u.setHost(keepPr ? "draft" : "absent"); },
      retryCommand: ["gh", "pr", keepPr ? "ready" : "close", branch, ...(keepPr ? ["--undo"] : [])],
    }) }) } };
}

/** approve publication: close verification at the ask, then claim the reviewed head */
async function publish(u: Unit, ctx: ReturnType<typeof transitionContext>) {
  await walkAndStop(u);
  await u.writeTasks(tasks("x", "x"));
  await prePublication(u);
  const ready = await u.readBoundary();
  if (ready.boundary?.schemaVersion !== 3) throw new Error("Expected native readiness");
  const { family } = createReviewCompositionContext(u.invocation);
  const readBinding = () => readSingletonPublicationReadiness({ store: u.store, workItem: u.owner,
    inFlight: family.ports.inFlight, repositoryId: projectId });
  expect(await runSingletonStorePublish({ ...ctx, store: u.store }, {
    name, boundary: ready.boundary, readHead: () => u.git("rev-parse", "HEAD"),
    mergeGate: { approvedHead: u.head, readHeadTree: () => u.git("rev-parse", "HEAD^{tree}"),
      run: async () => ({ kind: "result", exitCode: 0, result: { status: "none declared", checks: [],
        tree: await u.git("rev-parse", "HEAD^{tree}") } }) },
    prepareClaim: boundary => prepareNativePublicationClaim({ store: u.store, cwd: u.cwd, owner: u.owner,
      boundary, expectedVersion: ready.version, readReadinessBinding: readBinding }),
  })).toHaveProperty("status", "published");
}

it("resumes the second workflow after the approval and after the merge, before the archive", async () => {
  const u = await singletonUnit();
  await publish(u, transitionContext(u, false));
  const approved = await sessionStart(u);
  const second = { sessionType: "integration", workflow: "integrate-work-unit", documents: [INTEGRATE], taskSlice: false,
    boundary: "publication-claimed" };
  expect(selected(approved)).toMatchObject(second);
  expect(await audit(u, await seedFrom(u, approved))).toMatchObject({ status: "ready" });
  await writeWorkUnitLandingCommit({ store: u.store, projectId: async () => projectId, workUnit: name, owner: u.owner,
    sha: "f".repeat(40) });
  expect(selected(await sessionStart(u))).toMatchObject(second);
}, caseLimit);

it.each([false, true])("returns a withdrawn publication to the first workflow (pull request kept: %s)", async keepPr => {
  const u = await singletonUnit();
  const ctx = transitionContext(u, keepPr);
  await publish(u, ctx);
  u.setHost("open");
  expect(await runReopen(ctx, { name, prMerged: false, withdrawMode: keepPr ? "draft" : "close" })).toHaveProperty("status", "reopened");
  expect(await u.meta()).toMatchObject({ state: "Active", currentWorkflow: "verify-work-unit" });
  const withdrawn = await sessionStart(u);
  expect(selected(withdrawn)).toMatchObject({ ...firstWorkflow("review-pending"), cursor: "no-open-task" });
  expect(await audit(u, await seedFrom(u, withdrawn))).toMatchObject({ status: "ready", stopReasons: [] });
}, caseLimit);
