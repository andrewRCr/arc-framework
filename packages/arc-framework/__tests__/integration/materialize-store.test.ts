/** Materialize uses held refs offline, repairs stale branch registrations, and preserves branchless HEAD. */
import { afterEach, describe, expect, it } from "vitest";
import { rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createTempRepo, cleanupTempDir, makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { buildExecutorContext } from "../../src/lib/work-unit/executor-context.js";
import { createUserIOContext } from "../../src/lib/io-context.js";
import { runMaterialize } from "../../src/lib/work-unit/verbs/materialize.js";
import { MaterializeCommandInputSchema } from "../../src/handlers/lifecycle.js";
import { createDefaultLocusPorts } from "../../src/lib/work-unit/locus-ports.js";
import { lockSpawnedCheckout, PROJECTION_LOCK_REASON } from "../../src/lib/git/worktree-removal.js";
import { readWorktreeLock } from "../helpers/worktree-lock.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import type { GitExec } from "../../src/lib/git/index.js";
import { handleStoreMaterialize } from "../../src/handlers/materialize-store.js";
import { readConfigSettings } from "../../src/lib/config/status-reader.js";
import { runHandlerAt } from "../helpers/handler.js";
import type { WorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { timeLimit } from "../helpers/time-limit.js";
let root: string | undefined;
afterEach(async () => { if (root !== undefined) await cleanupTempDir(root); root = undefined; });
const timeout = timeLimit("derived43790ms");
async function fixture(link = true) {
  root = await createTempRepo(); const exec = makeGitExec(root);
  await exec("git", ["branch", "-M", "main"]); await writeFile(join(root, "base"), "base\n");
  await exec("git", ["add", "base"]); await exec("git", ["commit", "-m", "base"]);
  const h = createLifecycleHarness(); const meta = await h.seedMeta("demo", { state: "Planning", owner: "starter", currentWorkflow: "draft-design" }, { kind: "active" }, link ? { branches: [{ repository: "repo", ref: "feat/demo", linkedAs: "created", excluded: [] }] } : undefined);
  let marker: WorktreeMarker | undefined;
  const ports = { ...createDefaultLocusPorts(), findHoldingCheckout: () => Promise.resolve({ kind: "none" as const }), writeAnchoredMarker: (_cwd: string, value: WorktreeMarker) => { marker = value; return Promise.resolve({ kind: "created" as const, bytes: Buffer.from(JSON.stringify(value)) }); } };
  const contextAt = (cwd: string) => buildExecutorContext({ cwd, io: { ...createUserIOContext(), exec: makeGitExec(cwd) }, store: h.store, locusPorts: ports, projectId: async () => "repo", identity: "starter", teamMode: false, internalTemplateDir: "/templates" });
  const ctx = contextAt(root);
  const path = join(root, "checkout"), remote = join(root, "origin.git");
  const origin = async () => { await exec("git", ["init", "--bare", remote]); await exec("git", ["remote", "add", "origin", remote]); await exec("git", ["push", "origin", "main"]); };
  return { ...h, root, exec, ctx, contextAt, meta, path, origin, marker: () => marker, params: { name: "demo", baseBranch: "main", identity: "starter", spawningIdentity: "starter", locationTemplate: path, primaryWorktreePath: root, repo: "repo" } };
}
describe("store materialize real refs", () => {
  it.each(["other-default", "guess-disabled"] as const)("materializes the selected origin tip --here with %s", async (selection) => {
    const h = await fixture(); await h.origin();
    const input = MaterializeCommandInputSchema.parse({ slug: "demo", here: true });
    const params = { name: input.slug!, inPlace: true as const, baseBranch: "main", identity: "starter", spawningIdentity: "starter" };
    expect(await runMaterialize(h.ctx, params)).toMatchObject({ status: "rejected" });
    expect(h.marker()).toBeUndefined();
    await h.exec("git", ["switch", "-c", "feat/demo"]);
    await h.exec("git", ["commit", "--allow-empty", "-m", "origin work"]);
    const tip = (await h.exec("git", ["rev-parse", "HEAD"])).stdout;
    await h.exec("git", ["push", "origin", "feat/demo"]);
    await h.exec("git", ["switch", "main"]); await h.exec("git", ["branch", "-D", "feat/demo"]);
    await h.exec("git", ["switch", "-c", "other-work"]);
    await h.exec("git", ["commit", "--allow-empty", "-m", "other remote work"]);
    const other = join(h.root, "other.git");
    await h.exec("git", ["init", "--bare", other]); await h.exec("git", ["remote", "add", "other", other]);
    await h.exec("git", ["push", "other", "HEAD:refs/heads/feat/demo"]); await h.exec("git", ["switch", "main"]);
    await h.exec("git", ["config", "checkout.defaultRemote", "other"]);
    if (selection === "guess-disabled") await h.exec("git", ["config", "checkout.guess", "false"]);
    expect(await runMaterialize(h.ctx, params)).toMatchObject({ status: "materialized", branch: "feat/demo", inPlace: true });
    expect((await h.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(tip);
    expect((await h.exec("git", ["rev-parse", "refs/heads/feat/demo"])).stdout).toBe(tip);
    expect(h.marker()).toMatchObject({ spawnedByArc: false, createdFor: { kind: "work-unit", name: "demo" } });
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
  }, timeout);
  it("materializes --here in a checkout another tool placed and leaves that checkout unlocked", async () => {
    const h = await fixture(false); const placed = join(h.root, "placed");
    await h.exec("git", ["worktree", "add", "--detach", placed, "main"]);
    const input = MaterializeCommandInputSchema.parse({ slug: "demo", here: true });
    const params = { name: input.slug!, inPlace: true as const, baseBranch: "main", identity: "starter", spawningIdentity: "starter" };
    const materialized = await runMaterialize(h.contextAt(placed), params);
    expect(materialized).toMatchObject({ status: "materialized", inPlace: true });
    expect(materialized.status === "materialized" ? resolve(materialized.worktreePath) : undefined).toBe(resolve(placed));
    expect(await readWorktreeLock(h.exec, placed)).toBeUndefined();
  }, timeout);
  it("materializes a released local branch with no origin, its checkout locked", async () => {
    const h = await fixture(); await h.exec("git", ["branch", "feat/demo", "main"]);
    expect(await runMaterialize(h.ctx, h.params)).toMatchObject({ status: "materialized", branch: "feat/demo", worktreePath: h.path });
    expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"], { cwd: h.path })).stdout).toBe("feat/demo");
    expect(await readWorktreeLock(h.exec, h.path)).toBe(PROJECTION_LOCK_REASON);
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).version).toEqual(h.meta.version);
  }, timeout);
  it("refuses success after a sole lock failure, retains the placement and permits explicit lock repair", async () => {
    const h = await fixture(); await h.exec("git", ["branch", "feat/demo", "main"]);
    const input = MaterializeCommandInputSchema.parse({ slug: "demo" });
    const denied: GitExec = async (command, args, options) => {
      if (args[0] === "worktree" && args[1] === "lock") {
        throw makeGitProcessError({ command, args, exitCode: 128, stderr: "lock denied" });
      }
      return h.exec(command, args, options);
    };
    const result = await runMaterialize({ ...h.ctx, exec: denied }, { ...h.params, name: input.slug! });
    expect(result).toMatchObject({ status: "rejected", worktreePath: h.path,
      spawnLock: { kind: "failed", detail: expect.stringContaining("lock denied") },
      reason: expect.stringContaining("git worktree lock --reason") });
    expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"], { cwd: h.path })).stdout).toBe("feat/demo");
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
    expect(await readWorktreeLock(h.exec, h.path)).toBeUndefined();
    expect(await lockSpawnedCheckout(h.exec, h.path)).toEqual({ kind: "locked" });
    expect(await readWorktreeLock(h.exec, h.path)).toBe(PROJECTION_LOCK_REASON);
  }, timeout);
  it("reports lock-only placement failure through the public handler without announcing readiness", async () => {
    const h = await fixture(); await h.exec("git", ["branch", "feat/demo", "main"]);
    const input = MaterializeCommandInputSchema.parse({ slug: "demo" });
    const denied: GitExec = async (command, args, options) => {
      if (args[0] === "worktree" && args[1] === "lock") {
        throw makeGitProcessError({ command, args, exitCode: 128, stderr: "lock denied" });
      }
      return h.exec(command, args, options);
    };
    const settings = { ...(await readConfigSettings(h.root)).settings,
      "branch.base": "main", "worktree.location_template": h.path };
    const result = await runHandlerAt(h.root, () => handleStoreMaterialize(
      { name: input.slug, here: input.here },
      { cwd: h.root, identity: "starter", io: { ...createUserIOContext(), exec: h.exec },
        executor: { ...h.ctx, exec: denied } }, settings,
    ));
    const output = result.stdout + result.stderr;
    expect(result.exitCode, output).toBe(1);
    expect(output).toContain(h.path);
    expect(output).toContain("git worktree lock --reason");
    expect(output).not.toContain("Done.");
    expect(output).not.toContain("Materialized");
    expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"], { cwd: h.path })).stdout).toBe("feat/demo");
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
    expect(await lockSpawnedCheckout(h.exec, h.path)).toEqual({ kind: "locked" });
    expect(await readWorktreeLock(h.exec, h.path)).toBe(PROJECTION_LOCK_REASON);
  }, timeout);
  it("materializes a remote-only link --here at its fetched tip", async () => {
    const h = await fixture(); await h.origin(); await h.exec("git", ["switch", "-c", "feat/demo"]);
    await writeFile(join(h.root, "work"), "work\n"); await h.exec("git", ["add", "work"]); await h.exec("git", ["commit", "-m", "work"]);
    const tip = (await h.exec("git", ["rev-parse", "HEAD"])).stdout;
    await h.exec("git", ["push", "origin", "feat/demo"]); await h.exec("git", ["switch", "main"]); await h.exec("git", ["branch", "-D", "feat/demo"]);
    expect(await runMaterialize(h.ctx, { name: "demo", inPlace: true, baseBranch: "main", identity: "starter", spawningIdentity: "starter" })).toMatchObject({ status: "materialized", branch: "feat/demo" });
    expect((await h.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(tip);
    expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout).toBe("feat/demo");
  }, timeout);
  it("names push from the holding clone when origin lacks the branch", async () => {
    const h = await fixture(); await h.origin();
    expect(await runMaterialize(h.ctx, h.params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("git push -u origin feat/demo") });
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).version).toEqual(h.meta.version);
  }, timeout);
  it("names an explicit fetch retry when origin is unreachable and no work ref is held", async () => {
    const h = await fixture(); await h.exec("git", ["remote", "add", "origin", join(h.root, "unavailable.git")]);
    expect(await runMaterialize(h.ctx, h.params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("git fetch origin +refs/heads/feat/demo:refs/remotes/origin/feat/demo") });
  }, timeout);
  it("refuses an unmarked holder and names materialize --here at that checkout", async () => {
    const h = await fixture(); await h.exec("git", ["worktree", "add", "-b", "feat/demo", h.path, "main"]);
    expect(await runMaterialize(h.ctx, { ...h.params, locationTemplate: join(h.root, "next") })).toMatchObject({ status: "rejected", reason: expect.stringContaining(`Checkout ${h.path} already has feat/demo out; run arc materialize demo --here`) });
  }, timeout);
  it("redirects in-place materialize to the unmarked holder and succeeds there", async () => {
    const h = await fixture(); await h.exec("git", ["worktree", "add", "-b", "feat/demo", h.path, "main"]);
    const head = (await h.exec("git", ["rev-parse", "HEAD"])).stdout;
    const params = { name: "demo", inPlace: true as const, baseBranch: "main", identity: "starter", spawningIdentity: "starter" };
    expect(await runMaterialize(h.ctx, params)).toMatchObject({ status: "rejected", reason: expect.stringContaining(`Checkout ${h.path} already has feat/demo out; run arc materialize demo --here from that checkout.`) });
    expect(h.marker()).toBeUndefined();
    expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout).toBe("main");
    expect((await h.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(head);
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
    const materialized = await runMaterialize(h.contextAt(h.path), params);
    expect(materialized).toMatchObject({ status: "materialized", inPlace: true, branch: "feat/demo" });
    expect(materialized.status === "materialized" ? resolve(materialized.worktreePath) : undefined).toBe(resolve(h.path));
    expect(h.marker()).toMatchObject({ spawnedByArc: false, createdFor: { kind: "work-unit", name: "demo" } });
    expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"], { cwd: h.path })).stdout).toBe("feat/demo");
    expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.path })).stdout).toBe(head);
    expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
  }, timeout);
  it.each([false, true])("clears a projection-locked missing branch registration, --here=%s", async (here) => {
    const h = await fixture(); await h.exec("git", ["worktree", "add", "-b", "feat/demo", h.path, "main"]);
    await h.exec("git", ["worktree", "lock", "--reason", PROJECTION_LOCK_REASON, h.path]); await rm(h.path, { recursive: true });
    const params = here ? { name: "demo", inPlace: true as const, baseBranch: "main", identity: "starter", spawningIdentity: "starter" } : h.params;
    expect(await runMaterialize(h.ctx, params)).toMatchObject({ status: "materialized", branch: "feat/demo" });
    expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"], { cwd: here ? h.root : h.path })).stdout).toBe("feat/demo");
  }, timeout);
  it("claims branchless --here without moving a branched ahead-of-base HEAD", async () => {
    const h = await fixture(false); await h.exec("git", ["switch", "-c", "person"]);
    await writeFile(join(h.root, "work"), "work\n"); await h.exec("git", ["add", "work"]); await h.exec("git", ["commit", "-m", "work"]);
    const head = (await h.exec("git", ["rev-parse", "HEAD"])).stdout;
    expect(await runMaterialize(h.ctx, { name: "demo", inPlace: true, baseBranch: "main", identity: "starter", spawningIdentity: "starter" })).toMatchObject({ status: "materialized", branch: null });
    expect(h.marker()).toMatchObject({ spawnedByArc: false, spawningIdentity: "starter", createdFor: { kind: "work-unit", name: "demo" } });
    expect((await h.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(head); expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout).toBe("person");
  }, timeout);
});
