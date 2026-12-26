/**
 * Integration coverage for `arc start`'s lifecycle-state dispatch against real
 * git worktrees. Exercises the dispatch routing, the executor binder, and the
 * real mutators end to end: create-new spawns a worktree, a backlog stub
 * graduates (the name-collision fix — an existing stub graduates, never
 * mis-scaffolds), the worktree-occupancy guard rejects a second active WU in one
 * worktree, and the already-live / terminal states refuse with direction.
 *
 * Git and the filesystem are real (temp repos + temp worktrees); the cores are
 * called directly so the assertions read the on-disk result.
 */

import { resolvedWorktreePaths } from "../helpers/resolved-worktree-paths.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { describe, it, expect, beforeEach, vi, type TestContext } from "vitest";
import { execFile } from "node:child_process";
import { lstat, mkdir, writeFile, stat, readFile, readdir, symlink, unlink } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import { runColdStart, runCreateNew, runGraduate, resolveStartDispatch } from "../../src/commands/start.js";
import { handleStart, StartCommandInputSchema } from "../../src/handlers/start.js";
import { runUserOpen } from "../../src/commands/user/open.js";
import { parseMetaProjectionRecord, renderMetaFile } from "../../src/lib/active/meta-reader.js";
import { resolveWorktreeLocation } from "../../src/lib/git/worktree-location.js";
import { readWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { lockSpawnedCheckout, PROJECTION_LOCK_REASON } from "../../src/lib/git/worktree-removal.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { readWorktreeLock } from "../helpers/worktree-lock.js";
import { createUserIOContext, readGitBlobBytes } from "../../src/lib/io-context.js";
import * as ioModule from "../../src/lib/io-context.js";
import { getInternalTemplatePath } from "../../src/lib/paths.js";
import { buildExecutorContext } from "../../src/lib/work-unit/executor-context.js";
import { buildLifecycleIndex } from "../../src/lib/work-unit/lifecycle-index.js";
import {
  prepareGitGraduationTransaction,
  type GitGraduationTransactionResult,
} from "../../src/lib/work-unit/git-graduation-transaction.js";
import type { UserIOContext } from "../../src/commands/user/types.js";
import { createTempRepo, makeGitExec } from "../helpers/integration.js";
import { trackTestDirs } from "../helpers/temp-repo.js";
import { runHandlerAt, runInProcessAt } from "../helpers/handler.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { createLifecycleHarness } from "../helpers/store/lifecycle-harness.js";
import { createLocusPorts } from "../../src/lib/locus/lifecycle-ports.js";

const execFileAsync = promisify(execFile);

const IDENTITY = "test-user";
const defaultEnv = { [IN_REPO_STORE_OVERRIDE]: process.env[IN_REPO_STORE_OVERRIDE] ?? "" };
const inRepoEnv = { [IN_REPO_STORE_OVERRIDE]: "1" };

/** A minimal managed meta for a stub at a given State. */
function metaFor(slug: string, state: string, branch: string, cls = "Light"): string {
  return (
    `# Metadata: ${slug}\n\n` +
    `| **State** | **Owner** | **Branch** | **Class** | **Priority** |\n` +
    `|-----------|-----------|------------|-----------|--------------|\n` +
    `| \`${state}\` | \`${IDENTITY}\` | \`${branch}\` | \`${cls}\` | \`P1\` |\n\n` +
    `- **Cohort:** [none]\n- **Depends On:** [none]\n\n` +
    `- **Last Completed:** [none]\n- **Next Task:** [none]\n- **Blockers:** [none]\n\n` +
    `- **Next Action:** begin.\n\n---\n`
  );
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

function prepareTransaction(
  h: Harness,
  slug: string,
  mode: "spawned" | "in-place",
  worktreePath: string,
): () => Promise<GitGraduationTransactionResult> {
  return () => prepareGitGraduationTransaction({
    exec: h.io.exec,
    readBlob: (ref, path) => readGitBlobBytes(h.repo, ref, path),
    readWorktreeFile: async (path) => {
      try {
        return new Uint8Array(await readFile(join(h.repo, path)));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    pathExists: async (path) => {
      try {
        await lstat(path);
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
        throw error;
      }
    },
  }, {
    cwd: h.repo,
    slug,
    location: "planned",
    sourceRef: "main",
    sourceDirectory: `.arc/backlog/planned/${slug}`,
    targetDirectory: ".arc/active",
    mode,
    worktreePath,
    classResolution: { kind: "preserved", value: "Light" },
    ...(mode === "spawned"
      ? {
          spawn: {
            locationTemplate: h.locationTemplate,
            repo: basename(h.repo),
            spawningIdentity: IDENTITY,
          },
        }
      : {}),
  });
}

interface Harness {
  repo: string;
  io: UserIOContext;
  /** Absolute `worktree.location_template` — lands spawns beside the repo (in the temp parent). */
  locationTemplate: string;
  trackWorktree: (path: string) => void;
  trackDir: (path: string) => string;
}

interface HarnessContext {
  h: Harness;
}

/** A real git repo on `main` with `.arc/` scaffolding and an initial commit. */
async function setup(context: TestContext): Promise<Harness> {
  const trackDir = trackTestDirs(context);
  const worktrees: { repo?: string; paths: string[] } = { paths: [] };
  // Vitest runs these callbacks in reverse order so Git can remove its worktrees before the files go
  context.onTestFinished(async () => {
    const { repo, paths } = worktrees;
    if (repo === undefined) return;
    for (const worktree of [...paths]) {
      await execFileAsync("git", ["worktree", "remove", "--force", worktree], { cwd: repo }).catch(() => {});
    }
  });
  const repo = trackDir(await createTempRepo("arc-start-dispatch-"));
  worktrees.repo = repo;
  const trackWorktree = (path: string) => {
    worktrees.paths.push(trackDir(path));
  };
  const locationTemplate = join(dirname(repo), "{repo}.{name}");
  await mkdir(join(repo, ".arc", "active"), { recursive: true });
  await mkdir(join(repo, ".arc", "backlog", "planned"), { recursive: true });
  await mkdir(join(repo, ".arc", "system"), { recursive: true });
  await writeFile(
    join(repo, ".arc", "system", "arc-config.yml"),
    `branch.base: main\nbranch.protection: partial\nworktree.location_template: ${locationTemplate}\n`,
  );
  await writeFile(join(repo, ".gitignore"), ".codex/\n.unregistered-harness/\n.arc/user/\n");
  await execFileAsync("git", ["add", "-A"], { cwd: repo });
  await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", "commit", "-m", "scaffold"], { cwd: repo });
  return { repo, io: { ...createUserIOContext(), exec: makeGitExec(repo) }, locationTemplate, trackWorktree, trackDir };
}

/** Commit a stub meta into a lifecycle tier so `git mv` can relocate it. */
async function commitMeta(repo: string, relDir: string, slug: string, state: string, branch: string): Promise<void> {
  const dir = join(repo, ".arc", relDir);
  await mkdir(dir, { recursive: true });
  const planningStub = state === "Planning" && relDir.startsWith("backlog/");
  await writeFile(
    join(dir, `meta-${slug}.md`),
    planningStub
      ? renderMetaFile(slug, {
          state: "Planning",
          owner: IDENTITY,
          branch: branch === "[none]" ? null : branch,
          workClass: "Light",
          design: [`draft-${slug}.md`],
          currentWorkflow: "create-spec",
        })
      : metaFor(slug, state, branch),
  );
  if (planningStub) await writeFile(join(dir, `draft-${slug}.md`), "# Draft\n");
  await execFileAsync("git", ["add", "-A"], { cwd: repo });
  await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", "commit", "-m", `stub ${slug}`], { cwd: repo });
}

async function indexOf(repo: string): ReturnType<typeof buildLifecycleIndex> {
  return buildLifecycleIndex({
    cwd: repo,
    fs: {
      readdir: (p) => readdir(p, { withFileTypes: true }),
      readFile: (p) => readFile(p, "utf8"),
    },
  });
}

function denySpawnLocks() {
  const original = ioModule.createUserIOContext;
  return vi.spyOn(ioModule, "createUserIOContext").mockImplementation(() => {
    const io = original();
    return { ...io, exec: async (command, args, options) => {
      if (args[0] === "worktree" && args[1] === "lock") {
        throw makeGitProcessError({ command, args, exitCode: 128, stderr: "lock denied" });
      }
      return io.exec(command, args, options);
    } };
  });
}

// Cases over committed metas, `plan/` branches, `git mv` graduation, ceremony commits, several active meta files, or a
// sibling's meta on its branch run on the in-repo implementation; the store's creation, graduation, cold start, and
// occupancy are `start-store`'s, `start-store-marker`'s, `start-store-alias`'s, and `start-cold-store`'s.
describe("arc start dispatch — against real worktrees", () => {
  beforeEach<HarnessContext>(async (context) => {
    context.h = await setup(context);
  });

  it<HarnessContext>("create-new: spawns a real worktree on a new plan/ branch with a scaffolded meta + marker, locked with the projection's reason", async ({ h, signal }) => {
    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "alpha",
      branch: "plan/alpha",
    });
    h.trackWorktree(wt);

    const outcome = await runInProcessAt(h.repo, () =>
      runCreateNew(
        { io: h.io, internalTemplateDir: getInternalTemplatePath(),
          writeEditorDocuments: async () => ({ ok: true, documents: [] }) },
        { worktreePath: h.repo, identity: IDENTITY, name: "alpha" },
      ),
      { signal, env: inRepoEnv },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.value.branch).toBe("plan/alpha");
    expect(await pathExists(wt)).toBe(true);
    const record = parseMetaProjectionRecord(await readFile(join(wt, ".arc", "active", "meta-alpha.md"), "utf8"));
    expect(record.State).toBe("Planning");
    expect(record.Branch).toBe("plan/alpha");
    expect((await readWorktreeMarker(wt)).kind).toBe("present");
    expect(await readWorktreeLock(h.io.exec, wt)).toBe(PROJECTION_LOCK_REASON);
  });

  it<HarnessContext>("create-new: a scaffold failing after the spawn rolls the checkout and its branch back", async ({ h, signal }) => {
    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "rolled-back",
      branch: "plan/rolled-back",
    });
    h.trackWorktree(wt);

    const io = { ...h.io, writeFile: () => Promise.reject(new Error("No space left on device")) };
    const outcome = await runInProcessAt(h.repo, () =>
      runCreateNew(
        { io, internalTemplateDir: getInternalTemplatePath(),
          writeEditorDocuments: async () => ({ ok: true, documents: [] }) },
        { worktreePath: h.repo, identity: IDENTITY, name: "rolled-back" },
      ),
      { signal, env: inRepoEnv },
    );

    expect(outcome).toMatchObject({ ok: false, reason: expect.stringContaining("could not scaffold") });
    expect(await pathExists(wt)).toBe(false);
    expect(resolvedWorktreePaths((await execFileAsync("git", ["worktree", "list", "--porcelain", "-z"], { cwd: h.repo })).stdout)).not.toContain(resolve(wt));
    expect((await execFileAsync("git", ["branch", "--list", "plan/rolled-back"], { cwd: h.repo })).stdout).toBe("");
  });

  it<HarnessContext>("create-new: a sole lock failure retains its scaffold and refuses success", async ({ h, signal }) => {
    const input = StartCommandInputSchema.parse({ name: "lock-failed", new: true });
    const wt = resolveWorktreeLocation({ template: h.locationTemplate, repo: basename(h.repo),
      name: input.name!, branch: "plan/lock-failed" });
    h.trackWorktree(wt);
    const io: UserIOContext = { ...h.io, exec: async (command, args, options) => {
      if (args[0] === "worktree" && args[1] === "lock") {
        throw makeGitProcessError({ command, args, exitCode: 128, stderr: "lock denied" });
      }
      return h.io.exec(command, args, options);
    } };
    const result = await runInProcessAt(h.repo, () =>
      runCreateNew({ io, internalTemplateDir: getInternalTemplatePath(),
        writeEditorDocuments: async () => ({ ok: true, documents: [] }) },
      { worktreePath: h.repo, identity: IDENTITY, name: input.name! }),
      { signal, env: inRepoEnv },
    );
    expect(result).toMatchObject({ ok: false, worktreePath: wt,
      spawnLock: { kind: "failed", detail: expect.stringContaining("lock denied") },
      reason: expect.stringContaining("git worktree lock --reason") });
    expect(await pathExists(join(wt, ".arc/active/meta-lock-failed.md"))).toBe(true);
    expect(await readWorktreeMarker(wt)).toMatchObject({ kind: "present" });
    expect(await readWorktreeLock(h.io.exec, wt)).toBeUndefined();
    expect(await lockSpawnedCheckout(h.io.exec, wt)).toEqual({ kind: "locked" });
    expect(await readWorktreeLock(h.io.exec, wt)).toBe(PROJECTION_LOCK_REASON);
  });

  it<HarnessContext>("create-new handler: a lock-only failure retains its checkout and stops before success ceremony", async ({ h, signal }) => {
    const name = "handler-lock-failed";
    const remote = `${h.repo}-origin.git`;
    h.trackDir(remote);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: inRepoEnv });
    await h.io.exec("git", ["remote", "add", "origin", remote]);
    await runInProcessAt(h.repo, () => h.io.exec("git", ["push", "-u", "origin", "main"]), { signal, env: inRepoEnv });
    await h.io.exec("git", ["config", "arc.identity", IDENTITY]);
    const base = (await h.io.exec("git", ["rev-parse", "main"])).stdout;
    const wt = resolveWorktreeLocation({ template: h.locationTemplate, repo: basename(h.repo), name, branch: `plan/${name}` });
    h.trackWorktree(wt);
    const factory = denySpawnLocks();
    let result;
    try {
      result = await runHandlerAt(h.repo, () => handleStart(name, { new: true, yes: true },
        makeInteractionContext({ noInput: true, yes: "compatibility" })), { signal, env: inRepoEnv });
    } finally { factory.mockRestore(); }
    const output = result.stdout + result.stderr;
    expect(result.exitCode, output).toBe(1);
    expect(output).toContain("lock denied");
    expect(output).toContain("git worktree lock --reason");
    expect(output).not.toContain("Worktree ready.");
    expect(output).not.toContain("Done.");
    expect((await h.io.exec("git", ["rev-parse", `plan/${name}`])).stdout).toBe(base);
    expect((await h.io.exec("git", ["ls-remote", "--heads", "origin", `plan/${name}`])).stdout).toBe("");
    expect(await pathExists(join(wt, `.arc/active/meta-${name}.md`))).toBe(true);
    expect(await readWorktreeMarker(wt)).toMatchObject({ kind: "present" });
    expect(await lockSpawnedCheckout(h.io.exec, wt)).toEqual({ kind: "locked" });
  });

  it<HarnessContext>("create-new handler: shell invocation commits and pushes the spawned plan branch", async ({ h, signal }) => {
    const remote = `${h.repo}-origin.git`;
    h.trackDir(remote);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: inRepoEnv });
    await execFileAsync("git", ["config", "gc.auto", "0"], { cwd: remote });
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: h.repo });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: h.repo }),
      { signal, env: inRepoEnv });
    await execFileAsync("git", ["config", "arc.identity", IDENTITY], { cwd: h.repo });
    const { stdout: cutBase } = await execFileAsync("git", ["rev-parse", "main"], { cwd: h.repo });

    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "shell-alpha",
      branch: "plan/shell-alpha",
    });
    h.trackWorktree(wt);

    const result = await runHandlerAt(
      h.repo,
      () => handleStart("shell-alpha", { new: true, yes: true }, makeInteractionContext({ noInput: true, yes: "compatibility" })),
      { signal, env: inRepoEnv },
    );
    if (result.exitCode !== 0) throw new Error(result.stderr || result.stdout);
    const output = result.stdout + result.stderr;

    const { stdout: subject } = await execFileAsync("git", ["log", "-1", "--format=%s"], { cwd: wt });
    const { stdout: body } = await execFileAsync("git", ["log", "-1", "--format=%b"], { cwd: wt });
    expect(subject.trim()).toBe("chore(arc): start shell-alpha in planning");
    expect(body).toContain("Context: meta-shell-alpha.md (activation)");
    const roadmap = await readFile(join(wt, ".arc", "backlog", "ROADMAP.md"), "utf8");
    expect(roadmap).toContain("shell-alpha");
    expect(roadmap).toContain("Generated from meta files");
    expect(roadmap).not.toContain("## Warnings");
    expect(output).toContain(`Cut from: main @ ${cutBase.trim()} (synced with origin)`);
    expect(output).not.toContain("cleanup may be required");
    const notes = await readFile(join(wt, ".arc", "user", IDENTITY, "shell-alpha", "SESSION-NOTES.md"), "utf8");
    const { stdout: shortHead } = await execFileAsync("git", ["rev-parse", "--short", "HEAD"], { cwd: wt });
    expect(notes).toContain("**Working On:** meta-shell-alpha.md");
    expect(notes).toContain(`**Commit at Handoff:** \`${shortHead.trim()}\``);

    const { stdout: head } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: wt });
    const { stdout: remoteHead } = await execFileAsync("git", ["ls-remote", "origin", "refs/heads/plan/shell-alpha"], { cwd: h.repo });
    expect(remoteHead).toContain(head.trim());
  });

  it<HarnessContext>("create-new handler: keeps a lock its provisioning hook set first and warns naming the checkout and reason", async ({ h, signal }) => {
    const remote = `${h.repo}-origin.git`;
    h.trackDir(remote);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: defaultEnv });
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: h.repo });
    await execFileAsync("git", ["config", "arc.identity", IDENTITY], { cwd: h.repo });
    const config = join(h.repo, ".arc", "system", "arc-config.yml");
    await writeFile(config, `${await readFile(config, "utf8")}worktree.post_create: git worktree lock --reason provisioning-tool .\n`);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["commit", "-am", "provision with a lock"], { cwd: h.repo }),
      { signal, env: defaultEnv });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: h.repo }),
      { signal, env: defaultEnv });
    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "hooked",
      branch: "plan/hooked",
    });
    h.trackWorktree(wt);

    const result = await runHandlerAt(
      h.repo,
      () => handleStart("hooked", { new: true, yes: true }, makeInteractionContext({ noInput: true, yes: "compatibility" })),
      { signal, env: defaultEnv },
    );

    expect(result.exitCode, result.stderr || result.stdout).toBe(0);
    expect(await readWorktreeLock(h.io.exec, wt)).toBe("provisioning-tool");
    const warning = result.stderr.split("\n").find((line) => line.startsWith("warning: ")) ?? "";
    expect(warning, result.stderr).toContain(wt);
    expect(warning).toContain("provisioning-tool");
  });

  it<HarnessContext>("create-new handler: refuses a seed without --here and leaves the repository unchanged", async ({ h, signal }) => {
    const remote = `${h.repo}-origin.git`;
    h.trackDir(remote);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: defaultEnv });
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: h.repo });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: h.repo }),
      { signal, env: defaultEnv });
    await execFileAsync("git", ["config", "arc.identity", IDENTITY], { cwd: h.repo });
    const before = await execFileAsync("git", ["worktree", "list", "--porcelain"], { cwd: h.repo });
    const result = await runHandlerAt(h.repo, () => handleStart(
      "seeded-spawn", { new: true, from: "./spec-input.md", yes: true },
      makeInteractionContext({ noInput: true, yes: "compatibility" }),
    ), { signal, env: defaultEnv });
    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toContain("Spawning creation cannot take a seed; run arc start --here --from");
    expect((await execFileAsync("git", ["worktree", "list", "--porcelain"], { cwd: h.repo })).stdout)
      .toBe(before.stdout);
    expect((await execFileAsync("git", ["branch", "--list", "plan/seeded-spawn"], { cwd: h.repo })).stdout)
      .toBe("");
  });

  it<HarnessContext>("create-new handler: refuses an absent slug without --new", async ({ h, signal }) => {
    const slug = "implicit-create";
    const remote = `${h.repo}-origin.git`;
    h.trackDir(remote);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: defaultEnv });
    await execFileAsync("git", ["config", "gc.auto", "0"], { cwd: remote });
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: h.repo });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: h.repo }),
      { signal, env: defaultEnv });
    await execFileAsync("git", ["config", "arc.identity", IDENTITY], { cwd: h.repo });

    // the handler queue keeps a cut case's working directory and exit code out of the next case
    const { exitCode } = await runHandlerAt(h.repo, () =>
      handleStart(slug, { yes: true }, makeInteractionContext({ noInput: true, yes: "compatibility" })), { signal, env: defaultEnv });

    expect(exitCode).toBe(1);
    const { stdout: branch } = await execFileAsync("git", ["branch", "--list", `plan/${slug}`], { cwd: h.repo });
    expect(branch.trim()).toBe("");
  });

  it<HarnessContext>("graduate handler: shell invocation commits and pushes the spawned plan branch", async ({ h, signal }) => {
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "backlog/planned/shell-widget", "shell-widget", "Planning", "[none]"),
      { signal, env: inRepoEnv });
    const remote = `${h.repo}-origin.git`;
    h.trackDir(remote);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: inRepoEnv });
    await execFileAsync("git", ["config", "gc.auto", "0"], { cwd: remote });
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: h.repo });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: h.repo }),
      { signal, env: inRepoEnv });
    await execFileAsync("git", ["config", "arc.identity", IDENTITY], { cwd: h.repo });
    const { stdout: cutBase } = await execFileAsync("git", ["rev-parse", "main"], { cwd: h.repo });

    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "shell-widget",
      branch: "plan/shell-widget",
    });
    h.trackWorktree(wt);

    const result = await runHandlerAt(h.repo, () => handleStart("shell-widget", { yes: true },
      makeInteractionContext({ noInput: true, yes: "compatibility" })), { signal, env: inRepoEnv });
    expect(result.exitCode).toBe(0);
    const output = result.stdout + result.stderr;
    expect(await pathExists(join(wt, ".arc", "active", "meta-shell-widget.md"))).toBe(true);
    expect(await pathExists(join(wt, ".arc", "backlog", "planned", "shell-widget", "meta-shell-widget.md"))).toBe(false);
    expect(await pathExists(join(h.repo, ".arc", "backlog", "planned", "shell-widget", "meta-shell-widget.md"))).toBe(true);

    const { stdout: subject } = await execFileAsync("git", ["log", "-1", "--format=%s"], { cwd: wt });
    const { stdout: body } = await execFileAsync("git", ["log", "-1", "--format=%b"], { cwd: wt });
    expect(subject.trim()).toBe("chore(arc): graduate shell-widget into active");
    expect(body).toContain("Context: meta-shell-widget.md (activation)");
    const roadmap = await readFile(join(wt, ".arc", "backlog", "ROADMAP.md"), "utf8");
    expect(roadmap).not.toContain("## Warnings");
    expect(output).toContain(`Cut from: main @ ${cutBase.trim()} (synced with origin)`);
    expect(output).not.toContain("cleanup may be required");
    const notes = await readFile(join(wt, ".arc", "user", IDENTITY, "shell-widget", "SESSION-NOTES.md"), "utf8");
    const { stdout: shortHead } = await execFileAsync("git", ["rev-parse", "--short", "HEAD"], { cwd: wt });
    expect(notes).toContain("**Working On:** meta-shell-widget.md");
    expect(notes).toContain(`**Commit at Handoff:** \`${shortHead.trim()}\``);

    const { stdout: head } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: wt });
    const { stdout: remoteHead } = await execFileAsync("git", ["ls-remote", "origin", "refs/heads/plan/shell-widget"], { cwd: h.repo });
    expect(remoteHead).toContain(head.trim());
  });

  it<HarnessContext>("graduate handler: resolves a stub from refreshed base when the invoking checkout predates it", async ({ h, signal }) => {
    const slug = "base-only-widget";
    const remote = `${h.repo}-origin.git`;
    h.trackDir(remote);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: inRepoEnv });
    await execFileAsync("git", ["config", "gc.auto", "0"], { cwd: remote });
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: h.repo });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: h.repo }),
      { signal, env: inRepoEnv });
    await execFileAsync("git", ["config", "arc.identity", IDENTITY], { cwd: h.repo });

    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["branch", "feat/stale-launcher"], { cwd: h.repo }),
      { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, `backlog/planned/${slug}`, slug, "Planning", "[none]"),
      { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["push", "origin", "main"], { cwd: h.repo }),
      { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["switch", "feat/stale-launcher"], { cwd: h.repo }),
      { signal, env: inRepoEnv });

    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: slug,
      branch: `plan/${slug}`,
    });
    h.trackWorktree(wt);
    expect(await pathExists(join(h.repo, ".arc", "backlog", "planned", slug, `meta-${slug}.md`))).toBe(false);

    const result = await runHandlerAt(h.repo, () => handleStart(slug, { yes: true },
      makeInteractionContext({ noInput: true, yes: "compatibility" })), { signal, env: inRepoEnv });
    if (result.exitCode !== 0) throw new Error(result.stderr || result.stdout);
    expect(await pathExists(join(wt, ".arc", "active", `meta-${slug}.md`))).toBe(true);
    expect(await pathExists(join(wt, ".arc", "backlog", "planned", slug, `meta-${slug}.md`))).toBe(false);
    const record = parseMetaProjectionRecord(await readFile(join(wt, ".arc", "active", `meta-${slug}.md`), "utf8"));
    expect(record.Class).toBe("Light");
    const output = result.stdout + result.stderr;
    expect(output.match(/Branch `feat\/stale-launcher`[^\n]+cleanup may be required\./gu)).toHaveLength(1);
  });

  it<HarnessContext>("create-new: registers the ownership marker ignore rule before leaving the spawned worktree", async ({ h, signal }) => {
    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "clean-marker",
      branch: "plan/clean-marker",
    });
    h.trackWorktree(wt);

    const outcome = await runInProcessAt(h.repo, () =>
      runCreateNew(
        { io: h.io, internalTemplateDir: getInternalTemplatePath(),
          writeEditorDocuments: async () => ({ ok: true, documents: [] }) },
        { worktreePath: h.repo, identity: IDENTITY, name: "clean-marker" },
      ),
      { signal, env: defaultEnv },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect((await readWorktreeMarker(wt)).kind).toBe("present");

    const { stdout } = await execFileAsync("git", ["status", "--short", "--untracked-files=all"], { cwd: wt });
    expect(stdout).not.toContain(".arc/system/.internal/worktree-marker.json");
  });

  it.for([
    ["partial", "explicit"], ["full", "explicit"],
    ["partial", "derived"], ["full", "derived"],
  ] as const)(
    "cold-start refuses ambiguous occupancy before writes and succeeds after repair (%s, %s)",
    async ([protection, naming], context) => {
      const { h, signal } = context as TestContext & HarnessContext;
      const name = naming === "explicit" ? "widget" : undefined;
      const wuName = name ?? "main";
      const opts = { ...(name === undefined ? {} : { new: true }), here: true, yes: true };
      const remote = `${h.repo}-origin.git`;
      h.trackDir(remote);
      await runInProcessAt(h.repo, () =>
        execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
        { signal, env: inRepoEnv });
      await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: h.repo });
      await runInProcessAt(h.repo, () =>
        execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: h.repo }),
        { signal, env: inRepoEnv });
      await execFileAsync("git", ["config", "arc.identity", IDENTITY], { cwd: h.repo });
      await writeFile(join(h.repo, ".arc", "system", "arc-config.yml"),
        `branch.base: main\nbranch.protection: ${protection}\n`);
      const active = join(h.repo, ".arc", "active");
      const first = join(active, "meta-first.md");
      const second = join(active, "meta-second.md");
      const firstContent = metaFor("first", "Planning", "plan/first");
      const secondContent = metaFor("second", "Active", "feat/second");
      await writeFile(first, firstContent);
      await writeFile(second, secondContent);
      const refused = await runHandlerAt(h.repo, () => handleStart(name, opts,
        makeInteractionContext({ noInput: true, yes: opts.yes === true ? "compatibility" : "absent" })), { signal, env: inRepoEnv });
      expect(refused.exitCode, refused.stdout + refused.stderr).toBe(1);
      expect(refused.stdout + refused.stderr).toMatch(/multiple|ambiguous/i);
      expect(refused.stdout + refused.stderr).toContain("meta-first.md");
      expect(refused.stdout + refused.stderr).toContain("meta-second.md");
      expect(await readFile(first, "utf8")).toBe(firstContent);
      expect(await readFile(second, "utf8")).toBe(secondContent);
      expect(await pathExists(join(active, `meta-${wuName}.md`))).toBe(false);
      expect(await pathExists(join(h.repo, ".arc", "user", IDENTITY, wuName))).toBe(false);
      expect(await readWorktreeMarker(h.repo)).toMatchObject({ kind: "absent" });
      expect((await execFileAsync("git", ["branch", "--show-current"], { cwd: h.repo })).stdout.trim()).toBe("main");
      expect((await execFileAsync("git", ["branch", "--list", `plan/${wuName}`], { cwd: h.repo })).stdout.trim()).toBe("");

      await unlink(first);
      await unlink(second);
      const retried = await runHandlerAt(h.repo, () => handleStart(name, opts,
        makeInteractionContext({ noInput: true, yes: opts.yes === true ? "compatibility" : "absent" })), { signal, env: inRepoEnv });
      expect(retried.exitCode, retried.stdout + retried.stderr).toBe(0);
      const meta = parseMetaProjectionRecord(await readFile(join(active, `meta-${wuName}.md`), "utf8"));
      expect(meta).toMatchObject({ State: "Planning", Branch: protection === "full" ? `plan/${wuName}` : "main" });
      expect(await pathExists(join(h.repo, ".arc", "user", IDENTITY, wuName, "SESSION-NOTES.md"))).toBe(true);
    },
  );

  it<HarnessContext>("cold-start in a checkout another tool placed leaves that checkout unlocked", async ({ h, signal }) => {
    const placed = `${h.repo}-placed`;
    h.trackWorktree(placed);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["worktree", "add", "-b", "feat/placed", placed, "main"], { cwd: h.repo }),
      { signal, env: defaultEnv });
    const io = { ...createUserIOContext(), exec: makeGitExec(placed) };
    const { store } = createLifecycleHarness();

    const outcome = await runInProcessAt(h.repo, () =>
      runColdStart(
        { io, store, locusPorts: createLocusPorts({ cwd: placed, exec: io.exec, store }), internalTemplateDir: getInternalTemplatePath(),
          writeEditorDocuments: async () => ({ ok: true, documents: [] }) },
        { worktreePath: placed, branch: "feat/placed", identity: IDENTITY, name: "placed" },
      ),
      { signal, env: defaultEnv },
    );

    expect(outcome, JSON.stringify(outcome)).toMatchObject({ ok: true, value: { worktreePath: placed } });
    expect(await readWorktreeLock(io.exec, placed)).toBeUndefined();
  });

  it<HarnessContext>("cold-start accepts an aliased checkout path without minting a locus record", async ({ h, signal }) => {
    const alias = `${h.repo}-alias`;
    await symlink(h.repo, alias, process.platform === "win32" ? "junction" : "dir");
    h.trackDir(alias);
    const { store } = createLifecycleHarness();

    const outcome = await runInProcessAt(h.repo, () =>
      runColdStart(
        {
          io: h.io,
          store,
          locusPorts: createLocusPorts({ cwd: alias, exec: h.io.exec, store }),
          internalTemplateDir: getInternalTemplatePath(),
          writeEditorDocuments: async () => ({ ok: true, documents: [] }),
        },
        { worktreePath: alias, branch: "main", identity: IDENTITY, name: "aliased-widget" },
      ),
      { signal, env: defaultEnv },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const lociRoot = join(h.repo, ".arc", "user", IDENTITY, ".internal", "loci");
    expect(await pathExists(lociRoot)).toBe(false);
  });

  it<HarnessContext>("create-new: copies registered gitignored harness dirs from the primary worktree only", async ({ h, signal }) => {
    await mkdir(join(h.repo, ".codex", "skills"), { recursive: true });
    await writeFile(join(h.repo, ".codex", "skills", "arc.txt"), "copied from primary\n");
    await mkdir(join(h.repo, ".unregistered-harness"), { recursive: true });
    await writeFile(join(h.repo, ".unregistered-harness", "secret.txt"), "should stay primary-local\n");
    await writeFile(
      join(h.repo, ".arc", "system", "arc-config.yml"),
      `branch.base: main\nbranch.protection: partial\nworktree.location_template: ${h.locationTemplate}\nworktree.harness_dirs: .codex\n`,
    );

    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "harnessed",
      branch: "plan/harnessed",
    });
    h.trackWorktree(wt);

    const outcome = await runInProcessAt(h.repo, () =>
      runCreateNew(
        { io: h.io, internalTemplateDir: getInternalTemplatePath(),
          writeEditorDocuments: async () => ({ ok: true, documents: [] }) },
        { worktreePath: h.repo, identity: IDENTITY, name: "harnessed" },
      ),
      { signal, env: defaultEnv },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    await expect(readFile(join(wt, ".codex", "skills", "arc.txt"), "utf8")).resolves.toBe("copied from primary\n");
    expect(await pathExists(join(wt, ".unregistered-harness", "secret.txt"))).toBe(false);
  });

  it<HarnessContext>("graduate: an existing backlog stub graduates onto its branch (never mis-scaffolds), its checkout locked", async ({ h, signal }) => {
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "backlog/planned/widget", "widget", "Planning", "[none]"),
      { signal, env: inRepoEnv });
    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "widget",
      branch: "plan/widget",
    });
    h.trackWorktree(wt);

    // The name collision routes to graduate, not create-new.
    const dispatch = resolveStartDispatch(await indexOf(h.repo), "widget");
    expect(dispatch.arm).toBe("graduate");

    const result = await runInProcessAt(h.repo, () =>
      runGraduate(
        buildExecutorContext({
          cwd: h.repo, io: h.io, identity: IDENTITY, teamMode: false,
          internalTemplateDir: getInternalTemplatePath(),
        }),
        {
          name: "widget",
          cls: "Light",
          baseBranch: "main",
          locationTemplate: h.locationTemplate,
          repo: basename(h.repo),
          spawningIdentity: IDENTITY,
          prepareTransaction: prepareTransaction(h, "widget", "spawned", wt),
        },
      ),
      { signal, env: inRepoEnv },
    );

    if (result.status !== "graduated") throw new Error(JSON.stringify(result));
    // The stub relocated `backlog → active` in the spawned worktree — not the invoking checkout.
    expect(await pathExists(wt)).toBe(true);
    expect(await pathExists(join(wt, ".arc", "active", "meta-widget.md"))).toBe(true);
    expect(await pathExists(join(wt, ".arc", "backlog", "planned", "widget", "meta-widget.md"))).toBe(false);
    expect(await pathExists(join(h.repo, ".arc", "active", "meta-widget.md"))).toBe(false);
    expect(await pathExists(join(h.repo, ".arc", "backlog", "planned", "widget", "meta-widget.md"))).toBe(true);
    // The `reconcile-status-user` side-effect rendered for real (local-only) and wrote STATUS.USER
    // at the identity-global root.
    const statusUserPath = join(h.repo, ".arc", "user", IDENTITY, "STATUS.USER.md");
    expect(await pathExists(statusUserPath)).toBe(true);
    expect(await readFile(statusUserPath, "utf8")).toContain("## In Flight");
    expect(await pathExists(join(wt, ".arc", "user", IDENTITY, "STATUS.USER.md"))).toBe(false);
    const notes = await readFile(join(wt, ".arc", "user", IDENTITY, "widget", "SESSION-NOTES.md"), "utf8");
    expect(notes).toContain("Graduated the backlog stub");
    expect(notes).toContain("**Commit at Handoff:** `[start ceremony pending]`");
    expect(await readWorktreeLock(h.io.exec, wt)).toBe(PROJECTION_LOCK_REASON);
  });

  it.for([false, true])("graduate: protects a retained placement after workspace failure, with lock failure %s", async (lockFails, context) => {
    const { h, signal } = context as TestContext & HarnessContext;
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "backlog/planned/widget", "widget", "Planning", "[none]"),
      { signal, env: inRepoEnv });
    const input = StartCommandInputSchema.parse({ name: "widget" });
    const wt = resolveWorktreeLocation({ template: h.locationTemplate, repo: basename(h.repo), name: input.name!, branch: "plan/widget" });
    h.trackWorktree(wt);
    const notes = join(wt, ".arc/user", IDENTITY, "widget/SESSION-NOTES.md");
    let denied = true;
    const io: UserIOContext = {
      ...h.io,
      writeFile: async (...args) => {
        if (denied && args[0] === notes) throw new Error("workspace write denied");
        return h.io.writeFile(...args);
      },
      exec: async (command, args, options) => {
        if (lockFails && denied && args[0] === "worktree" && args[1] === "lock") {
          throw makeGitProcessError({ command, args, exitCode: 128, stderr: "lock denied" });
        }
        return h.io.exec(command, args, options);
      },
    };
    const result = await runInProcessAt(h.repo, () =>
      runGraduate(buildExecutorContext({ cwd: h.repo, io, identity: IDENTITY, teamMode: false,
        internalTemplateDir: getInternalTemplatePath() }), {
        name: input.name!, cls: "Light", baseBranch: "main", locationTemplate: h.locationTemplate,
        repo: basename(h.repo), spawningIdentity: IDENTITY, prepareTransaction: prepareTransaction(h, "widget", "spawned", wt),
      }).catch((error: unknown) => ({ status: "unexpected-throw", reason: String(error) })),
      { signal, env: inRepoEnv },
    );

    expect(result).toMatchObject({ status: "rejected", worktreePath: wt, reason: expect.stringContaining("workspace write denied") });
    expect(await pathExists(join(wt, ".arc/active/meta-widget.md"))).toBe(true);
    expect(await readWorktreeMarker(wt)).toMatchObject({ kind: "present" });
    if (lockFails) {
      expect(result).toMatchObject({ spawnLock: { kind: "failed", detail: expect.stringContaining("lock denied") } });
      expect(await lockSpawnedCheckout(h.io.exec, wt)).toEqual({ kind: "locked" });
    } else expect(result).toMatchObject({ spawnLock: { kind: "locked" } });
    expect(await readWorktreeLock(h.io.exec, wt)).toBe(PROJECTION_LOCK_REASON);
    denied = false;
    await runInProcessAt(h.repo, async () => {
      await runUserOpen({
        cwd: wt, io: h.io, identity: IDENTITY, wuName: "widget", internalTemplateDir: getInternalTemplatePath(),
        sessionNotesSeed: "Retained graduation notes.\n",
      });
      await h.io.exec("git", ["-C", wt, "commit", "-m", "Finish retained graduation"]);
    }, { signal, env: inRepoEnv });
    await expect(execFileAsync("git", ["worktree", "remove", wt], { cwd: h.repo })).rejects.toThrow();
    expect(await readFile(notes, "utf8")).toBe("Retained graduation notes.\n");
  });

  it<HarnessContext>("graduate handler: reports a retained checkout and its foreign lock after a workspace failure", async ({ h, signal }) => {
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "backlog/planned/widget", "widget", "Planning", "[none]"),
      { signal, env: inRepoEnv });
    const remote = `${h.repo}-origin.git`;
    h.trackDir(remote);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: inRepoEnv });
    await h.io.exec("git", ["remote", "add", "origin", remote]);
    await h.io.exec("git", ["config", "arc.identity", IDENTITY]);
    const config = join(h.repo, ".arc/system/arc-config.yml");
    await writeFile(join(h.repo, ".arc/system/block-workspace.cjs"),
      "const fs = require('node:fs');\nfs.mkdirSync('.arc/user/test-user', { recursive: true });\n"
      + "fs.writeFileSync('.arc/user/test-user/widget', 'workspace blocked');\n");
    await runInProcessAt(h.repo, () =>
      h.io.exec("git", ["add", ".arc/system/block-workspace.cjs"]),
      { signal, env: inRepoEnv });
    const script = "node .arc/system/block-workspace.cjs && git worktree lock --reason provisioning-tool .";
    await writeFile(config, `${await readFile(config, "utf8")}worktree.post_create: ${script}\n`);
    await runInProcessAt(h.repo, () =>
      h.io.exec("git", ["commit", "-am", "Fail the post-placement workspace write"]),
      { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () => h.io.exec("git", ["push", "-u", "origin", "main"]), { signal, env: inRepoEnv });
    const wt = resolveWorktreeLocation({ template: h.locationTemplate, repo: basename(h.repo), name: "widget", branch: "plan/widget" });
    h.trackWorktree(wt);

    const result = await runHandlerAt(h.repo, () => handleStart("widget", { yes: true },
      makeInteractionContext({ noInput: true, yes: "compatibility" })), { signal, env: inRepoEnv })
      .catch((error: unknown) => ({ exitCode: -1, stdout: "", stderr: String(error) }));

    expect(result.exitCode, result.stdout + result.stderr).toBe(1);
    expect(result.stdout + result.stderr).toContain(wt);
    expect(result.stderr).toContain("provisioning-tool");
    expect(await readWorktreeLock(h.io.exec, wt)).toBe("provisioning-tool");
    expect(await pathExists(join(wt, ".arc/active/meta-widget.md"))).toBe(true);
  });

  it<HarnessContext>("graduate handler: a sole lock failure retains applied graduation and stops successful completion", async ({ h, signal }) => {
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "backlog/planned/widget", "widget", "Planning", "[none]"),
      { signal, env: inRepoEnv });
    const remote = `${h.repo}-origin.git`;
    h.trackDir(remote);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: inRepoEnv });
    await h.io.exec("git", ["remote", "add", "origin", remote]);
    await runInProcessAt(h.repo, () => h.io.exec("git", ["push", "-u", "origin", "main"]), { signal, env: inRepoEnv });
    await h.io.exec("git", ["config", "arc.identity", IDENTITY]);
    const wt = resolveWorktreeLocation({ template: h.locationTemplate, repo: basename(h.repo),
      name: "widget", branch: "plan/widget" });
    h.trackWorktree(wt);
    const factory = denySpawnLocks();
    let result;
    try {
      result = await runHandlerAt(h.repo, () => handleStart("widget", { yes: true },
        makeInteractionContext({ noInput: true, yes: "compatibility" })), { signal, env: inRepoEnv });
    } finally { factory.mockRestore(); }
    const output = result.stdout + result.stderr;
    expect(result.exitCode, output).toBe(1);
    expect(output).toContain("lock denied");
    expect(output).toContain("git worktree lock --reason");
    expect(output).not.toContain("Done.");
    expect((await h.io.exec("git", ["ls-remote", "--heads", "origin", "plan/widget"])).stdout).toBe("");
    expect(await pathExists(join(wt, ".arc/active/meta-widget.md"))).toBe(true);
    expect(await readWorktreeMarker(wt)).toMatchObject({ kind: "present" });
    expect(await readWorktreeLock(h.io.exec, wt)).toBeUndefined();
    expect(await lockSpawnedCheckout(h.io.exec, wt)).toEqual({ kind: "locked" });
    expect(await readWorktreeLock(h.io.exec, wt)).toBe(PROJECTION_LOCK_REASON);
  });

  it<HarnessContext>("graduate --here: cuts the branch in the current checkout, no worktree spawned", async ({ h, signal }) => {
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "backlog/planned/widget", "widget", "Planning", "[none]"),
      { signal, env: inRepoEnv });
    const spawnWt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "widget",
      branch: "plan/widget",
    });

    const result = await runInProcessAt(h.repo, () =>
      runGraduate(
        buildExecutorContext({
          cwd: h.repo, io: h.io, identity: IDENTITY, teamMode: false,
          internalTemplateDir: getInternalTemplatePath(),
        }),
        {
          name: "widget",
          cls: "Light",
          inPlace: true,
          prepareTransaction: prepareTransaction(h, "widget", "in-place", h.repo),
        },
      ),
      { signal, env: inRepoEnv },
    );

    expect(result.status, JSON.stringify(result)).toBe("graduated");
    // The stub relocated `backlog → active` (real `git mv`) in the current checkout.
    expect(await pathExists(join(h.repo, ".arc", "active", "meta-widget.md"))).toBe(true);
    expect(await pathExists(join(h.repo, ".arc", "backlog", "planned", "widget", "meta-widget.md"))).toBe(false);
    // The branch was cut in the CURRENT worktree (HEAD moved onto it) — no spawn.
    const { stdout: head } = await execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: h.repo });
    expect(head.trim()).toBe("plan/widget");
    expect(await pathExists(spawnWt)).toBe(false);
  });

  it<HarnessContext>("worktree-occupancy (in-place): graduating --here into a checkout already holding an active WU is rejected", async ({ h, signal }) => {
    // An active WU already occupies the *current* checkout on a different branch.
    // An in-place graduate would check the new branch out alongside it — the real
    // foot-gun (two metas in one checkout's `active/`), so it MUST reject.
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "active", "incumbent", "Active", "feat/incumbent"),
      { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "backlog/planned/widget", "widget", "Planning", "[none]"),
      { signal, env: inRepoEnv });

    const result = await runInProcessAt(h.repo, () =>
      runGraduate(
        buildExecutorContext({
          cwd: h.repo, io: h.io, identity: IDENTITY, teamMode: false,
          internalTemplateDir: getInternalTemplatePath(),
        }),
        {
          name: "widget",
          cls: "Light",
          inPlace: true,
          prepareTransaction: prepareTransaction(h, "widget", "in-place", h.repo),
        },
      ),
      { signal, env: inRepoEnv },
    );

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/active design unit|occupanc|one active/i);
    // No relocation happened — the stub is untouched.
    expect(await pathExists(join(h.repo, ".arc", "backlog", "planned", "widget", "meta-widget.md"))).toBe(true);
  });

  it<HarnessContext>("worktree-occupancy (spawn): graduating into a fresh worktree ignores an invoking-checkout occupant", async ({ h, signal }) => {
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "backlog/planned/widget", "widget", "Planning", "[none]"),
      { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["switch", "-c", "feat/incumbent"], { cwd: h.repo }),
      { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "active", "incumbent", "Active", "feat/incumbent"),
      { signal, env: inRepoEnv });
    const wt = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: "widget",
      branch: "plan/widget",
    });
    h.trackWorktree(wt);

    const result = await runInProcessAt(h.repo, () =>
      runGraduate(
        buildExecutorContext({
          cwd: h.repo, io: h.io, identity: IDENTITY, teamMode: false,
          internalTemplateDir: getInternalTemplatePath(),
        }),
        {
          name: "widget",
          cls: "Light",
          baseBranch: "main",
          locationTemplate: h.locationTemplate,
          repo: basename(h.repo),
          spawningIdentity: IDENTITY,
          prepareTransaction: prepareTransaction(h, "widget", "spawned", wt),
        },
      ),
      { signal, env: inRepoEnv },
    );

    if (result.status !== "graduated") throw new Error(JSON.stringify(result));
    expect(await pathExists(join(wt, ".arc", "active", "meta-widget.md"))).toBe(true);
    // The invoking checkout's active WU stays where it was; graduate did not add a second active meta there.
    expect(await pathExists(join(h.repo, ".arc", "active", "meta-incumbent.md"))).toBe(true);
    expect(await pathExists(join(h.repo, ".arc", "active", "meta-widget.md"))).toBe(false);
    expect(await pathExists(join(h.repo, ".arc", "backlog", "planned", "widget", "meta-widget.md"))).toBe(true);
  });

  it<HarnessContext>("refuse: an already-Active WU is refused as occupied (no mutation)", async ({ h, signal }) => {
    await runInProcessAt(h.repo, () =>
      commitMeta(h.repo, "active", "solo", "Active", "feat/solo"),
      { signal, env: defaultEnv });

    const dispatch = resolveStartDispatch(await indexOf(h.repo), "solo");
    expect(dispatch.arm).toBe("refuse");
    if (dispatch.arm !== "refuse") return;
    expect(dispatch.reason).toMatch(/occupied|already active/i);
  });

  it.for([
    ["Planning", "is already started"], ["Active", "is occupied"], ["Integrating", "is in review"],
  ] as const)(
    "refuses a live sibling in %s from a foreign checkout without minting another branch",
    async ([state, reason], context) => {
      const { h, signal } = context as TestContext & HarnessContext;
      const slug = `foreign-${state.toLowerCase()}`;
      const branch = `feat/${slug}`;
      const remote = `${h.repo}-origin.git`;
      h.trackDir(remote);
      await runInProcessAt(h.repo, () =>
        execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
        { signal, env: inRepoEnv });
      await execFileAsync("git", ["config", "gc.auto", "0"], { cwd: remote });
      await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: h.repo });
      await runInProcessAt(h.repo, () =>
        execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: h.repo }),
        { signal, env: inRepoEnv });
      await execFileAsync("git", ["config", "arc.identity", IDENTITY], { cwd: h.repo });
      await runInProcessAt(h.repo, () =>
        execFileAsync("git", ["switch", "-c", branch], { cwd: h.repo }),
        { signal, env: inRepoEnv });
      await runInProcessAt(h.repo, () =>
        commitMeta(h.repo, "active", slug, state, branch),
        { signal, env: inRepoEnv });
      await runInProcessAt(h.repo, () =>
        execFileAsync("git", ["push", "-u", "origin", branch], { cwd: h.repo }),
        { signal, env: inRepoEnv });
      await runInProcessAt(h.repo, () =>
        execFileAsync("git", ["switch", "main"], { cwd: h.repo }),
        { signal, env: inRepoEnv });

      const result = await runHandlerAt(h.repo, () => handleStart(slug, { yes: true },
        makeInteractionContext({ noInput: true, yes: "compatibility" })), { signal, env: inRepoEnv });

      expect(result.exitCode).toBe(1);
      expect(result.stdout + result.stderr).toContain(`\`${slug}\` ${reason}`);
      const { stdout: duplicateBranch } = await execFileAsync("git", ["branch", "--list", `plan/${slug}`], {
        cwd: h.repo,
      });
      expect(duplicateBranch.trim()).toBe("");
    },
  );

  it<HarnessContext>("fetches and refuses a live sibling that has never had a local remote-tracking ref", async ({ h, signal }) => {
    const slug = "never-fetched-sibling";
    const branch = `feat/${slug}`;
    const remote = `${h.repo}-origin.git`;
    const sibling = `${h.repo}-sibling`;
    const duplicateWorktree = resolveWorktreeLocation({
      template: h.locationTemplate,
      repo: basename(h.repo),
      name: slug,
      branch: `plan/${slug}`,
    });
    h.trackDir(remote);
    h.trackDir(sibling);
    h.trackWorktree(duplicateWorktree);
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]),
      { signal, env: inRepoEnv });
    await execFileAsync("git", ["config", "gc.auto", "0"], { cwd: remote });
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: h.repo });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["push", "-u", "origin", "main"], { cwd: h.repo }),
      { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () => execFileAsync("git", ["clone", remote, sibling]), { signal, env: inRepoEnv });
    await execFileAsync("git", ["config", "user.email", "test@test.com"], { cwd: sibling });
    await execFileAsync("git", ["config", "user.name", "Test User"], { cwd: sibling });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["switch", "-c", branch], { cwd: sibling }),
      { signal, env: inRepoEnv });
    await mkdir(join(sibling, ".arc", "active"), { recursive: true });
    await writeFile(join(sibling, ".arc", "active", `meta-${slug}.md`), metaFor(slug, "Active", branch));
    await runInProcessAt(h.repo, () => execFileAsync("git", ["add", ".arc"], { cwd: sibling }), { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["commit", "-m", "activate remote sibling"], { cwd: sibling }),
      { signal, env: inRepoEnv });
    await runInProcessAt(h.repo, () =>
      execFileAsync("git", ["push", "-u", "origin", branch], { cwd: sibling }),
      { signal, env: inRepoEnv });
    await execFileAsync("git", ["config", "arc.identity", IDENTITY], { cwd: h.repo });

    await expect(
      execFileAsync("git", ["show-ref", "--verify", `refs/remotes/origin/${branch}`], { cwd: h.repo }),
    ).rejects.toThrow();

    const result = await runHandlerAt(h.repo, () => handleStart(slug, { yes: true },
      makeInteractionContext({ noInput: true, yes: "compatibility" })), { signal, env: inRepoEnv });

    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toContain(`\`${slug}\` is occupied`);
    const { stdout: duplicateBranch } = await execFileAsync("git", ["branch", "--list", `plan/${slug}`], {
      cwd: h.repo,
    });
    expect(duplicateBranch.trim()).toBe("");
  });
});
