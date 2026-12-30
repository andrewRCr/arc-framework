/** Existing work links survive activation from a different checkout branch. */
import { afterEach, expect, it } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createTempRepo, cleanupTempDir, makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { ActivateCommandInputSchema } from "../../src/handlers/lifecycle.js";
import { runActivate, type ActivateContext } from "../../src/lib/work-unit/verbs/activate-deactivate.js";
import { buildStoreCurrentWuReconcile } from "../../src/lib/work-unit/store-current-wu-reconcile.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { writeMetaDependsOn } from "../../src/lib/store/kinds/meta/writers.js";
import { parseMetaRecord, setMetaBulletFields } from "../../src/lib/active/meta-reader.js";
import { timeLimit } from "../helpers/time-limit.js";

let root: string | undefined;
afterEach(async () => { if (root !== undefined) await cleanupTempDir(root); root = undefined; });
const ACTIVATION_TIMEOUT_MS = timeLimit("derived43790ms");

it.each([null, "main", "person"])("activates from %s while retaining a different own branch link", async (branch) => {
  root = await createTempRepo(); const exec = makeGitExec(root);
  await exec("git", ["branch", "-M", "main"]); await exec("git", ["commit", "--allow-empty", "-m", "base"]);
  const base = (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  await exec("git", ["branch", "feat/previous"]);
  if (branch === null) await exec("git", ["switch", "--detach", "main"]);
  if (branch === "person") {
    await exec("git", ["switch", "-c", "person"]);
    await writeFile(join(root, "personal-work"), "preserved work\n");
    await exec("git", ["add", "."]); await exec("git", ["commit", "-m", "personal work"]);
  }
  const head = (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  const h = createLifecycleHarness();
  const prior = { repository: "repo", ref: "feat/previous", linkedAs: "created" as const, excluded: [{ repository: "repo", sha: base }] };
  const meta = await h.seedMeta("example", { state: "Planning", currentWorkflow: "draft-design" }, { kind: "active" }, { branches: [prior] });
  const unsupported = async (): Promise<never> => { throw new Error("Unexpected in-repo adapter"); };
  const ctx: ActivateContext = { cwd: root, store: h.store, exec, projectId: async () => "repo",
    indexFs: { readdir: unsupported, readFile: unsupported }, setPhase: unsupported, relocateArtifacts: unsupported,
    reconcileBranch: unsupported, reconcileWorkUnitWorktree: unsupported, writeSoftFields: unsupported,
    writeBranchField: unsupported, writeCurrentWorkflowField: unsupported, writeDesignField: unsupported,
    currentWuReconcile: buildStoreCurrentWuReconcile(root!, h.store) };
  const input = ActivateCommandInputSchema.parse({ slug: "example", type: "feat", action: "Begin work" });
  expect(await runActivate(ctx, { name: input.slug!, toBranch: `${input.type}/${input.slug}`, baseBranch: "main", nextAction: input.action }))
    .toMatchObject({ status: "activated", branch: "feat/example" });
  const links = lifecycleSuccess(await h.store.read({ reference: meta.reference })).links?.branches;
  expect(links).toHaveLength(2); expect(links?.[0]).toEqual(prior);
  expect(links?.[1]).toMatchObject({ repository: "repo", ref: "feat/example", linkedAs: branch === "person" ? "adopted" : "created",
    excluded: branch === "person" ? [expect.objectContaining({ repository: "repo", sha: head })] : [] });
  expect((await exec("git", ["rev-parse", "refs/heads/feat/previous"])).stdout.trim()).toBe(base);
  expect((await exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(head);
  expect((await exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout.trim()).toBe("feat/example");
  if (branch === "person") expect(await readFile(join(root, "personal-work"), "utf8")).toBe("preserved work\n");
}, ACTIVATION_TIMEOUT_MS);

async function freshActivation() {
  root = await createTempRepo();
  const exec = makeGitExec(root);
  await exec("git", ["branch", "-M", "main"]);
  await exec("git", ["commit", "--allow-empty", "-m", "base"]);
  const base = (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("example", { state: "Planning", currentWorkflow: "draft-design" }, { kind: "active" });
  const unsupported = async (): Promise<never> => { throw new Error("Unexpected in-repo adapter"); };
  const context = (git: GitExec): ActivateContext => ({ cwd: root!, store: h.store, exec: git, projectId: async () => "repo",
    indexFs: { readdir: unsupported, readFile: unsupported }, setPhase: unsupported, relocateArtifacts: unsupported,
    reconcileBranch: unsupported, reconcileWorkUnitWorktree: unsupported, writeSoftFields: unsupported,
    writeBranchField: unsupported, writeCurrentWorkflowField: unsupported, writeDesignField: unsupported,
    currentWuReconcile: buildStoreCurrentWuReconcile(root!, h.store) });
  const input = ActivateCommandInputSchema.parse({ slug: "example", type: "feat", action: "Begin work" });
  return { ...h, meta, exec, base, root, context,
    params: { name: input.slug!, toBranch: `${input.type}/${input.slug}`, baseBranch: "main", nextAction: input.action } };
}

it("uses the checked-out activation branch for the push when its name differs from the work unit", async () => {
  const h = await freshActivation();
  const prior = { repository: "repo", ref: "feat/former", linkedAs: "created" as const, excluded: [] };
  await h.exec("git", ["switch", "-c", prior.ref]);
  lifecycleSuccess(await h.store.write({ ...recordPut(h.meta, { links: { branches: [prior] } }),
    provenance: { verb: "edit", lifecycleAction: "edit" } }));

  const result = await runActivate(h.context(h.exec), h.params);
  expect(result).toMatchObject({ status: "activated", branch: prior.ref });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).links?.branches).toContainEqual(prior);
  expect((await h.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(prior.ref);
  const workflow = await readFile(new URL("../../arc/system/workflows/arc/design-unit-lifecycle/activate-design-unit.md", import.meta.url), "utf8");
  const step = workflow.slice(workflow.indexOf("### 4)"), workflow.indexOf("### 5)"));
  const operand = step.match(/`workflowPush`[^\n]*`-u origin ([^`]+)`/u)?.[1];
  expect(operand, `The upstream push must target the activated branch ${prior.ref}`).toBe("{branch}");
  const beforePush = step.slice(0, step.indexOf("`workflowPush`"));
  expect(beforePush).toMatch(/`\{branch\}`[^.]*`arc locus --json`[^.]*`context\.branch`/u);
  expect(beforePush).toMatch(/stop if `git branch --show-current` names a branch other than `\{branch\}`/u);
  expect(step).not.toContain("arc active in-flight --json");
}, ACTIVATION_TIMEOUT_MS);

it("reports a discharged dependency's stale blocker while completing the activation", async () => {
  const h = await freshActivation();
  await h.seedMeta("released", { state: "Shipped", currentWorkflow: null },
    { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const blockers = "`released` must land before implementation.";
  const content = setMetaBulletFields(writeMetaDependsOn(h.meta.content, ["released"]), { Blockers: blockers });
  lifecycleSuccess(await h.store.write({ ...recordPut(h.meta, { content }),
    provenance: { verb: "edit", lifecycleAction: "edit" } }));

  const result = await runActivate(h.context(h.exec), h.params);

  expect(result).toMatchObject({ status: "activated", report: expect.arrayContaining([
    expect.stringContaining("Blockers mentions discharged dependencies: `released`."),
    expect.stringContaining("Clear or restate"),
  ]) });
  const updated = lifecycleSuccess(await h.store.read({ reference: h.meta.reference }));
  expect(parseMetaRecord(updated.content)).toMatchObject({ state: "Active", dependsOn: [], blockers });
  expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout.trim()).toBe("feat/example");
}, ACTIVATION_TIMEOUT_MS);

it("preserves activation state when a base probe times out and activates after repair", async () => {
  const h = await freshActivation();
  const failure = Object.assign(new Error("Base probe timed out"), { exitCode: 1, timedOut: true });
  let broken = true;
  const exec: GitExec = async (command, args, options) => {
    if (broken && args[1] === "rev-parse" && args[4] === "refs/remotes/origin/main^{commit}") throw failure;
    return h.exec(command, args, options);
  };
  const ctx = h.context(exec);
  await expect(runActivate(ctx, h.params)).rejects.toBe(failure);
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
  expect((await h.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(h.base);
  expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout.trim()).toBe("main");
  expect(await h.exec("git", ["rev-parse", "--verify", `refs/heads/${h.params.toBranch}`])
    .then(result => result.stdout.trim(), () => null)).toBeNull();
  broken = false;
  expect(await runActivate(ctx, h.params)).toMatchObject({ status: "activated", branch: h.params.toBranch });
}, ACTIVATION_TIMEOUT_MS);

it("preserves an independently created target when the activation cut fails, then activates after repair", async () => {
  const h = await freshActivation();
  const otherCheckout = join(h.root, "other-checkout");
  let competingCut = true;
  const exec: GitExec = async (command, args, options) => {
    if (competingCut && command === "git" && args[0] === "switch" && args[1] === "-c") {
      competingCut = false;
      await h.exec("git", ["worktree", "add", "-b", h.params.toBranch, otherCheckout, h.base]);
    }
    return h.exec(command, args, options);
  };
  const ctx = h.context(exec);
  expect(await runActivate(ctx, h.params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("already exists") });
  const targetTip = await h.exec("git", ["rev-parse", "--verify", `refs/heads/${h.params.toBranch}`]).then((r) => r.stdout.trim(), () => null);
  expect(targetTip).toBe(h.base);
  expect((await h.exec("git", ["rev-parse", "HEAD"], { cwd: otherCheckout })).stdout.trim()).toBe(h.base);
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);

  await h.exec("git", ["worktree", "remove", otherCheckout]);
  await h.exec("git", ["branch", "-D", h.params.toBranch]);
  expect(await runActivate(ctx, h.params)).toMatchObject({ status: "activated", branch: h.params.toBranch });
  expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout.trim()).toBe(h.params.toBranch);
}, ACTIVATION_TIMEOUT_MS);

it("removes its successfully created activation branch when the store batch refuses", async () => {
  const h = await freshActivation();
  h.store.batch = async () => ({ status: "refused", refusal: { code: "version-conflict", class: "recoverable",
    condition: "Changed input", records: [h.meta.reference], remedy: { text: "Retry activation" } } });
  expect(await runActivate(h.context(h.exec), h.params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("Changed input") });
  const targetTip = await h.exec("git", ["rev-parse", "--verify", `refs/heads/${h.params.toBranch}`]).then((r) => r.stdout.trim(), () => null);
  expect(targetTip).toBeNull();
  expect((await h.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout.trim()).toBe("main");
  expect((await h.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(h.base);
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
}, ACTIVATION_TIMEOUT_MS);
