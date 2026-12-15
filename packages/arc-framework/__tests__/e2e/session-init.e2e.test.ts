/**
 * Session-init E2E tests.
 *
 * Exercises `arc status --session-init --json` end-to-end against a fresh
 * `arc init` install, verifying that the binary's CLI argument parsing and
 * JSON serialization carry the inferred `sessionType` correctly across the
 * resolved type variants (planning / execution / prepublication / integration).
 * Work units are held in the repository's store and bound to the checkout's marker;
 * the cases whose subject is the in-repo store set the override and run over a
 * template initialized under it.
 *
 * Session-type overrides are applied agent-side when session context is read, not
 * by the CLI probe, so they are out of scope here.
 */

import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { execa } from "execa";
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { COMPACTION_SEED_SCHEMA_VERSION } from "../../src/lib/compaction-seed/schema.js";
import { LOAD_SET_MANIFEST_VERSION } from "../../src/lib/load-set/types.js";
import { renderMetaFile, type MetaRenderOverrides } from "../../src/lib/active/meta-reader.js";
import { ArchiveQuarterSchema, digestBytes, SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { RepositoryDeliveryPlanStore, RepositoryDeliveryStateStore } from
  "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import { renderDeliveryPlanSection } from "../../src/lib/delivery/task-list-render.js";
import { gitExec } from "../../src/lib/io-context.js";
import { deliveryThreeMemberStackPlanForWorkUnitFixture } from "../fixtures/delivery-plan.js";
import { deliveryStateFixture } from "../fixtures/delivery-state.js";
import { useInRepoStoreForEach, withInRepoStore } from "../helpers/in-repo-store-override.js";
import { createGitTraceHarness, readGitTrace, writeGhStub } from "../helpers/session-init-wrappers.js";
import { integrateAttestedWorkUnit } from "../helpers/store/integrating-work-unit.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit, seededWorkUnitSubject } from "../helpers/store/seed-work-unit.js";
import { runArc, createTempRepo, cleanupTempDir, removeGitBackedDir, git } from "./helpers.js";

import {
  copyPreparedRepository, prepareRepositoryTemplate, type PreparedRepositoryTemplate,
} from "../helpers/prepared-repository.js";

const execFileAsync = promisify(execFile);

const initializedShape = { kind: "plain", key: "session-init-uncommitted" } as const;
const inRepoShape = { kind: "plain", key: "session-init-uncommitted-in-repo" } as const;
let initializedTemplate: PreparedRepositoryTemplate | undefined;
let inRepoTemplate: PreparedRepositoryTemplate | undefined;
async function initializeRepository(): Promise<string> {
  const root = await createTempRepo();
  try {
    const init = await runArc(["init", "--yes", "--name", "test-project"], root);
    expect(init.exitCode, init.stdout + init.stderr).toBe(0);
    return root;
  } catch (error) {
    await cleanupTempDir(root);
    throw error;
  }
}
beforeAll(async () => {
  initializedTemplate = await prepareRepositoryTemplate(initializedShape, initializeRepository);
  inRepoTemplate = await withInRepoStore(() => prepareRepositoryTemplate(inRepoShape, initializeRepository));
});
afterAll(async () => {
  if (initializedTemplate !== undefined) await cleanupTempDir(initializedTemplate.root);
  if (inRepoTemplate !== undefined) await cleanupTempDir(inRepoTemplate.root);
});
async function copyInitializedRepository(): Promise<string> {
  if (initializedTemplate === undefined) throw new Error("session-init template not prepared");
  return copyPreparedRepository(initializedTemplate, initializedShape);
}
/** A repository `arc init` initialized under the in-repo store, for the cases whose subject is that store. */
async function copyInRepoInitializedRepository(): Promise<string> {
  if (inRepoTemplate === undefined) throw new Error("in-repo session-init template not prepared");
  return copyPreparedRepository(inRepoTemplate, inRepoShape);
}

interface SessionInitEnvelope {
  mode: string;
  derivedLocusState?: { ok: boolean };
  recoveryFrame?: {
    ok: boolean;
    value?: { kind: string; workflow: string | null; sessionType: string | null };
  };
  user?: unknown;
  userReferenceReconcile?: {
    ok: boolean;
    value?: { authority?: { remoteEvidence?: string } };
  };
  worktree?: {
    ok: boolean;
    value?: {
      state: string;
      remoteEvidence?: string;
      failureReason?: string;
    };
  };
  baseDistance?: {
    ok: boolean;
    value?: {
      mode: string;
      verdict: string;
      movement?: "disjoint" | "overlapping" | "unknown";
      behind: number;
      integrationEvidence: unknown;
      overlap: unknown;
      register: { kind: string; text: string } | null;
      recommendedAction: string;
      recommendedPromptText: string;
    };
  };
  domainRules?: unknown;
  hooksPath?: { ok: boolean; value?: Record<string, unknown> };
  active: {
    ok: boolean;
    value?: {
      resolution: string;
      sessionType: string | null;
      currentWorkflow: string | null;
      integrationBoundary?: {
        candidateId: string;
        candidateSubjectDigest: string | null;
        locus: string;
        nextAction: { kind: string; command: string; interactionText: string };
      } | null;
      path: string | null;
    };
  };
  taskCursor?: {
    ok: boolean;
    value?: {
      status: string;
      cursor?: TaskCursorJson;
    };
  };
  compactionSeedWrite?:
    | { status: "written"; path: string }
    | { status: "skipped"; reason: string }
    | { status: "failed"; reason: string; message: string };
  loadSet?: {
    ok: boolean;
    value?: {
      manifestVersion: number;
      entries: { path: string; readMode: { kind: string } }[];
    };
  };
  baseBranchSync?: {
    ok: boolean;
    value?: {
      state: string;
      ahead: number;
      behind: number;
      base: string;
      recommendedAction: string;
      recommendedPromptText: string;
    };
  };
  errandState?: {
    ok: boolean;
    value?: {
      warnings: string[];
      residue: Array<{
        branch: string;
        slug: string;
        reason: string;
        marks?: string[];
      }>;
    };
  };
  materializableWorkUnits?: {
    ok: boolean;
    value?: { remoteEvidence: string; candidates: unknown[] };
  };
  currentHusk?: {
    ok: boolean;
    value?: {
      worktreePath: string;
      subject: { kind: "work-unit"; name: string };
    } | null;
  };
  sweep?: {
    ok: boolean;
    value?: {
      renameMoves: Array<{
        oldSlug: string;
        newSlug: string;
        branch: string;
        head: string;
        from: string;
        to: string;
        remedy: { argv: string[]; text: string };
      }>;
    };
  };
}

interface TaskCursorItemJson {
  id: string;
  title: string;
  lineHint: number;
}

interface TaskCursorJson {
  section: TaskCursorItemJson;
  leaf: TaskCursorItemJson;
}

interface CompactionSeedJson {
  schemaVersion: number;
  repoRoot: string;
  branch: string;
  head: string;
  dirty: boolean;
  activeWorkUnit: string | null;
  metaPath: string | null;
  sessionType: string | null;
  taskCursor: TaskCursorJson | null;
  loadSet: {
    manifestVersion: number;
    entries: { path: string; readMode: { kind: string } }[];
  };
  uncommittedFiles: string[];
}

interface RecoverAuditReport {
  mode: string;
  seedPath: string | null;
  verdict: {
    status: string;
    ready: boolean;
    stopReasons: { kind: string; message: string }[];
    taskCursor: {
      expected: TaskCursorJson | null;
      actual: { status: string; cursor?: TaskCursorJson } | null;
      match: boolean;
    } | null;
  };
}

/** Whether a traced Git command ran in the code repository rather than in the store's own Git directory beside it. */
function inCodeRepository(fields: string[]): boolean {
  return !fields.slice(1).some((arg) => /^--git-dir=.*[\\/]arc[\\/]store$/u.test(arg));
}

const identity = SlugSchema.parse("test-user");

/** A work unit's record of one kind, as the store holds it. */
async function storedRecord(
  root: string,
  slug: string,
  kind: "work-item/meta" | "work-item/task-list" | "review/integration-boundary",
): Promise<StoreRecord> {
  return readStoreRecord(root, identity,
    recordReferences[kind](OwnerIdentitySchema.parse({ type: "work-item", name: slug })));
}

/** Replace a work unit's stored task list at the version just read, as an edit to its projected file persists. */
async function replaceTaskList(root: string, slug: string, content: string): Promise<void> {
  const current = await storedRecord(root, slug, "work-item/task-list");
  await seedStore(root, identity, [{ reference: current.reference, expected: current.version, content }]);
}

/**
 * Commit the initialized checkout, switch it to the work unit's branch, and hold the work unit's meta and task list in
 * the store, the branch linked and this checkout's marker bound to it.
 */
async function seedBoundWorkUnit(
  root: string,
  branch: string,
  slug: string,
  taskList: string | undefined,
  meta: MetaRenderOverrides,
): Promise<void> {
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "--allow-empty", "--no-verify", "-m", "initialize fixture"]);
  await git(root, ["switch", "-c", branch]);
  await seedWorkUnit(root, slug, {
    identity: "test-user",
    meta: { owner: "test-user", branch, ...(taskList === undefined ? {} : { taskList: `tasks-${slug}.md` }), ...meta },
    ...(taskList === undefined ? {} : { taskList }),
    branch,
    bind: root,
  });
}

const boundDeliveryPlan = deliveryThreeMemberStackPlanForWorkUnitFixture("foo");
const boundDeliveryTasks = ["# Task List: Foo", "", renderDeliveryPlanSection(boundDeliveryPlan).trimEnd(),
  "", "## **Phase 1:** Work", "", "### `[ ]` **1.1 Repair the published delivery**", ""].join("\n");
const boundDeliveryMeta = { state: "Integrating", workClass: "Heavy", priority: "P1",
  currentWorkflow: "integrate-work-unit", lastCompleted: "Verification complete", nextAction: "Complete integration" } as const;

async function reopenBoundDelivery(root: string, diagnosis: string): Promise<void> {
  const publisher = new RepositoryGitCommonStatePublisher(gitExec, root);
  const plans = new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec);
  const states = new RepositoryDeliveryStateStore(publisher);
  const { planId } = boundDeliveryPlan;
  expect(await plans.publishCurrent(planId, boundDeliveryPlan, null)).toMatchObject({ status: "ok" });
  expect(await states.publish(planId, deliveryStateFixture(boundDeliveryPlan), 0)).toMatchObject({ status: "ok" });

  const ghBin = join(root, ".git", "arc-test-bin");
  const ghLog = join(ghBin, "gh.log");
  await mkdir(ghBin, { recursive: true });
  await writeFile(ghLog, "");
  const env = await writeGhStub(ghBin, ghLog, false);
  const result = await runArc(["reopen", "foo", "--keep-pr", "--task", "Task 1.1 — Repair the published delivery"], root, { env });
  expect(result.exitCode, result.stdout + result.stderr).toBe(1);
  expect(result.stdout + result.stderr).toContain(diagnosis);
  expect(await readFile(ghLog, "utf8")).toBe("");
}

async function writeUserReferenceStatusFixture(
  arcRoot: string,
  category: string,
  stem: string,
  fields: { taskList?: string; nextAction: string; candidateId?: string },
): Promise<void> {
  await git(arcRoot, ["add", "-A"]);
  await git(arcRoot, ["commit", "--allow-empty", "-m", "initialize fixture"]);
  await git(arcRoot, ["switch", "-c", `${category}/${stem}`]);
  const dir = join(arcRoot, ".arc", "active");
  await mkdir(dir, { recursive: true });
  const lines: string[] = [
    `# Metadata: ${stem}`,
    "",
    "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
    "| --------- | --------- | ---------- | --------- | ------------ |",
    `| Active | test-user | ${category}/${stem} | — | — |`,
    "",
  ];
  if (fields.taskList !== undefined) {
    lines.push(`- **Task List:** ${fields.taskList}`);
  }
  lines.push(`- **Candidate:** ${fields.candidateId ?? "[none]"}`);
  lines.push("- **Current Workflow:** [none]");
  lines.push("- **Last Completed:** [none]");
  lines.push(`- **Next Action:** ${fields.nextAction}`);
  lines.push("", "---", "");
  await writeFile(join(dir, `meta-${stem}.md`), lines.join("\n"));
}

function parseJsonEnvelope(stdout: string): SessionInitEnvelope {
  // The CLI may emit a trailing newline; JSON.parse tolerates it after trim.
  return JSON.parse(stdout.trim()) as SessionInitEnvelope;
}

function parseRecoverAuditReport(stdout: string): RecoverAuditReport {
  return JSON.parse(stdout.trim()) as RecoverAuditReport;
}

async function gitWithInput(cwd: string, args: string[], input: string): Promise<string> {
  return await new Promise((resolve, reject) => {
    const child = spawn("git", args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => { stdout += chunk; });
    child.stderr.on("data", (chunk: string) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`git ${args.join(" ")} exited ${String(code)}: ${stderr}`));
    });
    child.stdin.end(input);
  });
}

async function seedOpenErrandIdentity(cwd: string, slug: string): Promise<void> {
  const timestamp = "2026-08-04T00:00:00.000Z";
  const record = {
    version: 3,
    kind: "errand",
    slug,
    claimId: "c".repeat(32),
    purpose: "errand",
    origin: "description",
    originEntry: null,
    intent: slug,
    branch: `chore/${slug}`,
    state: "open",
    savedHead: null,
    changeRequest: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const blob = await gitWithInput(cwd, ["hash-object", "-w", "--stdin"], `${JSON.stringify(record)}\n`);
  const tree = await gitWithInput(cwd, ["mktree"], `100644 blob ${blob}\t${slug}\n`);
  const commit = await git(cwd, ["commit-tree", tree, "-m", `seed v3 errand ${slug}`]);
  await git(cwd, ["update-ref", "refs/arc/user/test-user/errands", commit]);
}

function taskListFixture(title: string): string {
  return [
    "# Task List: Foo",
    "",
    "<!-- arc:delivery-plan:start -->",
    "## Delivery Plan",
    "",
    "### Members",
    "",
    "| #   | Member | Chunk key |",
    "| --- | ------ | --------- |",
    "| 1   | Foo    | `foo`     |",
    "",
    "#### Acceptance",
    "",
    "- **1. seam:** `9.9` is projection prose, not a task.",
    "<!-- arc:delivery-plan:end -->",
    "",
    "## **Phase 1:** Work",
    "",
    `### \`[ ]\` **1.1 ${title}**`,
    "",
  ].join("\n");
}

function singletonTaskListFixture(title: string): string {
  return [
    "# Task List: Foo",
    "",
    "## **Phase 1:** Work",
    "",
    `### \`[ ]\` **1.1 ${title}**`,
    "",
  ].join("\n");
}

describe("session-init E2E — sessionType across type variants", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await copyInitializedRepository();
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("names a configured hooks path the checkout lacks, and goes quiet once it exists", async () => {
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "init"]);
    await git(tmpDir, ["config", "core.hooksPath", ".unprovisioned-hooks"]);

    const missing = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(missing.exitCode).toBe(0);
    expect(parseJsonEnvelope(missing.stdout).hooksPath).toEqual({
      ok: true,
      value: {
        recommendedAction: "surface",
        configured: ".unprovisioned-hooks",
        resolvedPath: join(await realpath(tmpDir), ".unprovisioned-hooks"),
        recommendedPromptText: expect.stringContaining("runs no hooks"),
      },
    });

    await mkdir(join(tmpDir, ".unprovisioned-hooks"));
    const provisioned = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(parseJsonEnvelope(provisioned.stdout).hooksPath).toEqual({
      ok: true, value: { recommendedAction: "none" },
    });
  });

  it("does not invent a planning session from a branch-shaped unoccupied checkout", async () => {
    // Seed a commit and check out a planning branch so `git rev-parse --abbrev-ref HEAD`
    // can resolve. `--no-verify` skips the project pre-commit hooks (installed by
    // `arc init`) which validate the project's own files, not test fixtures.
    await execFileAsync("git", ["add", "-A"], { cwd: tmpDir });
    await execFileAsync(
      "git",
      ["commit", "--no-verify", "-m", "init"],
      { cwd: tmpDir },
    );
    await execFileAsync(
      "git",
      ["checkout", "-b", "plan/foo"],
      { cwd: tmpDir },
    );

    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode).toBe(0);

    const envelope = parseJsonEnvelope(result.stdout);
    expect(envelope.mode).toBe("session-init");
    expect(envelope.active.ok).toBe(true);
    expect(envelope.active.value?.resolution).toBe("none");
    expect(envelope.active.value?.sessionType).toBeNull();
  });

  it("writes the compaction seed sidecar when requested with session-init", async () => {
    const leafLine = "    - `[ ]` **1.1.a Write the seed**";
    await seedBoundWorkUnit(tmpDir, "feat/foo", "foo", taskListFixture("Do seed") + leafLine + "\n", {
      nextTask: "Task 1.1 — Do seed (line ~12)",
      nextAction: "Start Task 1.1",
    });

    const result = await runArc(
      ["status", "--session-init", "--write-compaction-seed", "--json"],
      tmpDir,
    );
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);

    const envelope = parseJsonEnvelope(result.stdout);
    const seedPath = join(tmpDir, ".arc", "user", "test-user", ".internal", "compaction-seed.json");
    expect(envelope.compactionSeedWrite).toMatchObject({
      status: "written",
      path: seedPath,
    });
    const seed = JSON.parse(await readFile(seedPath, "utf8")) as CompactionSeedJson;
    const expectedRepoRoot = await realpath(tmpDir);
    expect(seed).toMatchObject({
      schemaVersion: COMPACTION_SEED_SCHEMA_VERSION,
      repoRoot: expectedRepoRoot,
      branch: "feat/foo",
      dirty: false,
      activeWorkUnit: "foo",
      metaPath: ".arc/active/current/meta-foo.md",
      sessionType: "execution",
      taskCursor: {
        section: { id: "1.1", title: "Do seed" },
        leaf: { id: "1.1.a", title: "Write the seed" },
      },
      uncommittedFiles: [],
    });
    expect(seed.head).toMatch(/^[0-9a-f]{40}$/);
    expect(seed.loadSet.manifestVersion).toBe(LOAD_SET_MANIFEST_VERSION);
    const taskList = seed.loadSet.entries.find(entry => entry.readMode.kind === "partial-strategic");
    expect(taskList?.path).toBe(".arc/active/current/tasks-foo.md");
    const lines = (await readFile(join(tmpDir, taskList!.path), "utf8")).split(/\r?\n/u);
    const { section, leaf } = seed.taskCursor!;
    expect({ section: lines[section.lineHint - 1], leaf: lines[leaf.lineHint - 1] }).toEqual({
      section: "### `[ ]` **1.1 Do seed**",
      leaf: leafLine,
    });
  });

  it("emits the lean recover envelope when --recover is requested", async () => {
    await seedBoundWorkUnit(tmpDir, "feat/foo", "foo", taskListFixture("Do recover"), {
      nextTask: "Task 1.1 — Do recover (line ~12)",
      nextAction: "Start Task 1.1",
    });

    const result = await runArc(["status", "--recover", "--json"], tmpDir);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);

    const envelope = parseJsonEnvelope(result.stdout);
    expect(envelope.mode).toBe("recover");
    expect(envelope.user).toBeUndefined();
    expect(envelope.baseDistance).toBeUndefined();
    expect(envelope.baseBranchSync).toBeUndefined();
    expect(envelope.domainRules).toBeUndefined();
    expect(envelope).not.toHaveProperty("recommendedCombinedPrompt");
    expect(envelope.active).toBeUndefined();
    expect(envelope.derivedLocusState?.ok).toBe(true);
    expect(envelope).not.toHaveProperty("locusState");
    expect(envelope.recoveryFrame).toMatchObject({
      ok: true,
      value: {
        kind: "resolved",
        subject: { kind: "work-unit", key: "foo" },
        workflow: "process-task-loop",
        sessionType: "execution",
      },
    });
    expect(envelope.loadSet?.ok).toBe(true);
    expect(envelope.loadSet?.value?.entries.map((entry) => entry.path))
      .toContain(".arc/active/current/meta-foo.md");
    expect(envelope.taskCursor).toMatchObject({ ok: true, value: { status: "found" } });
  });

  it("reopens substantial integration work to an exact task and recovers without stale Candidate authority", async () => {
    const openTasks = singletonTaskListFixture("Repair lifecycle recovery");
    await seedBoundWorkUnit(tmpDir, "feat/foo", "foo", openTasks.replace("`[ ]`", "`[x]`"), {
      workClass: "Heavy",
      priority: "P1",
      lastCompleted: "Task 9.1 — Complete verification",
      nextAction: "Complete integration",
    });
    await writeFile(join(tmpDir, "reviewed.txt"), "attested implementation\n");
    await git(tmpDir, ["add", "reviewed.txt"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "verified fixture"]);
    const integrated = await runArc(["attest", "foo", "--json"], tmpDir);
    expect(integrated.exitCode, integrated.stdout + integrated.stderr).toBe(0);
    // Integrating over its attested Candidate, with substantial work reopened as an open task.
    const candidate = await integrateAttestedWorkUnit(tmpDir, "foo", { identity: "test-user", publicationPending: true });
    await replaceTaskList(tmpDir, "foo", openTasks);

    const ghBin = join(tmpDir, ".git", "arc-test-bin");
    const ghLog = join(ghBin, "gh.log");
    await mkdir(ghBin, { recursive: true });
    const env = await writeGhStub(ghBin, ghLog, true);

    const task = "Task 1.1 — Repair lifecycle recovery";
    const mismatched = await runArc(
      ["reopen", "foo", "--keep-pr", "--task", "Task 1.1 — Invented narrative"],
      tmpDir,
      { env },
    );
    expect(mismatched.exitCode).toBe(1);
    expect(mismatched.stdout + mismatched.stderr).toContain(task);
    expect(await readFile(ghLog, "utf8")).toBe("pr view feat/foo --json state\n");
    await writeFile(ghLog, "");

    const missingTask = await runArc(["reopen", "foo", "--keep-pr"], tmpDir, { env });
    expect(missingTask.exitCode).toBe(1);
    expect(missingTask.stdout + missingTask.stderr).toContain(task);
    expect(await readFile(ghLog, "utf8")).toBe("pr view feat/foo --json state\n");
    await writeFile(ghLog, "");

    const beforeReopen = await storedRecord(tmpDir, "foo", "review/integration-boundary");
    expect(JSON.parse(beforeReopen.content)).toMatchObject({ locus: "publication-pending", ...candidate });
    const reopened = await runArc(["reopen", "foo", "--keep-pr", "--task", task], tmpDir, { env });
    expect(reopened.exitCode, reopened.stdout + reopened.stderr).toBe(0);
    const afterReopen = await storedRecord(tmpDir, "foo", "review/integration-boundary");
    expect(JSON.parse(afterReopen.content)).toMatchObject({ locus: "candidate-review-pending", ...candidate });

    const meta = (await storedRecord(tmpDir, "foo", "work-item/meta")).content;
    expect(meta).toContain("| `Active`");
    expect(meta).toContain("- **Current Workflow:** `process-task-loop`");
    expect(await readFile(ghLog, "utf8")).toBe([
      "pr view feat/foo --json state",
      "pr view feat/foo --json state,isDraft",
      "pr ready feat/foo --undo",
      "",
    ].join("\n"));

    const seeded = await runArc(
      ["status", "--session-init", "--write-compaction-seed", "--json"],
      tmpDir,
      { env },
    );
    expect(seeded.exitCode, seeded.stdout + seeded.stderr).toBe(0);
    const envelope = parseJsonEnvelope(seeded.stdout);
    expect(envelope.derivedLocusState).toMatchObject({ ok: true });
    expect(envelope.active).toMatchObject({
      ok: true,
      value: { currentWorkflow: "process-task-loop", sessionType: "execution" },
    });

    const recovered = await runArc(["status", "--recover", "--json"], tmpDir, { env });
    expect(recovered.exitCode, recovered.stdout + recovered.stderr).toBe(0);
    const recovery = parseJsonEnvelope(recovered.stdout);
    expect(recovery.recoveryFrame).toMatchObject({
      ok: true,
      value: { workflow: "process-task-loop", sessionType: "execution" },
    });
    // The stored task list's cursor, not a Next Task write, carries the reopened task.
    expect(recovery.taskCursor).toMatchObject({
      ok: true,
      value: { status: "found", cursor: { leaf: { id: "1.1", title: "Repair lifecycle recovery" } } },
    });

    const audited = await runArc(["recover", "audit", "--json"], tmpDir, { env });
    expect(audited.exitCode, audited.stdout + audited.stderr).toBe(0);
    expect(parseRecoverAuditReport(audited.stdout).verdict).toMatchObject({
      status: "ready",
      ready: true,
      stopReasons: [],
    });

    await replaceTaskList(tmpDir, "foo", openTasks.replace("`[ ]`", "`[x]`"));

    const closeoutSeeded = await runArc(
      ["status", "--session-init", "--write-compaction-seed", "--json"],
      tmpDir,
      { env },
    );
    expect(closeoutSeeded.exitCode, closeoutSeeded.stdout + closeoutSeeded.stderr).toBe(0);
    const closeout = parseJsonEnvelope(closeoutSeeded.stdout);
    expect(closeout.active).toMatchObject({
      ok: true,
      value: { currentWorkflow: "verify-work-unit", sessionType: "execution" },
    });
    expect(closeout.taskCursor).toEqual({ ok: true, value: { status: "no-open-task" } });
    expect(closeout.loadSet?.value?.entries).toContainEqual({
      path: ".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md",
      readMode: { kind: "full" },
    });
    expect(closeout.loadSet?.value?.entries.map((entry) => entry.path))
      .not.toContain(".arc/active/current/tasks-foo.md");

    const closeoutRecovered = await runArc(["status", "--recover", "--json"], tmpDir, { env });
    expect(closeoutRecovered.exitCode, closeoutRecovered.stdout + closeoutRecovered.stderr).toBe(0);
    expect(parseJsonEnvelope(closeoutRecovered.stdout).recoveryFrame).toMatchObject({
      ok: true,
      value: { workflow: "verify-work-unit", sessionType: "execution" },
    });

    const closeoutAudit = await runArc(["recover", "audit", "--json"], tmpDir, { env });
    expect(closeoutAudit.exitCode, closeoutAudit.stdout + closeoutAudit.stderr).toBe(0);
    expect(parseRecoverAuditReport(closeoutAudit.stdout).verdict).toMatchObject({
      status: "ready",
      ready: true,
      stopReasons: [],
      taskCursor: null,
    });

    // The reopen kept the attested Candidate; with its subject unchanged, attestation resumes it at review.
    const attested = await runArc(["attest", "foo", "--json"], tmpDir, { env });
    expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
    expect(parseJsonEnvelope(attested.stdout)).toMatchObject({
      status: "unchanged",
      locus: { locus: "candidate-review-pending" },
    });

    const prepublication = await runArc(["status", "--session-init", "--json"], tmpDir, { env });
    expect(prepublication.exitCode, prepublication.stdout + prepublication.stderr).toBe(0);
    expect(parseJsonEnvelope(prepublication.stdout).active).toMatchObject({
      ok: true,
      value: { currentWorkflow: "prepare-work-unit", sessionType: "prepublication" },
    });
  });

  it("refuses ordinary reopen for a bound delivery before host or lifecycle mutation", async () => {
    await seedBoundWorkUnit(tmpDir, "feat/foo", "foo", boundDeliveryTasks, boundDeliveryMeta);
    const before = await storedRecord(tmpDir, "foo", "work-item/meta");

    await reopenBoundDelivery(tmpDir, "Ordinary reopen cannot withdraw a coherently bound delivery");

    expect(await storedRecord(tmpDir, "foo", "work-item/meta")).toEqual(before);
  });

  it("resumes an open published correction without leaving integration", async () => {
    const closedTasks = [
      "# Task List: Foo",
      "",
      "## **Phase 1:** Work",
      "",
      "### `[x]` **1.1 Complete initial work**",
      "",
    ].join("\n");
    await seedBoundWorkUnit(tmpDir, "feat/foo", "foo", closedTasks, { nextAction: "Complete integration" });
    await writeFile(join(tmpDir, "reviewed.txt"), "attested implementation\n");
    await git(tmpDir, ["add", "reviewed.txt"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "verified fixture"]);

    const attested = await runArc(["attest", "foo", "--json"], tmpDir);
    expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
    await integrateAttestedWorkUnit(tmpDir, "foo", { identity: "test-user", publicationPending: true });

    const seeded = await runArc(
      ["status", "--session-init", "--write-compaction-seed", "--json"],
      tmpDir,
    );
    expect(seeded.exitCode, seeded.stdout + seeded.stderr).toBe(0);
    expect(parseJsonEnvelope(seeded.stdout)).toMatchObject({
      active: {
        ok: true,
        value: { sessionType: "integration", currentWorkflow: "integrate-work-unit" },
      },
      compactionSeedWrite: { status: "written" },
    });

    const beforeCorrection = await storedRecord(tmpDir, "foo", "review/integration-boundary");
    expect(JSON.parse(beforeCorrection.content)).toHaveProperty("locus", "publication-pending");
    await replaceTaskList(tmpDir, "foo", `${closedTasks}\n### \`[ ]\` **1.2 Correct published behavior**\n`);

    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    const envelope = parseJsonEnvelope(result.stdout);
    expect(envelope.active).toMatchObject({
      ok: true,
      value: {
        resolution: "single",
        sessionType: "integration",
        currentWorkflow: "process-task-loop",
      },
    });
    expect(envelope.taskCursor).toMatchObject({
      ok: true,
      value: {
        status: "found",
        cursor: {
          section: { id: "1.2", title: "Correct published behavior" },
          leaf: { id: "1.2", title: "Correct published behavior" },
        },
      },
    });
    expect(envelope.loadSet?.value?.entries).toEqual(expect.arrayContaining([
      {
        path: ".arc/active/current/tasks-foo.md",
        readMode: { kind: "partial-strategic" },
      },
      {
        path: ".arc/system/workflows/arc/process-task-loop.md",
        readMode: { kind: "full" },
      },
    ]));
    expect(envelope.loadSet?.value?.entries.map((entry) => entry.path))
      .not.toContain(".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md");

    const audited = await runArc(["recover", "audit", "--json"], tmpDir);
    expect(audited.exitCode, audited.stdout + audited.stderr).toBe(0);
    expect(parseRecoverAuditReport(audited.stdout).verdict).toMatchObject({
      status: "ready",
      ready: true,
      stopReasons: [],
      taskCursor: {
        match: true,
        actual: { status: "found", cursor: { leaf: { id: "1.2" } } },
      },
    });
  });

  it("projects integration verification while Candidate applicability awaits authority", async () => {
    await seedBoundWorkUnit(tmpDir, "feat/foo", "foo", [
      "# Task List: Foo",
      "",
      "## **Phase 1:** Work",
      "",
      "### `[x]` **1.1 Complete recovery**",
      "",
    ].join("\n"), { nextAction: "Complete integration" });
    await writeFile(join(tmpDir, "reviewed.txt"), "attested implementation\n");
    await git(tmpDir, ["add", "reviewed.txt"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "integrating fixture"]);

    const attested = await runArc(["attest", "foo", "--json"], tmpDir);
    expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
    const candidateBoundary = await integrateAttestedWorkUnit(tmpDir, "foo", {
      identity: "test-user",
      publicationPending: true,
    });

    const replay = await runArc(["publish", "foo", "--json"], tmpDir);
    expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
    expect(JSON.parse(replay.stdout)).toMatchObject({
      status: "unchanged", boundary: { locus: "publication-pending", ...candidateBoundary },
    });

    await writeFile(join(tmpDir, "reviewed.txt"), "changed after publication\n");
    await git(tmpDir, ["add", "reviewed.txt"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "change candidate subject"]);

    const seeded = await runArc(
      ["status", "--session-init", "--write-compaction-seed", "--json"],
      tmpDir,
    );
    expect(seeded.exitCode, seeded.stdout + seeded.stderr).toBe(0);
    const session = parseJsonEnvelope(seeded.stdout);
    expect(session.active).toMatchObject({
      ok: true,
      value: {
        resolution: "single",
        sessionType: "integration",
        currentWorkflow: "verify-work-unit",
        integrationBoundary: {
          candidateId: candidateBoundary.candidateId,
          candidateSubjectDigest: candidateBoundary.candidateSubjectDigest,
          locus: "publication-pending",
        },
      },
    });
    expect(session.compactionSeedWrite).toMatchObject({ status: "written" });

    const result = await runArc(["status", "--recover", "--json"], tmpDir);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);

    const envelope = parseJsonEnvelope(result.stdout);
    expect(envelope.recoveryFrame).toMatchObject({
      ok: true,
      value: { kind: "resolved", workflow: "verify-work-unit", sessionType: "integration" },
    });
    expect(envelope.taskCursor).toEqual({ ok: true, value: { status: "no-open-task" } });
    expect(envelope.loadSet?.value?.entries).toContainEqual({
      path: ".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md",
      readMode: { kind: "full" },
    });
    expect(envelope.loadSet?.value?.entries.map((entry) => entry.path))
      .not.toContain(".arc/active/current/tasks-foo.md");

    const audited = await runArc(["recover", "audit", "--json"], tmpDir);
    expect(audited.exitCode, audited.stdout + audited.stderr).toBe(0);
    expect(parseRecoverAuditReport(audited.stdout).verdict).toMatchObject({
      status: "ready",
      ready: true,
      stopReasons: [],
      taskCursor: null,
    });
  });

  it("audits the compaction seed against fresh recovery state", async () => {
    await seedBoundWorkUnit(tmpDir, "feat/foo", "foo", taskListFixture("Do audit"), {
      nextTask: "stale meta pointer ignored by recovery",
      nextAction: "Start Task 1.1",
    });

    const seedResult = await runArc(
      ["status", "--session-init", "--write-compaction-seed", "--json"],
      tmpDir,
    );
    expect(seedResult.exitCode, seedResult.stdout + seedResult.stderr).toBe(0);

    const auditResult = await runArc(["recover", "audit", "--json"], tmpDir);
    expect(auditResult.exitCode, auditResult.stdout + auditResult.stderr).toBe(0);

    const report = parseRecoverAuditReport(auditResult.stdout);
    expect(report.mode).toBe("recover-audit");
    expect(report.seedPath).toContain(
      join(".arc", "user", "test-user", ".internal", "compaction-seed.json"),
    );
    expect(report.verdict).toMatchObject({
      status: "ready",
      ready: true,
      stopReasons: [],
      taskCursor: {
        match: true,
        actual: expect.objectContaining({ status: "found" }),
      },
    });
  });

  it("reports unreadable compaction seeds distinctly from missing seeds", async () => {
    await mkdir(
      join(tmpDir, ".arc", "user", "test-user", ".internal", "compaction-seed.json"),
      { recursive: true },
    );

    const auditResult = await runArc(["recover", "audit", "--json"], tmpDir);
    expect(auditResult.exitCode).toBe(0);

    const report = parseRecoverAuditReport(auditResult.stdout);
    expect(report.verdict).toMatchObject({
      status: "stop",
      ready: false,
      stopReasons: [
        {
          kind: "seed-unreadable",
        },
      ],
    });
  });

  it.each([
    ["--session-init", "--session-handoff"],
    ["--user", "--session-init"],
    ["--recover", "--session-init"],
    ["--write-compaction-seed", "--session-handoff"],
  ].flatMap(flags => [flags, [...flags].reverse()]).map(flags => ({ flags })))(
    "rejects incompatible status options before handler dispatch: $flags",
    async ({ flags }) => {
      const result = await runArc(["status", ...flags, "--json"], tmpDir);
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("cannot be used with option");
      for (const flag of flags) expect(result.stderr).toContain(flag);
    },
  );

  it("emits sessionType=null when resolution=none + branch does not match plan-pattern (orphan)", async () => {
    // Default branch from `git init` does not match `plan/<name>` —
    // no candidate, no planning branch → null per the orphan-fallback rule.
    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode).toBe(0);

    const envelope = parseJsonEnvelope(result.stdout);
    expect(envelope.mode).toBe("session-init");
    expect(envelope.active.ok).toBe(true);
    expect(envelope.active.value?.resolution).toBe("none");
    expect(envelope.active.value?.sessionType).toBeNull();
  });

  it("surfaces a record-less remote branch as session-init cleanup residue", async () => {
    const bareDir = await mkdtemp(join(tmpdir(), "arc-session-init-residue-origin-"));
    try {
      await execFileAsync("git", ["init", "--bare", "--initial-branch=main", bareDir]);
      await execFileAsync("git", ["config", "gc.auto", "0"], { cwd: bareDir });
      await execFileAsync("git", ["remote", "add", "origin", bareDir], { cwd: tmpDir });
      await execFileAsync("git", ["add", "-A"], { cwd: tmpDir });
      await execFileAsync(
        "git",
        ["-c", "core.hooksPath=/dev/null", "commit", "-m", "install ARC"],
        { cwd: tmpDir },
      );
      await execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: tmpDir });
      await execFileAsync("git", ["switch", "-c", "chore/merged-residue"], { cwd: tmpDir });
      await execFileAsync("git", ["push", "-u", "origin", "chore/merged-residue"], { cwd: tmpDir });
      await execFileAsync("git", ["switch", "main"], { cwd: tmpDir });

      const result = await runArc(["status", "--session-init", "--json"], tmpDir);
      expect(result.exitCode).toBe(0);

      const envelope = parseJsonEnvelope(result.stdout);
      expect(envelope.errandState).toMatchObject({
        ok: true,
        value: {
          residue: [
            {
              branch: "chore/merged-residue",
              slug: "merged-residue",
              reason: "no-record-or-meta",
            },
          ],
        },
      });
    } finally {
      await removeGitBackedDir(bareDir);
    }
  });

  it("emits sessionType=execution for a single-WU + Start-Task fixture", async () => {
    await seedBoundWorkUnit(tmpDir, "technical/foo", "foo", singletonTaskListFixture("Write unit tests"), {
      nextAction: "Start Task 4.2 — write unit tests",
    });

    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode).toBe(0);

    const envelope = parseJsonEnvelope(result.stdout);
    expect(envelope.active.ok).toBe(true);
    expect(envelope.active.value?.resolution).toBe("single");
    expect(envelope.active.value?.sessionType).toBe("execution");
  });

  it("keeps sessionType=execution when Active narration begins with integrate-work-unit", async () => {
    await seedBoundWorkUnit(tmpDir, "technical/foo", "foo", singletonTaskListFixture("Write unit tests"), {
      nextAction: "integrate-design-unit Step 7 — push and create PR",
    });

    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode).toBe(0);

    const envelope = parseJsonEnvelope(result.stdout);
    expect(envelope.active.ok).toBe(true);
    expect(envelope.active.value?.resolution).toBe("single");
    expect(envelope.active.value?.sessionType).toBe("execution");
  });

  it("carries the typed Candidate resume locus through session initialization", async () => {
    await seedBoundWorkUnit(tmpDir, "technical/foo", "foo",
      taskListFixture("Complete verification").replace("`[ ]`", "`[x]`"), { nextAction: "archive-design-unit Step 1" });
    await writeFile(join(tmpDir, "reviewed.txt"), "attested implementation\n");
    await git(tmpDir, ["add", "reviewed.txt"]);
    const attested = await runArc(["attest", "foo", "--json"], tmpDir);
    expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
    const candidateId = (JSON.parse(attested.stdout) as { locus: { candidateId: string } }).locus.candidateId;

    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode).toBe(0);
    const envelope = parseJsonEnvelope(result.stdout);
    expect(envelope.active.value?.sessionType).toBe("prepublication");
    expect(envelope.active.value?.currentWorkflow).toBe("prepare-work-unit");
    expect(envelope.active.value?.integrationBoundary).toMatchObject({
      candidateId,
      locus: "candidate-review-pending",
      nextAction: {
        kind: "run-self-review",
        command: "arc review pre-publication foo",
      },
    });
  });

  it("writes a compaction seed for a large Candidate within the hook deadline using batched reads", async () => {
    // A .cmd wrapper imposes cmd.exe's smaller argv limit on the 400-file reads. Native Git tracing does not.
    const trace = await createGitTraceHarness({ nativeTrace: process.platform === "win32" });
    try {
      await seedBoundWorkUnit(tmpDir, "technical/large-candidate", "large-candidate",
        singletonTaskListFixture("Complete verification").replace("`[ ]`", "`[x]`"),
        { nextAction: "archive-design-unit Step 1" });
      const fixtureDir = join(tmpDir, "large-candidate");
      await mkdir(fixtureDir, { recursive: true });
      await Promise.all(Array.from({ length: 400 }, async (_unused, index) => {
        const name = `${String(index).padStart(4, "0")}.txt`;
        await writeFile(join(fixtureDir, name), `candidate entry ${String(index)}\n`);
      }));
      await git(tmpDir, ["add", "-A"]);
      const attested = await runArc(["attest", "large-candidate", "--json"], tmpDir, { timeout: 29_000 });
      expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
      await git(tmpDir, ["commit", "-m", "integrate large candidate fixture"]);
      await integrateAttestedWorkUnit(tmpDir, "large-candidate", {
        identity: "test-user",
        publicationPending: true,
      });

      const result = await runArc(
        ["status", "--session-init", "--write-compaction-seed", "--json"],
        tmpDir,
        { timeout: 29_000, env: trace.env },
      );

      expect(result.timedOut).toBeUndefined();
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      const envelope = parseJsonEnvelope(result.stdout);
      expect(envelope.compactionSeedWrite, JSON.stringify(envelope))
        .toMatchObject({ status: "written" });
      const commands = (await readGitTrace(trace)).filter(inCodeRepository);
      const argsFor = (fields: string[]): string[] => fields.slice(1);
      const candidateLookups = commands.filter((fields) => {
        const args = argsFor(fields);
        return args[0] === "--no-lazy-fetch" && (
          args.includes("ls-files") && args.includes("--stage")
          || args.includes("ls-tree") && args.some((arg) => arg.includes("%(objectmode)"))
        );
      });
      const candidateBatchChecks = commands.filter((fields) => {
        const args = argsFor(fields);
        return args[0] === "--no-lazy-fetch"
          && args.includes("cat-file")
          && args.some((arg) => arg.startsWith("--batch-check=%(objectname)"));
      });
      const candidateContentBatches = commands.filter((fields) => {
        const args = argsFor(fields);
        return args[0] === "--no-lazy-fetch"
          && args.includes("cat-file")
          && args.includes("--batch");
      });
      const traceDiagnostic = JSON.stringify({ locus: envelope.derivedLocusState, commands: commands.filter(fields =>
        fields.some(field => ["ls-files", "ls-tree", "cat-file"].includes(field))
      ) });
      expect(candidateLookups, traceDiagnostic).toHaveLength(2);
      expect(candidateBatchChecks, traceDiagnostic).toHaveLength(2);
      expect(candidateContentBatches, traceDiagnostic).toHaveLength(2);
    } finally {
      await cleanupTempDir(trace.binDir);
    }
  }, 90_000);
});

describe("session-init E2E — request-scoped remote acquisition", () => {
  it("uses one all-heads generation and one local availability batch without code-ref mutation", async () => {
    const repo = await copyInitializedRepository();
    const bareDir = await mkdtemp(join(tmpdir(), "arc-session-init-generation-origin-"));
    const trace = await createGitTraceHarness();
    try {
      await execFileAsync("git", ["init", "--bare", "--initial-branch=main", bareDir]);
      await git(repo, ["remote", "add", "origin", bareDir]);
      await git(repo, ["add", "-A"]);
      await git(repo, ["commit", "-m", "install ARC"]);
      await git(repo, ["push", "-u", "origin", "main"]);
      const mainOid = await git(repo, ["rev-parse", "HEAD"]);

      await git(repo, ["switch", "-c", "feat/remote-generation"]);
      await writeFile(join(repo, "remote-generation.txt"), "remote generation\n");
      await git(repo, ["add", "remote-generation.txt"]);
      await git(repo, ["commit", "-m", "remote generation"]);
      const topicOid = await git(repo, ["rev-parse", "HEAD"]);
      await git(repo, ["push", "origin", "HEAD:feat/remote-generation"]);
      await git(repo, ["push", "origin", "HEAD:feat/remote-generation-alias"]);
      await git(repo, ["switch", "main"]);
      await seedBoundWorkUnit(repo, "feat/remote-boundary", "remote-boundary", undefined, {
        nextAction: "Continue execution",
      });

      // Execa resolves the same Windows .cmd wrapper used by the CLI; execFile bypasses it for git.exe.
      await expect(execa("git", ["fetch", "origin", "main"], {
        cwd: repo,
        env: { ...process.env, ...trace.env, ARC_GIT_TRACE_REJECT_CODE_WRITES: "1" },
      })).rejects.toMatchObject({ exitCode: 97 });
      await writeFile(trace.logPath, "", "utf8");

      const result = await runArc(["status", "--session-init", "--json"], repo, {
        env: { ...trace.env, ARC_GIT_TRACE_REJECT_CODE_WRITES: "1" },
      });
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      const envelope = parseJsonEnvelope(result.stdout);
      expect(envelope.active.value?.resolution).toBe("single");
      expect(envelope.userReferenceReconcile).toMatchObject({
        ok: true,
        value: { authority: { remoteEvidence: expect.stringMatching(/^(exact|not-applicable)$/u) } },
      });

      const commands = await readGitTrace(trace);
      const argsFor = (fields: string[]): string[] => fields.slice(1);
      const allHeadsReads = commands.filter((fields) =>
        argsFor(fields).join(" ") === "ls-remote --heads origin"
      );
      const availabilityBatches = commands.filter((fields) => {
        const args = argsFor(fields);
        return args.includes("cat-file") && args.includes("--batch-check");
      });
      expect(allHeadsReads).toHaveLength(1);
      expect(availabilityBatches).toHaveLength(1);
      expect(commands.filter((fields) => argsFor(fields).join(" ").includes("refs/notes/"))).toEqual([]);
      const batchOids = (await readFile(trace.batchInputPath, "utf8")).trim().split("\n").sort();
      expect(batchOids).toEqual([mainOid, topicOid].sort());

      // Reading the state version retains the store's manifest under a token ref in the store's own Git directory.
      const codeRepositoryMutations = commands.filter((fields) => inCodeRepository(fields)
        && argsFor(fields).some((arg) => ["fetch", "prune", "update-ref", "symbolic-ref"].includes(arg)));
      expect(codeRepositoryMutations).toEqual([]);

      const handoff = await runArc(["status", "--session-handoff", "--json"], repo);
      expect(handoff.exitCode, handoff.stdout + handoff.stderr).toBe(0);
      expect(JSON.parse(handoff.stdout)).toMatchObject({ user: { ok: true, value: null } });
    } finally {
      await Promise.all([
        cleanupTempDir(repo),
        removeGitBackedDir(bareDir),
        cleanupTempDir(trace.binDir),
      ]);
    }
  });

  it("isolates an unreachable all-heads read while preserving local orientation", async () => {
    const repo = await copyInitializedRepository();
    const bareDir = await mkdtemp(join(tmpdir(), "arc-session-init-unreachable-origin-"));
    const trace = await createGitTraceHarness();
    try {
      await execFileAsync("git", ["init", "--bare", "--initial-branch=main", bareDir]);
      await git(repo, ["remote", "add", "origin", bareDir]);
      await git(repo, ["add", "-A"]);
      await git(repo, ["commit", "-m", "install ARC"]);
      await git(repo, ["push", "-u", "origin", "main"]);

      const result = await runArc(["status", "--session-init", "--json"], repo, {
        env: { ...trace.env, ARC_GIT_TRACE_FAIL: "remote" },
      });
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      const envelope = parseJsonEnvelope(result.stdout);
      expect(envelope.active).toMatchObject({ ok: true, value: { resolution: "none" } });
      expect(envelope.derivedLocusState).toMatchObject({ ok: true });
      expect(envelope).toMatchObject({
        worktree: {
          ok: true,
          value: { state: "remote-unavailable", remoteEvidence: "unreachable", failureReason: "network" },
        },
        baseDistance: {
          ok: true,
          value: { remoteEvidence: "unreachable", failureReason: "network" },
        },
        baseBranchSync: {
          ok: true,
          value: { remoteEvidence: "unreachable", failureReason: "network" },
        },
        // The store offers materialization from its records, without reading the remote.
        materializableWorkUnits: {
          ok: true,
          value: { remoteEvidence: "not-applicable" },
        },
      });
      const commands = await readGitTrace(trace);
      expect(commands.filter((fields) =>
        fields.slice(1).join(" ") === "ls-remote --heads origin"
      )).toHaveLength(1);
    } finally {
      await Promise.all([
        cleanupTempDir(repo),
        removeGitBackedDir(bareDir),
        cleanupTempDir(trace.binDir),
      ]);
    }
  });

  it("isolates a failed local availability prerequisite from the store's materialization offer", async () => {
    const repo = await copyInitializedRepository();
    const bareDir = await mkdtemp(join(tmpdir(), "arc-session-init-local-probe-origin-"));
    const trace = await createGitTraceHarness();
    try {
      await execFileAsync("git", ["init", "--bare", "--initial-branch=main", bareDir]);
      await git(repo, ["remote", "add", "origin", bareDir]);
      await git(repo, ["add", "-A"]);
      await git(repo, ["commit", "-m", "install ARC"]);
      await git(repo, ["push", "-u", "origin", "main"]);

      const result = await runArc(["status", "--session-init", "--json"], repo, {
        env: { ...trace.env, ARC_GIT_TRACE_FAIL: "batch" },
      });
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      const envelope = parseJsonEnvelope(result.stdout);
      expect(envelope.active).toMatchObject({ ok: true, value: { resolution: "none" } });
      expect(envelope.derivedLocusState).toMatchObject({ ok: true });
      for (const slot of ["worktree", "baseDistance", "baseBranchSync"] as const) {
        expect(envelope[slot]).toMatchObject({ ok: false, error: { kind: "runtime" } });
      }
      expect(envelope.materializableWorkUnits).toEqual({
        ok: true,
        value: {
          candidates: [],
          remoteEvidence: "not-applicable",
          pendingBranchCount: 0,
          refreshRemedy: null,
          warnings: [],
        },
      });
      const commands = await readGitTrace(trace);
      expect(commands.filter((fields) => {
        const args = fields.slice(1);
        return args.includes("cat-file") && args.includes("--batch-check");
      })).toHaveLength(1);
    } finally {
      await Promise.all([
        cleanupTempDir(repo),
        removeGitBackedDir(bareDir),
        cleanupTempDir(trace.binDir),
      ]);
    }
  });

  it("keeps the store's materialization offer while shallow graph slots fail locally", async () => {
    const repo = await copyInitializedRepository();
    const bareDir = await mkdtemp(join(tmpdir(), "arc-session-init-shallow-origin-"));
    const trace = await createGitTraceHarness();
    try {
      await execFileAsync("git", ["init", "--bare", "--initial-branch=main", bareDir]);
      await git(repo, ["remote", "add", "origin", bareDir]);
      await git(repo, ["add", "-A"]);
      await git(repo, ["commit", "-m", "install ARC"]);
      await git(repo, ["push", "-u", "origin", "main"]);

      await git(repo, ["switch", "-c", "publisher"]);
      await writeFile(join(repo, "remote-main.txt"), "remote main\n");
      await git(repo, ["add", "remote-main.txt"]);
      await git(repo, ["commit", "-m", "advance remote main"]);
      await git(repo, ["push", "origin", "HEAD:main"]);
      await git(repo, ["switch", "main"]);
      await git(repo, ["branch", "-D", "publisher"]);

      const result = await runArc(["status", "--session-init", "--json"], repo, {
        env: { ...trace.env, ARC_GIT_TRACE_HISTORY: "shallow" },
      });
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      const envelope = parseJsonEnvelope(result.stdout);
      for (const slot of ["worktree", "baseDistance", "baseBranchSync"] as const) {
        expect(envelope[slot]).toMatchObject({ ok: false, error: { kind: "runtime" } });
      }
      expect(envelope.materializableWorkUnits).toMatchObject({
        ok: true,
        value: { candidates: [], remoteEvidence: "not-applicable", pendingBranchCount: 0 },
      });
      expect(envelope.active).toMatchObject({ ok: true, value: { resolution: "none" } });
    } finally {
      await Promise.all([
        cleanupTempDir(repo),
        removeGitBackedDir(bareDir),
        cleanupTempDir(trace.binDir),
      ]);
    }
  });
});

describe("session-init E2E — current detached husk advisory", () => {
  let repo: string;
  let worktreeParent: string;

  beforeEach(async () => {
    repo = await copyInitializedRepository();
    worktreeParent = await mkdtemp(join(tmpdir(), "arc-session-init-husk-wt-"));
    await git(repo, ["add", "-A"]);
    await git(repo, ["commit", "-m", "chore: initialize ARC"]);
  });

  afterEach(async () => {
    await cleanupTempDir(repo);
    await cleanupTempDir(worktreeParent);
  });

  it("refuses an unstamped-authority husk and accepts complete evidence after repair", async () => {
    const canonical = join(worktreeParent, "canonical");
    const ordinary = join(worktreeParent, "ordinary");
    await git(repo, ["branch", "feat/shipped-widget"]);
    await git(repo, ["branch", "feat/ordinary-detached"]);
    await git(repo, ["worktree", "add", canonical, "feat/shipped-widget"]);
    await git(repo, ["worktree", "add", ordinary, "feat/ordinary-detached"]);
    await git(canonical, ["switch", "--detach"]);
    await git(ordinary, ["switch", "--detach"]);

    const head = await git(canonical, ["rev-parse", "HEAD"]);
    // The husk of a shipped work unit, stamped with its identity as teardown stamps one.
    const { meta } = await seedWorkUnit(repo, "shipped-widget", {
      identity: "test-user",
      meta: { state: "Shipped", owner: "test-user", branch: "feat/shipped-widget", currentWorkflow: null,
        completed: "2026-07-14", prUrl: "https://example.test/pull/1" },
      placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q3") },
      branch: "feat/shipped-widget",
    });
    const subject = seededWorkUnitSubject(meta);
    const markerDir = join(canonical, ".arc", "system", ".internal");
    await mkdir(markerDir, { recursive: true });
    await writeFile(join(markerDir, "worktree-marker.json"), JSON.stringify({
      spawnedByArc: true,
      wuName: "shipped-widget",
      createdFor: subject,
      spawningIdentity: "test-user",
      createdAt: "2026-07-14T00:00:00.000Z",
      husk: {
        sha: head,
        at: "2026-07-14T01:00:00.000Z",
        subject,
        branch: "feat/shipped-widget",
      },
    }));

    const canonicalResult = await runArc(["status", "--session-init", "--json"], canonical);
    const ordinaryResult = await runArc(["status", "--session-init", "--json"], ordinary);
    expect(canonicalResult.exitCode, canonicalResult.stdout + canonicalResult.stderr).toBe(0);
    expect(ordinaryResult.exitCode, ordinaryResult.stdout + ordinaryResult.stderr).toBe(0);

    const canonicalEnvelope = parseJsonEnvelope(canonicalResult.stdout);
    const ordinaryEnvelope = parseJsonEnvelope(ordinaryResult.stdout);
    expect(canonicalEnvelope.currentHusk).toEqual({ ok: true, value: null });
    expect(ordinaryEnvelope.currentHusk).toEqual({ ok: true, value: null });

    await writeFile(join(markerDir, "worktree-marker.json"), JSON.stringify({
      spawnedByArc: true,
      wuName: "shipped-widget",
      createdFor: subject,
      spawningIdentity: "test-user",
      createdAt: "2026-07-14T00:00:00.000Z",
      husk: {
        sha: head,
        at: "2026-07-14T01:00:00.000Z",
        subject,
        branch: "feat/shipped-widget",
        authorization: "discard-confirmed",
        remoteRef: null,
        evidence: {
          kind: "receipt",
          receiptId: `sha256:${"1".repeat(64)}`,
          transition: "abandon",
          expectedLifecycle: "nonexistent",
          resultDigest: `sha256:${"2".repeat(64)}`,
        },
      },
    }));

    const untrustedResult = await runArc(["status", "--session-init", "--json"], canonical);
    expect(untrustedResult.exitCode).toBe(0);
    expect(parseJsonEnvelope(untrustedResult.stdout).currentHusk).toEqual({
      ok: true,
      value: {
        worktreePath: await realpath(canonical),
        subject,
        branch: "feat/shipped-widget",
        stamp: { kind: "manual-only", reason: "unknown-evidence" },
      },
    });
  });
});

describe("session-init E2E — deferred rename move advisory", () => {
  let repo: string;
  let worktreeParent: string;

  beforeEach(async () => {
    repo = await copyInitializedRepository();
    worktreeParent = await mkdtemp(join(tmpdir(), "arc-session-init-rename-wt-"));
    await git(repo, ["add", "-A"]);
    await git(repo, ["commit", "-m", "chore: initialize ARC"]);
  });

  afterEach(async () => {
    await cleanupTempDir(repo);
    await cleanupTempDir(worktreeParent);
  });

  it("emits exact outside-worktree argv at the primary checkout only while stamped registration facts match", async () => {
    const from = join(worktreeParent, "project.old-name");
    const to = join(worktreeParent, "project.new-name");
    // the design unit's record names the checkout's marker, so session start has the authority to offer the move
    const { meta } = await seedWorkUnit(repo, "new-name", { identity: "test-user", branch: "plan/new-name",
      meta: { state: "Planning", owner: "test-user", branch: "plan/new-name", currentWorkflow: "draft-design" } });
    const subject = seededWorkUnitSubject(meta), uid = subject.uid;
    await git(repo, ["branch", "plan/new-name"]);
    await git(repo, ["worktree", "add", from, "plan/new-name"]);
    const canonicalFrom = await realpath(from);
    const head = await git(from, ["rev-parse", "HEAD"]);
    const markerDir = join(from, ".arc", "system", ".internal");
    await mkdir(markerDir, { recursive: true });
    const markerBytes = Buffer.from(JSON.stringify({
      spawnedByArc: true,
      wuName: "new-name",
      createdFor: subject,
      spawningIdentity: "test-user",
      createdAt: "2026-07-23T00:00:00.000Z",
      renameMovePending: {
        oldSlug: "old-name",
        newSlug: "new-name",
        branch: "plan/new-name",
        head,
        from: canonicalFrom,
        to,
      },
    }));
    await writeFile(join(markerDir, "worktree-marker.json"), markerBytes);
    const generation = digestBytes(markerBytes);
    const replay = `arc rename '${uid}' 'new-name' --settle-move ${generation}`;
    const linked = await runArc(["status", "--session-init", "--json"], from);
    expect(linked.exitCode, linked.stdout + linked.stderr).toBe(0);
    expect(parseJsonEnvelope(linked.stdout).sweep).toBeUndefined();

    const result = await runArc(["status", "--session-init", "--json"], repo);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    expect(parseJsonEnvelope(result.stdout).sweep?.value?.renameMoves).toEqual([{
      oldSlug: "old-name",
      newSlug: "new-name",
      branch: "plan/new-name",
      head,
      from: canonicalFrom,
      to,
      remedy: {
        argv: ["git", "worktree", "move", "-f", "-f", canonicalFrom, to],
        text: `Run git worktree move -f -f '${canonicalFrom}' '${to}' from outside the checkout, then run ${replay} in '${to}' to settle the move.`,
      },
      actions: [{
        argv: ["git", "worktree", "move", "-f", "-f", canonicalFrom, to],
        text: `git worktree move -f -f '${canonicalFrom}' '${to}'`,
      }, {
        argv: ["arc", "rename", uid, "new-name", "--settle-move", generation],
        text: replay,
      }],
    }]);
  });
});

describe("session-init E2E — base-ref pull recommendation under session.init_pull.base", () => {
  let tmpDir: string;
  let bareDir: string;

  /**
   * Stand up a state where the local base ref (`main`) is one commit behind
   * `origin/main` while HEAD sits on a feature branch — the silently-stale
   * local base the `baseBranchSync` slot detects. Pushes two commits to a bare
   * remote, then rewinds local `main` one commit behind the pushed tip.
   */
  async function setupStaleLocalBase(repo: string): Promise<void> {
    const git = (args: string[]): Promise<unknown> => execFileAsync("git", args, { cwd: repo });
    await git(["add", "-A"]);
    await git(["commit", "--no-verify", "-m", "init"]);
    bareDir = await mkdtemp(join(tmpdir(), "arc-e2e-remote-"));
    await execFileAsync("git", ["init", "--bare", "-b", "main", bareDir]);
    await execFileAsync("git", ["config", "gc.auto", "0"], { cwd: bareDir });
    await git(["remote", "add", "origin", bareDir]);
    await git(["push", "-u", "origin", "main"]);
    // Advance origin/main one commit beyond where local main will sit.
    await writeFile(join(repo, "ahead.txt"), "remote-only\n");
    await git(["add", "-A"]);
    await git(["commit", "--no-verify", "-m", "advance base"]);
    await git(["push", "origin", "main"]);
    // Move onto a feature branch, then rewind local main one commit behind
    // origin/main — local base is now stale while HEAD is elsewhere.
    await git(["checkout", "-b", "feat/x"]);
    await git(["branch", "-f", "main", "HEAD~1"]);
  }

  async function setBasePolicy(repo: string, value: string): Promise<void> {
    const cfgPath = join(repo, ".arc", "system", "arc-config.yml");
    const content = await readFile(cfgPath, "utf8");
    const next = content.replace(/^session\.init_pull\.base:.*$/mu, `session.init_pull.base: ${value}`);
    await writeFile(cfgPath, next);
    // Commit the config edit so the working tree stays clean for the worktree
    // channel, which still gates on dirtiness.
    await execFileAsync("git", ["commit", "--no-verify", "-am", `set base policy ${value}`], { cwd: repo });
  }

  beforeEach(async () => {
    tmpDir = await copyInitializedRepository();
    await setupStaleLocalBase(tmpDir);
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
    if (bareDir) await removeGitBackedDir(bareDir);
  });

  it("detects the behind local base as remote-ahead", async () => {
    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout.trim()) as SessionInitEnvelope;
    expect(envelope.baseBranchSync?.ok).toBe(true);
    expect(envelope.baseBranchSync?.value?.state).toBe("remote-ahead");
    expect(envelope.baseBranchSync?.value?.behind).toBe(1);
    expect(envelope.baseBranchSync?.value?.base).toBe("main");
  });

  it("recommends `pull` under `always`", async () => {
    await setBasePolicy(tmpDir, "always");
    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout.trim()) as SessionInitEnvelope;
    expect(envelope.baseBranchSync?.value?.recommendedAction).toBe("pull");
  });

  it("recommends `prompt` under `prompt` (default)", async () => {
    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout.trim()) as SessionInitEnvelope;
    expect(envelope.baseBranchSync?.value?.recommendedAction).toBe("prompt");
    expect(envelope.baseBranchSync?.value?.recommendedPromptText).toContain("Fast-forward base?");
  });

  it("recommends `surface` (advisory only) under `manual`", async () => {
    await setBasePolicy(tmpDir, "manual");
    const result = await runArc(["status", "--session-init", "--json"], tmpDir);
    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout.trim()) as SessionInitEnvelope;
    expect(envelope.baseBranchSync?.value?.recommendedAction).toBe("surface");
  });
});

describe("session-init E2E — shared advisory base drift", () => {
  let repo: string;
  let publisher: string;
  let remote: string;

  beforeEach(async () => {
    repo = await copyInitializedRepository();
    publisher = await mkdtemp(join(tmpdir(), "arc-session-drift-publisher-"));
    remote = await mkdtemp(join(tmpdir(), "arc-session-drift-remote-"));
    await git(repo, ["add", "-A"]);
    await git(repo, ["commit", "--no-verify", "-m", "init"]);
    await execFileAsync("git", ["init", "--bare", "-b", "main", remote]);
    await git(repo, ["remote", "add", "origin", remote]);
    await git(repo, ["push", "-u", "origin", "main"]);
    await git(repo, ["switch", "-c", "feat/current"]);
    await writeFile(join(repo, "feature.txt"), "feature\n");
    await git(repo, ["add", "feature.txt"]);
    await git(repo, ["commit", "--no-verify", "-m", "feature work"]);

    await execFileAsync("git", ["clone", "--branch", "main", remote, publisher]);
    await git(publisher, ["config", "user.email", "publisher@test.com"]);
    await git(publisher, ["config", "user.name", "Publisher"]);
    await writeFile(join(publisher, "base.txt"), "base\n");
    await git(publisher, ["add", "base.txt"]);
    await git(publisher, ["commit", "-m", "base work"]);
    await git(publisher, ["push", "origin", "main"]);
  });

  afterEach(async () => {
    await cleanupTempDir(repo);
    await removeGitBackedDir(publisher);
    await removeGitBackedDir(remote);
  });

  it("emits typed reconcile evidence and passes register text through", async () => {
    const pendingRun = await runArc(["status", "--session-init", "--json"], repo);
    expect(pendingRun.exitCode).toBe(0);
    expect(parseJsonEnvelope(pendingRun.stdout).baseDistance?.value).toMatchObject({
      mode: "advisory",
      verdict: "unavailable",
      unavailableReason: "base-object-pending-fetch",
      remoteEvidence: "pending-fetch",
      recommendedAction: "skip",
    });
    expect(parseJsonEnvelope(pendingRun.stdout).baseDistance?.value).not.toHaveProperty("movement");

    const materialized = await runArc(["base", "sync", "--json"], repo);
    expect(materialized.exitCode, materialized.stdout + materialized.stderr).toBe(0);
    const run = await runArc(["status", "--session-init", "--json"], repo);
    expect(run.exitCode).toBe(0);
    const value = parseJsonEnvelope(run.stdout).baseDistance?.value;
    expect(value?.verdict, JSON.stringify(value)).toBe("reconcile");
    expect(value).toMatchObject({
      mode: "advisory", movement: "disjoint", recommendedAction: "surface",
    });
    expect(value?.integrationEvidence).not.toBeNull();
    expect(value?.overlap).not.toBeNull();
    expect(value?.recommendedPromptText).toBe(value?.register?.text);
  });

  it("skips before Git analysis when advisory remote sync is disabled", async () => {
    const configPath = join(repo, ".arc/system/arc-config.yml");
    const config = await readFile(configPath, "utf8");
    await writeFile(configPath, config.replace("session.remote_sync: enabled", "session.remote_sync: disabled"));
    const run = await runArc(["status", "--session-init", "--json"], repo);
    expect(run.exitCode).toBe(0);
    const value = parseJsonEnvelope(run.stdout).baseDistance?.value;
    expect(value).toMatchObject({
      mode: "advisory",
      verdict: "skipped",
      recommendedAction: "skip",
      recommendedPromptText: "",
    });
    expect(value).not.toHaveProperty("movement");
  });
});

describe("session-init E2E — in-repo store arms", () => {
  // Each case's subject is the in-repo store: it runs over a repository initialized under that store and leaves with it.
  useInRepoStoreForEach();
  let repo: string;
  let worktreeParent: string;

  beforeEach(async () => {
    repo = await copyInRepoInitializedRepository();
    worktreeParent = await mkdtemp(join(tmpdir(), "arc-session-init-in-repo-wt-"));
  });

  afterEach(async () => {
    await cleanupTempDir(repo);
    await cleanupTempDir(worktreeParent);
  });

  it("refuses ordinary reopen for a bound delivery before host or lifecycle mutation", async () => {
    await git(repo, ["add", "-A"]);
    await git(repo, ["commit", "--no-verify", "-m", "initialize fixture"]);
    await git(repo, ["switch", "-c", "feat/foo"]);
    const active = join(repo, ".arc", "active");
    const metaPath = join(active, "meta-foo.md");
    const before = renderMetaFile("foo", { ...boundDeliveryMeta, owner: "test-user", branch: "feat/foo", taskList: "tasks-foo.md" });
    await mkdir(active, { recursive: true });
    await writeFile(metaPath, before);
    await writeFile(join(active, "tasks-foo.md"), boundDeliveryTasks);

    await reopenBoundDelivery(repo, "Ordinary reopen cannot withdraw a coherently bound delivery");

    expect(await readFile(metaPath, "utf8")).toBe(before);
  });

  it("does not warn that a valid v3 Errand identity is malformed", async () => {
    // The v3 Errand identity ref is the in-repo store's; no store path reads it.
    await git(repo, ["add", "-A"]);
    await git(repo, ["commit", "--no-verify", "-m", "init"]);
    await seedOpenErrandIdentity(repo, "valid-v3");

    const result = await runArc(["status", "--session-init", "--json"], repo);
    expect(result.exitCode).toBe(0);
    const envelope = parseJsonEnvelope(result.stdout);

    expect(envelope.errandState?.ok).toBe(true);
    expect(envelope.errandState?.value?.warnings).not.toContain(
      "Errand record `valid-v3` is malformed.",
    );
  });

  it("uses one all-heads generation and one local availability batch without code-ref mutation", async () => {
    // This arm also checks the in-repo store's Errand identity-ref reads.
    const bareDir = await mkdtemp(join(tmpdir(), "arc-session-init-generation-origin-"));
    const trace = await createGitTraceHarness();
    try {
      await execFileAsync("git", ["init", "--bare", "--initial-branch=main", bareDir]);
      await git(repo, ["remote", "add", "origin", bareDir]);
      await git(repo, ["add", "-A"]);
      await git(repo, ["commit", "-m", "install ARC"]);
      await git(repo, ["push", "-u", "origin", "main"]);
      const mainOid = await git(repo, ["rev-parse", "HEAD"]);

      await git(repo, ["switch", "-c", "feat/remote-generation"]);
      await writeFile(join(repo, "remote-generation.txt"), "remote generation\n");
      await git(repo, ["add", "remote-generation.txt"]);
      await git(repo, ["commit", "-m", "remote generation"]);
      const topicOid = await git(repo, ["rev-parse", "HEAD"]);
      await git(repo, ["push", "origin", "HEAD:feat/remote-generation"]);
      await git(repo, ["push", "origin", "HEAD:feat/remote-generation-alias"]);
      await git(repo, ["switch", "main"]);
      await writeUserReferenceStatusFixture(repo, "feat", "remote-boundary", { nextAction: "Continue execution" });

      await expect(execa("git", ["fetch", "origin", "main"], {
        cwd: repo,
        env: { ...process.env, ...trace.env, ARC_GIT_TRACE_REJECT_CODE_WRITES: "1" },
      })).rejects.toMatchObject({ exitCode: 97 });
      await writeFile(trace.logPath, "", "utf8");

      const result = await runArc(["status", "--session-init", "--json"], repo, {
        env: { ...trace.env, ARC_GIT_TRACE_REJECT_CODE_WRITES: "1" },
      });
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      const envelope = parseJsonEnvelope(result.stdout);
      expect(envelope.user).toEqual({ ok: true, value: null });
      expect(envelope.active.value?.resolution).toBe("single");
      expect(envelope.userReferenceReconcile).toMatchObject({
        ok: true,
        value: { authority: { remoteEvidence: expect.stringMatching(/^(exact|not-applicable)$/u) } },
      });

      const commands = await readGitTrace(trace);
      const argsFor = (fields: string[]): string[] => fields.slice(1);
      const allHeadsReads = commands.filter((fields) =>
        argsFor(fields).join(" ") === "ls-remote --heads origin"
      );
      const availabilityBatches = commands.filter((fields) => {
        const args = argsFor(fields);
        return args.includes("cat-file") && args.includes("--batch-check");
      });
      expect(allHeadsReads).toHaveLength(1);
      expect(availabilityBatches).toHaveLength(1);
      expect(commands.filter((fields) => argsFor(fields).join(" ").includes("refs/notes/"))).toEqual([]);
      const batchOids = (await readFile(trace.batchInputPath, "utf8")).trim().split("\n").sort();
      expect(batchOids).toEqual([mainOid, topicOid].sort());

      const transientOperations = commands.filter((fields) => {
        const command = argsFor(fields).join(" ");
        return command.includes("refs/arc/user/test-user/errands")
          || command.includes("refs/arc/tmp/transient-discovery/");
      });
      expect(transientOperations.length).toBeGreaterThan(0);

      const codeRepositoryMutations = commands.filter((fields) => {
        const args = argsFor(fields);
        const command = args.join(" ");
        if (command.includes("refs/arc/user/test-user/errands")
          || command.includes("refs/arc/tmp/transient-discovery/")) return false;
        return args.some((arg) => ["fetch", "prune", "update-ref", "symbolic-ref"].includes(arg));
      });
      expect(codeRepositoryMutations).toEqual([]);

      const handoff = await runArc(["status", "--session-handoff", "--json"], repo);
      expect(handoff.exitCode, handoff.stdout + handoff.stderr).toBe(0);
      expect(JSON.parse(handoff.stdout)).toMatchObject({ user: { ok: true, value: null } });
    } finally {
      await Promise.all([
        removeGitBackedDir(bareDir),
        cleanupTempDir(trace.binDir),
      ]);
    }
  });

  it("projects an omitted descendant blob from the local-only status reader as a slot error", async () => {
    // The shipped husk's evidence reads a completed meta committed to the base tree, which only the in-repo store keeps.
    await git(repo, ["add", "-A"]);
    await git(repo, ["commit", "-m", "chore: initialize ARC"]);
    const bareDir = await mkdtemp(join(tmpdir(), "arc-session-init-byte-reader-origin-"));
    const trace = await createGitTraceHarness();
    try {
      await execFileAsync("git", ["init", "--bare", "--initial-branch=main", bareDir]);
      await git(repo, ["remote", "add", "origin", bareDir]);
      const canonical = join(worktreeParent, "missing-blob");
      await git(repo, ["branch", "feat/shipped-widget"]);
      await git(repo, ["worktree", "add", canonical, "feat/shipped-widget"]);
      await git(canonical, ["switch", "--detach"]);
      const head = await git(canonical, ["rev-parse", "HEAD"]);

      const completedDir = join(repo, ".arc", "completed", "2026-q3", "shipped-widget");
      const completedPath = ".arc/completed/2026-q3/shipped-widget/meta-shipped-widget.md";
      await mkdir(completedDir, { recursive: true });
      await writeFile(join(repo, completedPath), [
        "# Metadata: shipped-widget",
        "",
        "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
        "| --------- | --------- | ---------- | --------- | ------------ |",
        "| Shipped | — | — | — | — |",
        "",
        "---",
        "",
      ].join("\n"));
      await git(repo, ["add", completedPath]);
      await git(repo, ["commit", "-m", "record shipped widget"]);
      await git(repo, ["push", "-u", "origin", "main"]);
      const baseOid = await git(repo, ["rev-parse", "HEAD"]);
      const blobOid = await git(repo, ["rev-parse", `${baseOid}:${completedPath}`]);
      const markerDir = join(canonical, ".arc", "system", ".internal");
      await mkdir(markerDir, { recursive: true });
      await writeFile(join(markerDir, "worktree-marker.json"), JSON.stringify({
        spawnedByArc: true,
        wuName: "shipped-widget",
        createdFor: { kind: "work-unit", name: "shipped-widget" },
        spawningIdentity: "test-user",
        createdAt: "2026-07-14T00:00:00.000Z",
        husk: {
          sha: head,
          at: "2026-07-14T01:00:00.000Z",
          subject: { kind: "work-unit", name: "shipped-widget" },
          branch: "feat/shipped-widget",
          authorization: "merged-preserved",
          remoteRef: null,
          evidence: {
            kind: "shipped",
            expectedLifecycle: "completed",
            resultDigest: `sha256:${"1".repeat(64)}`,
            baseProofOid: baseOid,
          },
        },
      }));
      await unlink(join(repo, ".git", "objects", blobOid.slice(0, 2), blobOid.slice(2)));

      const result = await runArc(["status", "--session-init", "--json"], canonical, { env: trace.env });
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      const envelope = parseJsonEnvelope(result.stdout);
      expect(envelope.currentHusk).toMatchObject({ ok: false, error: { kind: "runtime" } });
      const commands = await readGitTrace(trace);
      expect(commands.some((fields) => {
        const args = fields.slice(1);
        return args[0] === "--no-lazy-fetch" && args.includes("ls-tree") && args.includes(baseOid);
      })).toBe(true);
    } finally {
      await Promise.all([
        removeGitBackedDir(bareDir),
        cleanupTempDir(trace.binDir),
      ]);
    }
  });
});
