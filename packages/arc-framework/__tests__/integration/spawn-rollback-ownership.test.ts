/** Spawn compensation preserves changed claims and reports retained checkout recovery. */
import { resolvedWorktreePaths } from "../helpers/resolved-worktree-paths.js";
import { afterEach, expect, it } from "vitest";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createTempRepo, cleanupTempDir, makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { StartCommandInputSchema } from "../../src/handlers/start.js";
import { MaterializeCommandInputSchema } from "../../src/handlers/lifecycle.js";
import { runCreateNew, runGraduate } from "../../src/commands/start.js";
import { runMaterialize } from "../../src/lib/work-unit/verbs/materialize.js";
import { reconcileWorkUnitWorktree, nodeReconcileWorkUnitWorktreeFs } from "../../src/lib/work-unit/mutators/reconcile-work-unit-worktree.js";
import { IncompleteWorktreePreparationError } from "../../src/lib/work-unit/incomplete-worktree-preparation.js";
import { buildExecutorContext } from "../../src/lib/work-unit/executor-context.js";
import { createUserIOContext } from "../../src/lib/io-context.js";
import { readWorktreeMarker, resolveWorktreeMarkerPath, writeWorktreeOwnershipMarker } from "../../src/lib/git/worktree-marker.js";
import type { GitExec } from "../../src/lib/git/exec.js";

import { beginProjectionCommand, projectionProcessState } from "../../src/lib/store/projection/process-state.js";
import { timeLimit } from "../helpers/time-limit.js";

let root: string | undefined;
afterEach(async () => { beginProjectionCommand(); if (root !== undefined) await cleanupTempDir(root); root = undefined; });
const TIMEOUT_MS = timeLimit("derived43790ms");
async function fixture() {
  const cwd = root = await createTempRepo();
  const exec = makeGitExec(cwd);
  await exec("git", ["branch", "-M", "main"]);
  await exec("git", ["commit", "--allow-empty", "-m", "base"]);
  const h = createLifecycleHarness(), path = join(cwd, "checkout");
  const io = { ...createUserIOContext(), exec };
  const context = (git: GitExec = exec) => buildExecutorContext({ cwd, io: { ...io, exec: git }, store: h.store,
    projectId: async () => "repo", identity: "starter", teamMode: false, internalTemplateDir: "/templates" });
  const input = StartCommandInputSchema.parse({ name: "demo" });
  const params = { name: input.name!, spawningIdentity: "starter", baseBranch: "main", locationTemplate: path,
    repo: "repo", primaryWorktreePath: cwd };
  const configure = async (script = "") => {
    await mkdir(join(cwd, ".arc/system"), { recursive: true });
    await writeFile(join(cwd, ".arc/system/arc-config.yml"),
      `branch.base: main\nworktree.location_template: ${path}\nworktree.post_create: '${script}'\n`);
  };
  const changeClaim = async () => {
    await writeWorktreeOwnershipMarker(path, { createdByArc: true, createdFor: { kind: "work-unit", name: "other" },
      spawningIdentity: "other-owner" });
    await writeFile(join(path, "owner-work"), "preserve these uncommitted bytes\n");
    return readFile(resolveWorktreeMarkerPath(path));
  };
  const retained = async (marker: Buffer) => {
    expect(await readFile(resolveWorktreeMarkerPath(path))).toEqual(marker);
    expect(await readFile(join(path, "owner-work"), "utf8")).toBe("preserve these uncommitted bytes\n");
    expect(resolvedWorktreePaths((await exec("git", ["worktree", "list", "--porcelain", "-z"])).stdout)).toContain(resolve(path));
  };
  const repair = () => exec("git", ["worktree", "remove", "--force", path]);
  return { ...h, cwd, exec, io, context, path, params, configure, changeClaim, retained, repair };
}

it("materializes a newly created work unit after binding its final marker", async () => {
  const h = await fixture(); await h.configure();
  projectionProcessState().materializeSpawn = async checkout => {
    const marker = await readWorktreeMarker(checkout);
    const subject = marker.kind === "present" ? marker.marker.createdFor : undefined;
    if (subject?.kind !== "work-unit" || subject.uid === undefined) return;
    await mkdir(join(checkout, ".arc/system/.local"), { recursive: true });
    await writeFile(join(checkout, ".arc/system/.local/final-materialization"), subject.uid);
  };
  const input = StartCommandInputSchema.parse({ name: "demo", new: true });
  expect(await runCreateNew({ store: h.store, io: h.io, internalTemplateDir: "/templates" },
    { name: input.name, worktreePath: h.cwd, identity: "starter" })).toMatchObject({ ok: true });
  const listing = lifecycleSuccess(await h.store.list({ family: "work-item", kind: "work-item/meta" }));
  if (listing.status !== "complete") throw new Error("Missing created work unit");
  const owner = listing.records[0]?.reference.owner;
  if (owner?.type !== "work-item" || owner.uid === undefined) throw new Error("Missing created owner");
  expect(await readFile(join(h.path, ".arc/system/.local/final-materialization"), "utf8")).toBe(owner.uid);
}, TIMEOUT_MS);

it("preserves a changed spawned graduation claim after batch refusal and graduates after owner repair", async () => {
  const h = await fixture();
  const meta = await h.seedMeta("demo", { state: "Planning", owner: "previous", currentWorkflow: "draft-design" },
    { kind: "backlog", commitment: "planned" });
  const batch = h.store.batch.bind(h.store);
  let marker: Buffer | undefined;
  h.store.batch = async () => {
    marker = await h.changeClaim();
    return { status: "refused", refusal: { code: "version-conflict", class: "recoverable", condition: "Moved concurrently",
      records: [meta.reference], remedy: { text: "Retry start" } } };
  };
  expect(await runGraduate(h.context(), h.params)).toMatchObject({ status: "rejected",
    recovery: { kind: "rollback", repair: expect.stringMatching(/owner.*preserve/isu), retryAfterRepair: [["arc", "start", "demo"]] } });
  await h.retained(marker!);
  expect(lifecycleSuccess(await h.store.read({ reference: meta.reference }))).toEqual(meta);
  h.store.batch = batch;
  await h.repair();
  expect(await runGraduate(h.context(), h.params)).toMatchObject({ status: "graduated", worktreePath: h.path });
}, TIMEOUT_MS);

it.each(["untracked", "commit", "unobservable"] as const)("preserves %s work under the original graduation claim and retries after owner repair", async (change) => {
  const h = await fixture();
  const meta = await h.seedMeta("demo", { state: "Planning", currentWorkflow: "draft-design" },
    { kind: "backlog", commitment: "planned" });
  const batch = h.store.batch.bind(h.store);
  let changed = false, marker: Buffer | undefined, tip: string | undefined;
  const exec: GitExec = async (command, args, options) => {
    if (changed && change === "unobservable" && command === "git" && args[0] === "rev-parse" && options?.cwd === h.path) {
      throw makeGitProcessError({ command, args, exitCode: 128, stderr: "checkout observation unavailable" });
    }
    return h.exec(command, args, options);
  };
  h.store.batch = async () => {
    marker = await readFile(resolveWorktreeMarkerPath(h.path));
    await writeFile(join(h.path, "owner-work"), "preserve these uncommitted bytes\n");
    if (change === "commit") {
      await h.exec("git", ["add", "owner-work"], { cwd: h.path });
      await h.exec("git", ["commit", "-m", "owner work"], { cwd: h.path });
      tip = (await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout;
    }
    changed = true;
    return { status: "refused", refusal: { code: "version-conflict", class: "recoverable", condition: "Moved concurrently",
      records: [meta.reference], remedy: { text: "Retry start" } } };
  };
  expect(await runGraduate(h.context(exec), h.params)).toMatchObject({ status: "rejected", recovery: { kind: "rollback" } });
  await h.retained(marker!);
  if (tip !== undefined) expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout).toBe(tip);
  expect(lifecycleSuccess(await h.store.read({ reference: meta.reference }))).toEqual(meta);
  changed = false; h.store.batch = batch; await h.repair();
  expect(await runGraduate(h.context(exec), h.params)).toMatchObject({ status: "graduated" });
}, TIMEOUT_MS);

it("preserves a detached commit made before graduation observes its fresh checkout and retries after owner repair", async () => {
  const h = await fixture();
  const meta = await h.seedMeta("demo", { state: "Planning", currentWorkflow: "draft-design" },
    { kind: "backlog", commitment: "planned" });
  const batch = h.store.batch.bind(h.store);
  let inject = true, tip: string | undefined;
  const exec: GitExec = async (command, args, options) => {
    const result = await h.exec(command, args, options);
    if (inject && command === "git" && args[0] === "worktree" && args[1] === "add") {
      await writeFile(join(h.path, "owner-work"), "preserve this committed work\n");
      await h.exec("git", ["add", "owner-work"], { cwd: h.path });
      await h.exec("git", ["commit", "-m", "owner work"], { cwd: h.path });
      tip = (await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout;
    }
    return result;
  };
  h.store.batch = async () => ({ status: "refused", refusal: { code: "version-conflict", class: "recoverable",
    condition: "Moved concurrently", records: [meta.reference], remedy: { text: "Retry start" } } });
  expect(await runGraduate(h.context(exec), h.params)).toMatchObject({ status: "rejected",
    recovery: { kind: "rollback", repair: expect.stringMatching(/owner.*preserve/isu), retryAfterRepair: [["arc", "start", "demo"]] } });
  expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout).toBe(tip);
  expect(await readFile(join(h.path, "owner-work"), "utf8")).toBe("preserve this committed work\n");
  expect(resolvedWorktreePaths((await h.exec("git", ["worktree", "list", "--porcelain", "-z"])).stdout)).toContain(resolve(h.path));
  expect(lifecycleSuccess(await h.store.read({ reference: meta.reference }))).toEqual(meta);
  await h.exec("git", ["branch", "recovered-owner", tip!.trim()]);
  inject = false; h.store.batch = batch; await h.repair();
  expect(await runGraduate(h.context(exec), h.params)).toMatchObject({ status: "graduated" });
  expect((await h.exec("git", ["rev-parse", "recovered-owner"])).stdout).toBe(tip);
}, TIMEOUT_MS);

it.each(["created", "existing"] as const)("preserves a %s branch advanced before the first spawned checkout observation", async (branchMode) => {
  const h = await fixture();
  if (branchMode === "existing") {
    await h.exec("git", ["switch", "-c", "feat/demo"]);
    await h.exec("git", ["commit", "--allow-empty", "-m", "existing branch work"]);
    await h.exec("git", ["switch", "main"]);
    await h.exec("git", ["tag", "feat/demo", "main"]);
  }
  let inject = true, tip: string | undefined;
  const exec: GitExec = async (command, args, options) => {
    const result = await h.exec(command, args, options);
    if (inject && command === "git" && args[0] === "worktree" && args[1] === "add") {
      await writeFile(join(h.path, "owner-work"), "preserve this committed work\n");
      await h.exec("git", ["add", "owner-work"], { cwd: h.path });
      await h.exec("git", ["commit", "-m", "owner work"], { cwd: h.path });
      tip = (await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout;
    }
    return result;
  };
  const input = StartCommandInputSchema.parse({ name: "demo" });
  const op = { mutation: "spawn" as const, branch: `feat/${input.name}`, createBranch: branchMode === "created",
    base: "main", locationTemplate: h.path, repo: "repo", wuName: input.name!, holder: { kind: "creation" as const, slug: input.name! }, spawningIdentity: "starter" };
  const ctx = { exec, store: h.store, fs: nodeReconcileWorkUnitWorktreeFs, chdir: () => undefined };
  await expect(reconcileWorkUnitWorktree(ctx, { ...op, postCreateScript: "exit 7" }))
    .rejects.toBeInstanceOf(IncompleteWorktreePreparationError);
  expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout).toBe(tip);
  expect((await h.exec("git", ["rev-parse", "refs/heads/feat/demo"])).stdout).toBe(tip);
  expect(await readFile(join(h.path, "owner-work"), "utf8")).toBe("preserve this committed work\n");
  inject = false; await h.repair();
  expect(await reconcileWorkUnitWorktree(ctx, { ...op, createBranch: false })).toMatchObject({ mutation: "spawn", branch: "feat/demo" });
  expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout).toBe(tip);
}, TIMEOUT_MS);

it("pins a fresh detached checkout to its selected base before the base branch advances", async () => {
  const h = await fixture();
  await h.seedMeta("demo", { state: "Planning", currentWorkflow: "draft-design" }, { kind: "backlog", commitment: "planned" });
  const selected = (await h.exec("git", ["rev-parse", "HEAD"])).stdout;
  const exec: GitExec = async (command, args, options) => {
    if (command === "git" && args[0] === "worktree" && args[1] === "add") {
      await h.exec("git", ["commit", "--allow-empty", "-m", "base advanced"]);
    }
    return h.exec(command, args, options);
  };
  expect(await runGraduate(h.context(exec), h.params)).toMatchObject({ status: "graduated" });
  expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout).toBe(selected);
  expect((await h.exec("git", ["rev-parse", "main"])).stdout).not.toBe(selected);
}, TIMEOUT_MS);

it("preserves new work under an unchanged create-new claim and creates after owner repair", async () => {
  const h = await fixture(); await h.configure();
  const batch = h.store.batch.bind(h.store);
  let marker: Buffer | undefined;
  h.store.batch = async (input) => {
    marker = await readFile(resolveWorktreeMarkerPath(h.path));
    await writeFile(join(h.path, "owner-work"), "preserve these uncommitted bytes\n");
    return { status: "refused", refusal: { code: "version-conflict", class: "recoverable", condition: "Scaffold refused",
      records: input.writes.map((operation) => operation.reference), remedy: { text: "Retry start" } } };
  };
  const input = StartCommandInputSchema.parse({ name: "demo", new: true });
  const params = { name: input.name, worktreePath: h.cwd, identity: "starter" };
  const ctx = { store: h.store, io: h.io, internalTemplateDir: "/templates" };
  expect(await runCreateNew(ctx, params)).toMatchObject({ ok: false, reason: expect.stringContaining("owner") });
  await h.retained(marker!);
  expect(h.store.state.records.size).toBe(0);
  h.store.batch = batch; await h.repair();
  expect(await runCreateNew(ctx, params)).toMatchObject({ ok: true });
}, TIMEOUT_MS);

it.each(["untracked", "commit"] as const)("preserves %s work and its created branch after failed provisioning", async (change) => {
  const h = await fixture();
  let marker: Buffer | undefined, tip: string | undefined;
  const exec: GitExec = async (command, args, options) => {
    if (command === "sh" || command === "cmd.exe") {
      marker = await readFile(resolveWorktreeMarkerPath(h.path));
      await writeFile(join(h.path, "owner-work"), "preserve these uncommitted bytes\n");
      if (change === "commit") {
        await h.exec("git", ["add", "owner-work"], { cwd: h.path });
        await h.exec("git", ["commit", "-m", "owner work"], { cwd: h.path });
      }
      tip = (await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout;
    }
    return h.exec(command, args, options);
  };
  const input = StartCommandInputSchema.parse({ name: "demo" });
  const op = { mutation: "spawn" as const, branch: `feat/${input.name}`, base: "main", locationTemplate: h.path,
    repo: "repo", wuName: input.name!, holder: { kind: "creation" as const, slug: input.name! }, spawningIdentity: "starter", primaryWorktreePath: h.cwd };
  const ctx = { exec, store: h.store, fs: nodeReconcileWorkUnitWorktreeFs, chdir: () => undefined };
  await expect(reconcileWorkUnitWorktree(ctx, { ...op, postCreateScript: "exit 7" })).rejects.toBeInstanceOf(IncompleteWorktreePreparationError);
  await h.retained(marker!);
  expect((await h.exec("git", ["rev-parse", "refs/heads/feat/demo"])).stdout).toBe(tip);
  await h.repair(); await h.exec("git", ["branch", "-D", "feat/demo"]);
  expect(await reconcileWorkUnitWorktree(ctx, op)).toMatchObject({ mutation: "spawn", branch: "feat/demo" });
}, TIMEOUT_MS);

it("preserves a created branch advanced between checkout cleanup and ref deletion", async () => {
  const h = await fixture();
  await h.exec("git", ["switch", "-c", "owner"]);
  await h.exec("git", ["commit", "--allow-empty", "-m", "owner work"]);
  const tip = (await h.exec("git", ["rev-parse", "HEAD"])).stdout;
  await h.exec("git", ["switch", "main"]);
  let moved = false;
  const exec: GitExec = async (command, args, options) => {
    const result = await h.exec(command, args, options);
    if (command === "git" && args[0] === "worktree" && args[1] === "remove") {
      await h.exec("git", ["update-ref", "refs/heads/feat/demo", tip]); moved = true;
    }
    return result;
  };
  const input = StartCommandInputSchema.parse({ name: "demo" });
  const ctx = { exec, store: h.store, fs: nodeReconcileWorkUnitWorktreeFs, chdir: () => undefined };
  await expect(reconcileWorkUnitWorktree(ctx, { mutation: "spawn", branch: `feat/${input.name}`, base: "main",
    locationTemplate: h.path, repo: "repo", wuName: input.name!, holder: { kind: "creation" as const, slug: input.name! }, spawningIdentity: "starter", postCreateScript: "exit 7" }))
    .rejects.toThrow();
  expect(moved).toBe(true);
  expect((await h.exec("git", ["rev-parse", "refs/heads/feat/demo"])).stdout).toBe(tip);
  await h.exec("git", ["branch", "-D", "feat/demo"]);
  expect(await reconcileWorkUnitWorktree({ ...ctx, exec: h.exec }, { mutation: "spawn", branch: "feat/demo", base: "main",
    locationTemplate: h.path, repo: "repo", wuName: "demo", holder: { kind: "creation", slug: "demo" }, spawningIdentity: "starter" })).toMatchObject({ mutation: "spawn" });
}, TIMEOUT_MS);

it("removes an unchanged failed spawn and its created branch, then provisions on retry", async () => {
  const h = await fixture(), input = StartCommandInputSchema.parse({ name: "demo" });
  const op = { mutation: "spawn" as const, branch: `feat/${input.name}`, base: "main", locationTemplate: h.path,
    repo: "repo", wuName: input.name!, holder: { kind: "creation" as const, slug: input.name! }, spawningIdentity: "starter" };
  const ctx = { exec: h.exec, store: h.store, fs: nodeReconcileWorkUnitWorktreeFs, chdir: () => undefined };
  await expect(reconcileWorkUnitWorktree(ctx, { ...op, postCreateScript: "exit 7" })).rejects.toThrow("post_create failed");
  expect(await stat(h.path).catch(() => null)).toBeNull();
  expect((await h.exec("git", ["branch", "--list", "feat/demo"])).stdout).toBe("");
  expect(await reconcileWorkUnitWorktree(ctx, op)).toMatchObject({ mutation: "spawn", branch: "feat/demo" });
}, TIMEOUT_MS);

it("removes its unchanged spawned graduation claim after batch refusal and graduates on retry", async () => {
  const h = await fixture();
  const meta = await h.seedMeta("demo", { state: "Planning", currentWorkflow: "draft-design" },
    { kind: "backlog", commitment: "planned" });
  const batch = h.store.batch.bind(h.store);
  h.store.batch = async () => ({ status: "refused", refusal: { code: "version-conflict", class: "recoverable",
    condition: "Moved concurrently", records: [meta.reference], remedy: { text: "Retry start" } } });
  expect(await runGraduate(h.context(), h.params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("Moved concurrently") });
  expect(await stat(h.path).catch(() => null)).toBeNull();
  expect(resolvedWorktreePaths((await h.exec("git", ["worktree", "list", "--porcelain", "-z"])).stdout)).not.toContain(resolve(h.path));
  expect(lifecycleSuccess(await h.store.read({ reference: meta.reference }))).toEqual(meta);
  h.store.batch = batch;
  expect(await runGraduate(h.context(), h.params)).toMatchObject({ status: "graduated" });
}, TIMEOUT_MS);

it("preserves a claim changed during failed provisioning and graduates after owner repair", async () => {
  const h = await fixture();
  const meta = await h.seedMeta("demo", { state: "Planning", currentWorkflow: "draft-design" },
    { kind: "backlog", commitment: "planned" });
  let marker: Buffer | undefined;
  const ctx = h.context();
  const exec: GitExec = async (command, args, options) => {
    if (command === "sh" || command === "cmd.exe") marker = await h.changeClaim();
    return h.exec(command, args, options);
  };
  expect(await runGraduate(h.context(exec), { ...h.params, postCreateScript: "exit 7" }))
    .toMatchObject({ status: "rejected", recovery: { kind: "rollback" } });
  await h.retained(marker!);
  expect(lifecycleSuccess(await h.store.read({ reference: meta.reference }))).toEqual(meta);
  await h.repair();
  expect(await runGraduate(ctx, h.params)).toMatchObject({ status: "graduated" });
}, TIMEOUT_MS);

it("preserves a changed create-new claim after scaffold refusal and creates after owner repair", async () => {
  const h = await fixture(); await h.configure();
  const batch = h.store.batch.bind(h.store);
  let marker: Buffer | undefined;
  h.store.batch = async (input) => {
    marker = await h.changeClaim();
    return { status: "refused", refusal: { code: "version-conflict", class: "recoverable", condition: "Scaffold refused",
      records: input.writes.map((operation) => operation.reference), remedy: { text: "Retry start" } } };
  };
  const input = StartCommandInputSchema.parse({ name: "demo", new: true });
  const params = { name: input.name, worktreePath: h.cwd, identity: "starter" };
  const ctx = { store: h.store, io: h.io, internalTemplateDir: "/templates" };
  const first = await runCreateNew(ctx, params);
  expect(first).toMatchObject({ ok: false, reason: expect.stringContaining(h.path) });
  await h.retained(marker!);
  expect(h.store.state.records.size).toBe(0);
  h.store.batch = batch; await h.repair();
  expect(await runCreateNew(ctx, params)).toMatchObject({ ok: true, value: { worktreePath: h.path } });
}, TIMEOUT_MS);

it.each(["create-new", "materialize"] as const)("reports retained cleanup and repairs before retrying %s", async (verb) => {
  const h = await fixture(); await h.configure("exit 7");
  const meta = verb === "materialize" ? await h.seedMeta("demo", { state: "Planning", owner: "starter", currentWorkflow: "draft-design" }) : undefined;
  let blocked = true;
  const exec: GitExec = async (command, args, options) => {
    if (blocked && command === "git" && args[0] === "worktree" && args[1] === "remove") {
      throw makeGitProcessError({ command, args, exitCode: 128, stderr: "cleanup blocked by owner" });
    }
    return h.exec(command, args, options);
  };
  const start = StartCommandInputSchema.parse({ name: "demo", new: true });
  const materialize = MaterializeCommandInputSchema.parse({ slug: "demo" });
  const run = (script?: string) => verb === "create-new"
    ? runCreateNew({ store: h.store, io: { ...h.io, exec }, internalTemplateDir: "/templates" },
      { name: start.name, worktreePath: h.cwd, identity: "starter" })
    : runMaterialize(h.context(exec), { ...h.params, name: materialize.slug!, identity: "starter", postCreateScript: script });
  const first = await run("exit 7");
  expect(first).toMatchObject({ reason: expect.stringContaining(h.path) });
  expect(first).toMatchObject({ reason: expect.stringMatching(/cleanup blocked by owner/isu) });
  expect(first).toMatchObject({ reason: expect.stringMatching(/inspect.*git worktree list.*owner.*retry/isu) });
  expect(first).toMatchObject({ reason: expect.stringContaining(verb === "create-new"
    ? "'arc' 'start' 'demo' '--new'" : "'arc' 'materialize' 'demo'") });
  expect(await stat(h.path)).toBeDefined();
  if (meta !== undefined) expect(lifecycleSuccess(await h.store.read({ reference: meta.reference }))).toEqual(meta);
  else expect(h.store.state.records.size).toBe(0);
  expect(await run("exit 7")).toMatchObject(verb === "create-new"
    ? { reason: expect.stringMatching(/collision|already held/isu) }
    : { status: "rejected", reason: expect.stringContaining("run arc pause demo --reason <text>, then arc locus release") });
  blocked = false; await h.repair(); await h.configure();
  expect(await run()).toMatchObject(verb === "create-new" ? { ok: true } : { status: "materialized" });
}, TIMEOUT_MS);
