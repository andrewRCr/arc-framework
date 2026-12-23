/** a singleton's reopen: the workflow it stores, the review history it keeps, and a replay that finishes its withdrawal */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { handleReviewPrePublication } from "../../src/handlers/review.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { RecordVersionSchema, recordReferences } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { writeMetaNextAction } from "../../src/lib/store/kinds/meta/writers.js";
import { readStoredSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { prepareNativePublicationClaim } from "../../src/lib/store/kinds/review/integration-boundary/publication.js";
import { createReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { readSingletonPublicationReadiness } from "../../src/scripts/review-gate/runtime/readiness-binding.js";
import { buildExecutorContext } from "../../src/lib/work-unit/executor-context.js";
import { runSingletonStorePublish } from "../../src/lib/work-unit/verbs/publish-store.js";
import { runReopen } from "../../src/lib/work-unit/verbs/reopen.js";
import type { GitExec } from "../../src/lib/git/exec.js";

const name = "example", branch = "feat/example", projectId = "123e4567-e89b-42d3-a456-426614174099";
const task = "Task 1.1 — Build the example";
// hosted Windows runs integration cases about six times slower than Linux, whose slowest case here takes under 1 s
const caseLimit = 30_000;

/** a task list whose implementation task is open or closed beside a closed verification task */
function tasks(open: boolean): string {
  return `# Task List: Example\n\n## **Phase 1:** Build\n\n### \`[${open ? " " : "x"}]\` **1.1 Build the example**\n\n`
    + "## **Phase 2:** Verification\n\n### `[x]` **2.1 Complete verification**\n";
}

/** how the host fails a withdrawal: before it acts, after it acts, or on every call */
type Fault = "lost-before" | "lost-after" | "unreachable";

/** a GitHub double holding one pull request on the unit's branch, which counts the withdrawals it performs */
function pullRequestHost() {
  const host = { pull: null as { state: "OPEN" | "CLOSED"; isDraft: boolean } | null, head: "", withdrawals: 0,
    fault: undefined as Fault | undefined };
  const print = (value: unknown) => ({ stdout: JSON.stringify(value), stderr: "" });
  const request = () => ({ number: 42, state: host.pull?.state ?? "OPEN", isDraft: host.pull?.isDraft ?? false,
    headRefName: branch, baseRefName: "main", headRefOid: host.head, url: "https://github.com/owner/repository/pull/42" });
  const withdraw = (change: { state?: "CLOSED"; isDraft?: true }) => {
    if (host.fault === "lost-before") throw new Error("connection reset before the host answered");
    if (host.pull === null) throw new Error("no pull requests found for branch \"feat/example\"");
    host.pull = { ...host.pull, ...change };
    host.withdrawals += 1;
    if (host.fault === "lost-after") throw new Error("connection reset after the host answered");
    return { stdout: "", stderr: "" };
  };
  const gh = (args: readonly string[]) => {
    if (host.fault === "unreachable") throw new Error("error connecting to api.github.com");
    if (args[1] === "list") return print(host.pull === null ? [] : [request()]);
    if (args[1] === "close") return withdraw({ state: "CLOSED" });
    if (args[1] === "ready" && args.includes("--undo")) return withdraw({ isDraft: true });
    return print(request());
  };
  return { host, gh, withdrawn: () => host.pull?.state === "CLOSED" || host.pull?.isDraft === true };
}

async function publishedSingleton() {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd } = h.native, store = h.reference.store;
  const { host, gh, withdrawn } = pullRequestHost();
  const exec: GitExec = async (command, args, options) => {
    if (command === "gh") return gh(args);
    if (args.join(" ") === "config --get remote.origin.url") return { stdout: "https://github.com/owner/repository.git", stderr: "" };
    return h.native.exec(command, args, options);
  };
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  await h.reference.seedProject(projectId);
  await git("config", "arc.identity", "test-user");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "branch.base: main\nreview.standard_sources: [codex-pr]\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  await git("update-ref", "refs/remotes/origin/main", await git("rev-parse", "HEAD"));
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "example.ts"), "export const value = 1;\n");
  await git("add", "example.ts");
  await git("commit", "-m", "Implement example");
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "test-user", createdAt: "2026-10-20T12:00:00Z",
    createdFor: { kind: "work-unit", name } });
  const primary = await h.reference.seedMeta(name, { taskList: "tasks-example.md", branch: null }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  const taskReference = recordReferences["work-item/task-list"](primary.reference.owner);
  await h.reference.seed(taskReference, tasks(false));
  const owner = primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const invocation = { ...h.native, exec, workItem: owner };
  const headSha = await git("rev-parse", "HEAD");
  const artifact = RecordVersionSchema.parse("fixture-review-artifact");
  await createReviewLaunch(store, owner, { schemaVersion: 1, id: randomUUID(), repositoryId: projectId,
    recordedAt: "2026-10-20T12:00:00Z", binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha } },
    criteria: [], artifacts: { design: [{ part: "spec", version: artifact }], taskList: artifact },
    owedCodeRead: { sources: ["codex-pr"] } }, []);
  const forbidden = (): Promise<never> => Promise.reject(new Error("tracked lifecycle access"));
  const ctx = buildExecutorContext({ cwd, store, projectId: async () => projectId, identity: "test-user", teamMode: false,
    internalTemplateDir: "/absent", io: { exec, readFile: forbidden, writeFile: forbidden, mkdir: forbidden, readDir: forbidden } });
  const readBoundary = () => readStoredSubmissionBoundaryVersioned(cwd, name, { store, owner });
  const prePublication = async () => {
    let output = "";
    const exits: number[] = [];
    await handleReviewPrePublication(name, { selfReview: "settled", lanes: "lanes.json" }, {
      resolveRoot: () => cwd, readText: async () => "{}", write: text => { output += text; },
      setExitCode: code => exits.push(code) }, undefined, invocation);
    expect(exits, output).toEqual([]);
    return JSON.parse(output) as { locus: string; reservation: unknown };
  };
  const publish = async () => {
    const ready = await readBoundary();
    if (ready.boundary?.schemaVersion !== 3) throw new Error("Expected native readiness");
    const { family } = createReviewCompositionContext(invocation);
    const readReadinessBinding = () => readSingletonPublicationReadiness({ store, workItem: owner,
      inFlight: family.ports.inFlight, repositoryId: projectId });
    return runSingletonStorePublish({ ...ctx, store }, { name, boundary: ready.boundary, readHead: () => git("rev-parse", "HEAD"),
      mergeGate: { approvedHead: headSha, readHeadTree: () => git("rev-parse", "HEAD^{tree}"),
        run: async () => ({ kind: "result", exitCode: 0, result: { status: "none declared", checks: [],
          tree: await git("rev-parse", "HEAD^{tree}") } }) },
      prepareClaim: boundary => prepareNativePublicationClaim({ store, cwd, owner, boundary, expectedVersion: ready.version,
        readReadinessBinding }) });
  };
  const meta = async () => lifecycleSuccess(await store.read({ reference: primary.reference }));
  return { cwd, store, owner, headSha, host, withdrawn, ctx, readBoundary, prePublication, publish, meta,
    /** publish at the reviewed head and open its pull request there */
    async publishAndOpen() {
      expect(await prePublication()).toHaveProperty("locus", "publication-ready");
      expect(await publish()).toHaveProperty("status", "published");
      host.pull = { state: "OPEN", isDraft: false };
      host.head = headSha;
    },
    /** an unrelated meta write after the reopen, which leaves the write that entered Active where it was */
    async writeNextAction(value: string) {
      const record = await meta();
      lifecycleSuccess(await store.write({ ...recordPut(record, { content: writeMetaNextAction(record.content, value) }),
        provenance: { verb: "fixture", lifecycleAction: "edit" } }));
    },
    async reopenTask() {
      const record = lifecycleSuccess(await store.read({ reference: taskReference }));
      lifecycleSuccess(await store.write({ ...recordPut(record, { content: tasks(true) }),
        provenance: { verb: "task-reopen", lifecycleAction: "task" } }));
    },
  };
}

it("resumes a singleton reopened with no task at the reads, keeping its review history and needing fresh readiness",
  async () => {
    const u = await publishedSingleton();
    expect(await runReopen(u.ctx, { name, prMerged: false })).toMatchObject({ status: "rejected",
      reason: `Cannot reopen ${name}: its State is Active.` });
    await u.publishAndOpen();
    const before = lifecycleSuccess(await u.store.version());
    const claimed = await u.readBoundary();
    if (claimed.boundary?.schemaVersion !== 3) throw new Error("Expected the publication claim");
    expect(await runReopen(u.ctx, { name, prMerged: false })).toMatchObject({ status: "reopened",
      outcome: { status: "ok", sideEffectsFired: ["withdraw-pr"] } });
    expect(u.host.pull).toEqual({ state: "CLOSED", isDraft: false });
    expect((await u.meta()).fields).toMatchObject({ state: "Active", currentWorkflow: "verify-work-unit" });
    const changed = lifecycleSuccess(await u.store.changes({ from: before, to: lifecycleSuccess(await u.store.version()) }));
    // the reopen rewrites its own records and the task list it binds, and no review record beside the boundary
    expect([...new Set(changed.map(entry => entry.reference.kind))].sort())
      .toEqual(["review/integration-boundary", "work-item/meta", "work-item/task-list"]);
    expect((await u.readBoundary()).boundary).toMatchObject({ schemaVersion: 3, locus: "review-pending", readinessBinding: null,
      reservation: null, headSha: u.headSha });
    expect(await u.prePublication()).toMatchObject({ locus: "publication-ready", reservation: claimed.boundary.reservation });
  }, caseLimit);

it.each([
  { label: "with no task, closing", nextTask: undefined, withdrawMode: "close", fault: "lost-before" },
  { label: "with a task, drafting", nextTask: task, withdrawMode: "draft", fault: "lost-before" },
  { label: "with no task, drafting", nextTask: undefined, withdrawMode: "draft", fault: "lost-after" },
  { label: "with a task, closing", nextTask: task, withdrawMode: "close", fault: "lost-after" },
] as const)("finishes a reopen $label whose withdrawal result was lost ($fault), once the host can be read",
  async ({ nextTask, withdrawMode, fault }) => {
    const u = await publishedSingleton();
    await u.publishAndOpen();
    if (nextTask !== undefined) await u.reopenTask();
    const request = { name, withdrawMode, ...(nextTask === undefined ? {} : { nextTask }) };
    const retry = ["arc", "reopen", name, ...(withdrawMode === "draft" ? ["--keep-pr"] : []),
      ...(nextTask === undefined ? [] : ["--task", nextTask])];
    u.host.fault = fault;
    expect(await runReopen(u.ctx, { ...request, prMerged: false })).toMatchObject({ status: "reopened", outcome: {
      status: "ok", sideEffectsFired: [], continuation: { kind: "git-step", step: "withdraw-pr" } } });
    u.host.fault = undefined;
    expect(u.withdrawn()).toBe(fault === "lost-after");
    await u.writeNextAction("Resume the reads");
    const saved = { meta: (await u.meta()).version, boundary: (await u.readBoundary()).version };
    const records = async () => ({ meta: (await u.meta()).version, boundary: (await u.readBoundary()).version });

    expect(await runReopen(u.ctx, { ...request, prMerged: true })).toMatchObject({ status: "rejected",
      reason: expect.stringContaining("has merged"), remedy: { text: expect.stringContaining("new design unit") } });
    expect(await runReopen(u.ctx, { ...request, prMerged: undefined })).toMatchObject({ status: "rejected",
      reason: expect.stringContaining("merge state can't be confirmed"), remedy: { argv: retry } });
    u.host.fault = "unreachable";
    expect(await runReopen(u.ctx, { ...request, prMerged: false })).toMatchObject({ status: "rejected",
      reason: expect.stringContaining("error connecting to api.github.com"), remedy: { argv: retry } });
    expect(u.withdrawn()).toBe(fault === "lost-after");
    expect(await records()).toEqual(saved);

    u.host.fault = undefined;
    expect(await runReopen(u.ctx, { ...request, prMerged: false })).toMatchObject({ status: "reopened",
      outcome: { status: "ok", sideEffectsFired: ["withdraw-pr"] } });
    expect(u.host.pull).toEqual(withdrawMode === "draft" ? { state: "OPEN", isDraft: true } : { state: "CLOSED", isDraft: false });
    expect(u.host.withdrawals).toBe(1);
    expect(await records()).toEqual(saved);
    expect((await u.meta()).fields).toMatchObject({ state: "Active",
      currentWorkflow: nextTask === undefined ? "verify-work-unit" : "process-task-loop" });
  }, caseLimit);
