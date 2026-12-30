/** Real checkout placement and refusal rollback for store-held work units. */
import { afterEach, describe, expect, it } from "vitest";
import { mkdir, rm, stat, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createTempRepo, cleanupTempDir, makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { runGraduate, runCreateNew } from "../../src/commands/start.js";
import { buildExecutorContext } from "../../src/lib/work-unit/executor-context.js";
import { createUserIOContext } from "../../src/lib/io-context.js";
import { PROJECTION_LOCK_REASON } from "../../src/lib/git/worktree-removal.js";
import { readWorktreeLock } from "../helpers/worktree-lock.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { readWorktreeMarker, writeWorktreeOwnershipMarker, resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { runActivate } from "../../src/lib/work-unit/verbs/activate-deactivate.js";
import { runMaterialize } from "../../src/lib/work-unit/verbs/materialize.js";
import { buildStoreCurrentWuReconcile } from "../../src/lib/work-unit/store-current-wu-reconcile.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { parseMetaRecord } from "../../src/lib/active/meta-reader.js";
import { timeLimit } from "../helpers/time-limit.js";
import { toForwardSlash } from "../../src/lib/fs.js";

let root: string | undefined;
afterEach(async () => { if (root !== undefined) await cleanupTempDir(root); root = undefined; });
const timeout = timeLimit("derived43790ms");
async function fixture() {
  root = await createTempRepo(); const exec = makeGitExec(root);
  await exec("git", ["branch", "-M", "main"]); await writeFile(join(root, "base"), "base\n");
  await exec("git", ["add", "base"]); await exec("git", ["commit", "-m", "base"]);
  const base = (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("demo", { state: "Planning", owner: "previous", workClass: "Novel", currentWorkflow: "draft-design" }, { kind: "backlog", commitment: "planned" });
  const io = { ...createUserIOContext(), exec };
  const ctx = buildExecutorContext({ cwd: root, io, store: h.store, projectId: async () => "repo", identity: "starter", teamMode: false, internalTemplateDir: "/templates" });
  const path = join(root, "checkout");
  return { ...h, root, ctx, io, exec, base, meta, path,
    params: { name: "demo", spawningIdentity: "starter", baseBranch: "main", locationTemplate: path, repo: "repo", primaryWorktreePath: root } };
}
describe("store-backed start checkouts", () => {
  it.each([false, true])("graduates --here with ahead-of-base HEAD, detached=%s, without changing its coordinate", async (detached) => {
    const h = await fixture(); await h.exec("git", ["switch", "-c", "person"]);
    await writeFile(join(h.root, "ahead"), "ahead\n"); await h.exec("git", ["add", "ahead"]); await h.exec("git", ["commit", "-m", "ahead"]);
    if (detached) await h.exec("git", ["switch", "--detach"]);
    const before = (await h.exec("git", ["rev-parse", "HEAD"])).stdout;
    expect(await runGraduate(h.ctx, { name: "demo", inPlace: true, spawningIdentity: "starter" })).toMatchObject({ status: "graduated", previousOwner: "previous", branch: null });
    expect((await h.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(before);
    const branch = await h.exec("git", ["symbolic-ref", "--quiet", "HEAD"]).then((r) => r.stdout, () => null);
    expect(branch).toBe(detached ? null : "refs/heads/person");
    expect((await h.exec("git", ["branch", "--list", "plan/*"])).stdout).toBe("");
    expect(parseMetaRecord(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).content).owner).toBe("starter");
  }, timeout);
  it("graduates --here in a checkout another tool placed and leaves that checkout unlocked", async () => {
    const h = await fixture(); const placed = join(h.root, "placed");
    await h.exec("git", ["worktree", "add", "--detach", placed, "main"]);
    const ctx = buildExecutorContext({ cwd: placed, io: { ...h.io, exec: makeGitExec(placed) }, store: h.store,
      projectId: async () => "repo", identity: "starter", teamMode: false, internalTemplateDir: "/templates" });
    expect(await runGraduate(ctx, { name: "demo", inPlace: true, spawningIdentity: "starter" })).toMatchObject({ status: "graduated" });
    expect(await readWorktreeLock(h.exec, placed)).toBeUndefined();
  }, timeout);
  it("graduates into a detached checkout locked with the projection's reason", async () => {
    const h = await fixture();
    expect(await runGraduate(h.ctx, h.params)).toMatchObject({ status: "graduated", worktreePath: h.path, metaPath: ".arc/active/current/meta-demo.md" });
    expect(await readWorktreeLock(h.exec, h.path)).toBe(PROJECTION_LOCK_REASON);
  }, timeout);
  it("refuses unreadable destination layout before committing graduation and succeeds after repair", async () => {
    const h = await fixture();
    await writeFile(join(h.root, ".git", "info", "exclude"), ".arc/system/arc-config.yml\n");
    const reconcile = h.ctx.reconcileWorkUnitWorktree;
    const ctx = { ...h.ctx, reconcileWorkUnitWorktree: async (op: Parameters<typeof reconcile>[0]) => {
      const result = await reconcile(op);
      if (result.mutation === "spawn") {
        const config = join(result.worktreePath, ".arc", "system", "arc-config.yml");
        await writeFile(config, "branch.protection: invalid\n");
      }
      return result;
    } };
    expect(await runGraduate(ctx, h.params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("configuration") });
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
    expect(await stat(h.path).catch(() => null)).toBeNull();
    expect(await runGraduate(h.ctx, h.params)).toMatchObject({ status: "graduated", metaPath: ".arc/active/current/meta-demo.md" });
  }, timeout);
  it.each([undefined, PROJECTION_LOCK_REASON])("repairs a folderless detached target before graduation, lock=%s", async (lock) => {
    const h = await fixture(); await h.exec("git", ["worktree", "add", "--detach", h.path, "main"]);
    if (lock !== undefined) await h.exec("git", ["worktree", "lock", "--reason", lock, h.path]);
    await rm(h.path, { recursive: true });
    expect(await runGraduate(h.ctx, h.params)).toMatchObject({ status: "graduated", worktreePath: h.path, branch: null });
    expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout.trim()).toBe(h.base);
    expect(await h.exec("git", ["symbolic-ref", "--quiet", "HEAD"], { cwd: h.path }).catch(() => null)).toBeNull();
    expect(await readWorktreeMarker(h.path)).toMatchObject({ kind: "present", marker: { spawnedByArc: true } });
    expect((await h.exec("git", ["branch", "--list", "plan/*"])).stdout).toBe("");
  }, timeout);
  it("refuses a foreign target lock before the store write and preserves the lock", async () => {
    const h = await fixture(); await h.exec("git", ["worktree", "add", "--detach", h.path, "main"]);
    await h.exec("git", ["worktree", "lock", "--reason", "operator", h.path]); await rm(h.path, { recursive: true });
    const result = await runGraduate(h.ctx, h.params);
    expect(result.status).toBe("rejected");
    expect(result.status === "rejected" ? toForwardSlash(result.reason) : undefined)
      .toContain(`git worktree unlock '${toForwardSlash(h.path)}'`);
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).version).toEqual(h.meta.version);
    expect((await h.exec("git", ["worktree", "list", "--porcelain"])).stdout).toContain("locked operator");
    expect(await stat(h.path).catch(() => null)).toBeNull();
  }, timeout);
  it("creates a new detached Planning checkout without a planning branch, artifacts, or notes", async () => {
    const h = await fixture(); const system = join(h.root, ".arc", "system"); await mkdir(system, { recursive: true });
    await writeFile(join(system, "arc-config.yml"), `branch.base: main\nworktree.location_template: ${h.path}\n`);
    expect(await runCreateNew({ store: h.store, io: h.io, internalTemplateDir: "/templates" }, { name: "fresh", worktreePath: h.root, identity: "starter" })).toMatchObject({ ok: true, value: { branch: null, worktreePath: h.path } });
    expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout.trim()).toBe(h.base);
    expect(await h.exec("git", ["symbolic-ref", "--quiet", "HEAD"], { cwd: h.path }).catch(() => null)).toBeNull();
    expect((await h.exec("git", ["branch", "--list", "plan/*"])).stdout).toBe("");
    expect(await stat(join(h.path, ".arc", "active")).catch(() => null)).toBeNull();
    expect(await stat(join(h.path, ".arc", "user")).catch(() => null)).toBeNull();
    const lookup = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("fresh") }));
    expect(parseMetaRecord(lifecycleSuccess(await h.store.read({ reference: lookup.reference })).content)).toMatchObject({ state: "Planning", owner: "starter", branch: null });
  }, timeout);
  it("rolls back create-new's detached checkout when the operational creation refuses", async () => {
    const h = await fixture(); const system = join(h.root, ".arc", "system"); await mkdir(system, { recursive: true });
    await writeFile(join(system, "arc-config.yml"), `branch.base: main\nworktree.location_template: ${h.path}\n`);
    const before = (await h.exec("git", ["rev-parse", "HEAD"])).stdout;
    expect(await runCreateNew({ store: h.store, io: h.io, internalTemplateDir: "/templates" }, { name: "demo", worktreePath: h.root, identity: "starter" })).toMatchObject({ ok: false, reason: expect.stringContaining("scaffold") });
    expect(await stat(h.path).catch(() => null)).toBeNull();
    expect((await h.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(before);
    expect((await h.exec("git", ["branch", "--list", "plan/*"])).stdout).toBe("");
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).version).toEqual(h.meta.version);
  }, timeout);
  it("spawns create-new's detached checkout at the configured base and runs its provisioning hook there", async () => {
    const h = await fixture(); const system = join(h.root, ".arc", "system"); await mkdir(system, { recursive: true });
    await h.exec("git", ["switch", "-c", "develop"]); await h.exec("git", ["commit", "--allow-empty", "-m", "develop"]);
    const develop = (await h.exec("git", ["rev-parse", "HEAD"])).stdout.trim(); await h.exec("git", ["switch", "main"]);
    await writeFile(join(system, "arc-config.yml"),
      `branch.base: develop\nworktree.location_template: ${h.path}\nworktree.post_create: 'git tag provisioned'\n`);
    expect(await runCreateNew({ store: h.store, io: h.io, internalTemplateDir: "/templates" }, { name: "fresh", worktreePath: h.root, identity: "starter" }))
      .toMatchObject({ ok: true, value: { branch: null, worktreePath: h.path, wuName: "fresh" } });
    expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout.trim()).toBe(develop);
    expect((await h.exec("git", ["rev-parse", "provisioned"])).stdout.trim()).toBe(develop);
  }, timeout);
  it("refuses create-new when the detached spawn fails, leaving the occupied location and the store unchanged", async () => {
    const h = await fixture(); const system = join(h.root, ".arc", "system"); await mkdir(system, { recursive: true });
    await writeFile(join(system, "arc-config.yml"), `branch.base: main\nworktree.location_template: ${h.path}\n`);
    await mkdir(h.path, { recursive: true }); await writeFile(join(h.path, "occupant"), "kept\n");
    const before = await h.store.version();
    expect(await runCreateNew({ store: h.store, io: h.io, internalTemplateDir: "/templates" }, { name: "fresh", worktreePath: h.root, identity: "starter" }))
      .toMatchObject({ ok: false, reason: expect.stringContaining("could not spawn the worktree") });
    expect(await readFile(join(h.path, "occupant"), "utf8")).toBe("kept\n");
    expect(await h.store.version()).toEqual(before);
  }, timeout);
});

it.each(["start", "materialize", "materialize-without-base-refs"])("activates from a refreshed base after %s even when local main is older", async (placement) => {
  const h = await fixture(); const remote = join(h.root, ".git", "remote.git");
  await h.exec("git", ["init", "--bare", remote]); await h.exec("git", ["remote", "add", "origin", remote]);
  await writeFile(join(h.root, "new-base"), "new base content\n"); await h.exec("git", ["add", "new-base"]);
  await h.exec("git", ["commit", "-m", "new base"]); const refreshed = (await h.exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  await h.exec("git", ["push", "origin", "main"]); await h.exec("git", ["reset", "--hard", h.base]);
  await h.exec("git", ["update-ref", "refs/remotes/origin/main", h.base]);
  if (placement === "start") expect(await runGraduate(h.ctx, h.params)).toMatchObject({ status: "graduated" });
  else {
    lifecycleSuccess(await h.store.write({ ...recordPut(h.meta, { placement: { kind: "active" } }), provenance: { verb: "start", lifecycleAction: "start" } }));
    const materialized = await runMaterialize(h.ctx, { ...h.params, identity: "previous" });
    expect(materialized, JSON.stringify(materialized)).toMatchObject({ status: "materialized" });
  }
  const exec = makeGitExec(h.path);
  expect((await exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(placement === "start" ? h.base : refreshed);
  if (placement === "materialize-without-base-refs") {
    await exec("git", ["update-ref", "-d", "refs/heads/main"]);
    await exec("git", ["update-ref", "-d", "refs/remotes/origin/main"]);
  }
  expect(await runActivate({ ...h.ctx, cwd: h.path, exec, projectId: async () => "repo", currentWuReconcile: buildStoreCurrentWuReconcile(h.path, h.store) },
    { name: "demo", toBranch: "feat/demo", baseBranch: "main", nextAction: "Begin work" })).toMatchObject({ status: "activated" });
  expect((await exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(refreshed);
  expect(await readFile(join(h.path, "new-base"), "utf8")).toBe("new base content\n");
  if (placement !== "materialize-without-base-refs") expect((await exec("git", ["rev-parse", "refs/heads/main"])).stdout.trim()).toBe(h.base);
}, timeout);

it("retains failed spawn-cleanup evidence before occupation returns and graduates after owner repair", async () => {
  const h = await fixture();
  let concurrent: Buffer | undefined;
  const exec: typeof h.exec = async (command, args, options) => {
    if (command === "git" && args[0] === "worktree" && args[1] === "remove") {
      await writeWorktreeOwnershipMarker(h.path, { createdByArc: true,
        createdFor: { kind: "work-unit", name: "other" }, spawningIdentity: "other-owner" });
      concurrent = await readFile(resolveWorktreeMarkerPath(h.path));
      throw makeGitProcessError({ command, args, exitCode: 128, stderr: "spawn cleanup blocked by owner" });
    }
    return h.exec(command, args, options);
  };
  const ctx = buildExecutorContext({ cwd: h.root, io: { ...h.io, exec }, store: h.store, projectId: async () => "repo",
    identity: "starter", teamMode: false, internalTemplateDir: "/templates" });
  const result = await runGraduate(ctx, { ...h.params, postCreateScript: "exit 7" });
  expect(result).toMatchObject({ status: "rejected", reason: expect.stringContaining("post_create failed"),
    recovery: { kind: "rollback", failures: [{ step: "occupy-planning-checkout", reason: expect.stringContaining("spawn cleanup blocked by owner") }],
      inspect: [["arc", "locus", "--json"], ["git", "worktree", "list", "--porcelain"]],
      repair: expect.stringMatching(/owner.*preserve/isu), retryAfterRepair: [["arc", "start", "demo"]] } });
  if (result.status !== "rejected") throw new Error("Expected rejected preparation");
  expect(result.recovery?.failures[0]?.reason).toContain(h.path);
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
  expect((await h.exec("git", ["worktree", "list", "--porcelain"])).stdout).toContain(toForwardSlash(h.path));
  expect(await readFile(resolveWorktreeMarkerPath(h.path))).toEqual(concurrent);
  await h.exec("git", ["worktree", "remove", "--force", h.path]);
  expect(await runGraduate(h.ctx, h.params)).toMatchObject({ status: "graduated", worktreePath: h.path });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).placement).toMatchObject({ kind: "active" });
  expect(await readWorktreeMarker(h.path)).toMatchObject({ kind: "present", marker: { wuName: "demo", spawningIdentity: "starter" } });
}, timeout);
