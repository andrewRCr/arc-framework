import { boundHolderLookup } from "../helpers/store/bound-checkout.js";
/** Published reachability uses refreshed named refs and treats deleted refs as absent. */
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { afterEach, expect, it } from "vitest";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";
import { makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { HandoverCommandInputSchema, PauseCommandInputSchema } from "../../src/handlers/lifecycle-collaboration.js";
import { ParsedMetaRecordSchema } from "../../src/lib/active/meta-schema.js";
import { readUnsharedWork } from "../../src/lib/work-unit/verbs/unshared-work.js";
import { runHandover, runPause } from "../../src/lib/work-unit/verbs/pause-handover.js";
import { writeWorktreeOwnershipMarker } from "../../src/lib/git/worktree-marker.js";
import type { LocusPorts } from "../../src/lib/work-unit/locus-ports.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { timeLimit } from "../helpers/time-limit.js";
const roots: string[] = [];
const HANDOVER_TIMEOUT_MS = timeLimit("derived43790ms");
afterEach(async () => { await removeGitBackedDirs(roots.splice(0)); });
async function repository(origin: boolean) {
  const root = await createTempRepoCore({ prefix: "arc-unshared-", identity: "test-user" }); roots.push(root);
  const exec = makeGitExec(root);
  await exec("git", ["branch", "-M", "main"]);
  await exec("git", ["commit", "--allow-empty", "-m", "base"]);
  if (origin) {
    const remote = join(root, ".git", "remote.git"); await mkdir(remote); await exec("git", ["init", "--bare", remote]);
    await exec("git", ["remote", "add", "origin", remote]); await exec("git", ["push", "origin", "main"]);
  }
  return { root, exec };
}
async function heldUnit(root: string, exec: GitExec, unit: { planning: boolean; linked: boolean; holder: string | null }) {
  const harness = createLifecycleHarness();
  const record = await harness.seedMeta("example", unit.planning ? { state: "Planning", currentWorkflow: "draft-design" } : {}, undefined,
    unit.linked ? { branches: [{ repository: "repo", ref: "feat/example", linkedAs: "created", excluded: [] }] } : undefined);
  const locusPorts: LocusPorts = { checkMarkerExclusivity: async () => ({ kind: "clear" }), findHoldingCheckout: boundHolderLookup(record, () => unit.holder),
    writeAnchoredMarker: async () => ({ kind: "unadmitted" }) };
  return { record, ...harness, context: { cwd: root, identity: "test-user", exec, baseBranch: "main", repository: "repo", locusPorts, store: harness.store } };
}
async function fixture(origin = true, planning = false) {
  const { root, exec } = await repository(origin);
  await exec("git", ["switch", "-c", "feat/example"]);
  await writeFile(join(root, "work.txt"), "work\n"); await exec("git", ["add", "work.txt"]); await exec("git", ["commit", "-m", "work"]);
  const sha = (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  return { root, exec, sha, ...await heldUnit(root, exec, { planning, linked: true, holder: root }) };
}
/** a Planning unit with no linked branch, held by its own detached checkout while commands run from another */
async function detachedFixture(origin = true) {
  const { root, exec } = await repository(origin), holder = `${root}-holder`; roots.push(holder);
  await exec("git", ["worktree", "add", "--detach", holder, "main"]);
  const held = makeGitExec(holder);
  const commit = async () => { await held("git", ["commit", "--allow-empty", "-m", "planning"]); return (await held("git", ["rev-parse", "HEAD"])).stdout.trim(); };
  return { root, exec, holder, held, commit, ...await heldUnit(root, exec, { planning: true, linked: false, holder }) };
}
it.each([false, true])("checks recorded work independently of the holder branch before handover, origin=%s", async (origin) => {
  const f = await fixture(origin, true); await f.exec("git", origin ? ["switch", "--detach", "main"] : ["switch", "main"]);
  const head = (await f.exec("git", ["rev-parse", "HEAD"])).stdout;
  const input = HandoverCommandInputSchema.parse({ slug: "example", to: "another-user" });
  const params = { name: input.slug!, to: input.to };
  await writeFile(join(f.root, "pending.txt"), "uncommitted\n");
  expect(await runHandover(f.context, params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("pending.txt") });
  expect(lifecycleSuccess(await f.store.read({ reference: f.record.reference }))).toEqual(f.record);
  await rm(join(f.root, "pending.txt"));
  if (origin) {
    expect(await runHandover(f.context, params)).toMatchObject({ status: "rejected", remedy: { argv: ["git", "push", "-u", "origin", "feat/example"] } });
    expect(lifecycleSuccess(await f.store.read({ reference: f.record.reference }))).toEqual(f.record);
    await f.exec("git", ["push", "origin", "feat/example"]);
  }
  expect(await runHandover(f.context, params)).toMatchObject({ status: "handed-over", owner: "another-user",
    report: { kind: "observed", branch: "feat/example", changedPaths: [], unsharedCommits: [], heldOnlyCommits: origin ? [] : [f.sha] } });
  const handedOver = lifecycleSuccess(await f.store.read({ reference: f.record.reference }));
  expect(handedOver.fields).toEqual({ ...ParsedMetaRecordSchema.parse(f.record.fields), owner: "another-user" });
  expect(handedOver.links).toEqual(f.record.links); expect(handedOver.placement).toEqual(f.record.placement);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(head);
  const branch = await f.exec("git", ["symbolic-ref", "--quiet", "HEAD"]).then((result) => result.stdout.trim(), () => null);
  expect(branch).toBe(origin ? null : "refs/heads/main");
}, HANDOVER_TIMEOUT_MS);
it("reports never-pushed work and pause still succeeds while handover refuses with push action", async () => {
  const f = await fixture();
  expect(await readUnsharedWork(f.context, f.record)).toMatchObject({ kind: "observed", origin: "refreshed", unsharedCommits: [f.sha], changedPaths: [] });
  expect(await runPause(f.context, { name: "example", identity: "test-user", reason: "Review." })).toMatchObject({ status: "paused", report: { unsharedCommits: [f.sha] } });
  expect(await runHandover(f.context, { name: "example", to: "another-user" })).toMatchObject({ status: "rejected", remedy: { argv: ["git", "push", "-u", "origin", "feat/example"] } });
});
it("excludes a stale tracking ref after a published branch is deleted remotely", async () => {
  const f = await fixture(); await f.exec("git", ["push", "origin", "feat/example"]);
  expect(await readUnsharedWork(f.context, f.record)).toMatchObject({ kind: "observed", unsharedCommits: [] });
  await f.exec("git", ["--git-dir", join(f.root, ".git", "remote.git"), "update-ref", "-d", "refs/heads/feat/example"]);
  expect((await f.exec("git", ["rev-parse", "refs/remotes/origin/feat/example"])).stdout.trim()).toBe(f.sha);
  expect(await readUnsharedWork(f.context, f.record)).toMatchObject({ kind: "observed", origin: "refreshed", unsharedCommits: [f.sha] });
  expect(await runHandover(f.context, { name: "example", to: "another-user" })).toMatchObject({ status: "rejected", remedy: { argv: ["git", "push", "-u", "origin", "feat/example"] } });
});
it("reports offline cached refs but refuses handover until origin can be refreshed", async () => {
  const f = await fixture(); await f.exec("git", ["push", "origin", "feat/example"]);
  await f.exec("git", ["remote", "set-url", "origin", join(f.root, "missing.git")]);
  expect(await readUnsharedWork(f.context, f.record)).toMatchObject({ kind: "observed", origin: "unreachable", unsharedCommits: [] });
  expect(await runPause(f.context, { name: "example", identity: "test-user", reason: "Offline." })).toMatchObject({ status: "paused", report: { origin: "unreachable" } });
  expect(await runHandover(f.context, { name: "example", to: "another-user" })).toMatchObject({ status: "rejected", reason: expect.stringContaining("reachable") });
});
it("no origin has no unshared count, reports held-only work, and admits only a clean handover", async () => {
  const f = await fixture(false);
  expect(await readUnsharedWork(f.context, f.record)).toMatchObject({ kind: "observed", origin: "none", unsharedCommits: [], heldOnlyCommits: [f.sha] });
  await writeFile(join(f.root, "work.txt"), "changed\n");
  expect(await runPause(f.context, { name: "example", identity: "test-user", reason: "Dirty." })).toMatchObject({ status: "paused", report: { changedPaths: ["work.txt"] } });
  expect(await runHandover(f.context, { name: "example", to: "another-user" })).toMatchObject({ status: "rejected", reason: expect.stringContaining("work.txt") });
  await f.exec("git", ["restore", "work.txt"]);
  expect(await runHandover(f.context, { name: "example", to: "another-user" })).toMatchObject({ status: "handed-over", owner: "another-user" });
});

it("finds the selected repository's dirty holder when the executor defaults to a nested repository", async () => {
  const f = await fixture(false);
  await writeWorktreeOwnershipMarker(f.root, { createdByArc: true, createdFor: boundWorkUnitSubject(f.record), spawningIdentity: "test-user" });
  await f.exec("git", ["add", "-A"]); await f.exec("git", ["commit", "--allow-empty", "-m", "holder marker"]);
  const nested = join(f.root, ".git", "nested"); await mkdir(nested);
  await f.exec("git", ["init", "-b", "main", nested]);
  const ctx = { ...f.context, locusPorts: undefined, exec: makeGitExec(nested) };
  await writeFile(join(f.root, "pending.txt"), "preserve this work\n");
  const input = HandoverCommandInputSchema.parse({ slug: "example", to: "another-user" });
  const params = { name: input.slug!, to: input.to };
  expect(await runHandover(ctx, params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("pending.txt") });
  expect(lifecycleSuccess(await f.store.read({ reference: f.record.reference }))).toEqual(f.record);
  await rm(join(f.root, "pending.txt"));
  expect(await runHandover(ctx, params)).toMatchObject({ status: "handed-over", owner: "another-user" });
});


it("reports and refuses unpublished promoted work while the holder stays on its published Errand branch", async () => {
  const f = await fixture();
  await f.exec("git", ["switch", "-c", "chore/example", "main"]);
  await writeWorktreeOwnershipMarker(f.root, { createdByArc: true, createdFor: boundWorkUnitSubject(f.record), spawningIdentity: "test-user" });
  await f.exec("git", ["add", "-A"]); await f.exec("git", ["commit", "--allow-empty", "-m", "holder marker"]);
  await f.exec("git", ["push", "origin", "chore/example"]);
  lifecycleSuccess(await f.store.write({ action: "put", reference: f.record.reference, expected: f.record.version,
    content: f.record.content, placement: { kind: "active" }, links: { branches: [
      { repository: "repo", ref: "chore/example", linkedAs: "created", excluded: [] }, ...f.record.links!.branches!], },
    provenance: { verb: "edit", lifecycleAction: "edit" } }));
  const ctx = { ...f.context, locusPorts: undefined };
  const pause = PauseCommandInputSchema.parse({ slug: "example", reason: "Review" });
  expect(await runPause(ctx, { name: pause.slug!, identity: "test-user", reason: pause.reason })).toMatchObject({ status: "paused",
    report: { kind: "observed", branch: "feat/example", unsharedCommits: [f.sha] } });
  const paused = lifecycleSuccess(await f.store.read({ reference: f.record.reference }));
  const input = HandoverCommandInputSchema.parse({ slug: "example", to: "another-user" });
  const params = { name: input.slug!, to: input.to };
  expect(await runHandover(ctx, params)).toMatchObject({ status: "rejected", remedy: { argv: ["git", "push", "-u", "origin", "feat/example"] } });
  expect(lifecycleSuccess(await f.store.read({ reference: f.record.reference }))).toEqual(paused);
  await f.exec("git", ["push", "origin", "feat/example"]);
  expect(await runHandover(ctx, params)).toMatchObject({ status: "handed-over", owner: "another-user", report: { branch: "feat/example" } });
  expect((await f.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout.trim()).toBe("chore/example");
}, HANDOVER_TIMEOUT_MS);

it("holds a branchless handover until the holder's detached commits are on origin", async () => {
  const f = await detachedFixture(), sha = await f.commit(), params = { name: "example", to: "another-user" };
  const unchanged = async () => expect(lifecycleSuccess(await f.store.read({ reference: f.record.reference }))).toEqual(f.record);
  expect(await readUnsharedWork(f.context, f.record)).toMatchObject({ kind: "observed", checkoutPath: f.holder, branch: null, origin: "refreshed", unsharedCommits: [sha] });
  const detached = await runHandover(f.context, params);
  expect(detached).toMatchObject({ status: "rejected", reason: `Unshared commits ${sha}; run git switch -c <name> in ${f.holder}, then git push -u origin <name> before handover.`,
    remedy: { text: expect.stringContaining("tell the new owner its name") } });
  expect(detached).not.toHaveProperty("remedy.argv"); await unchanged();
  await f.held("git", ["switch", "-c", "feat/held"]);
  expect(await runHandover(f.context, params)).toMatchObject({ status: "rejected", remedy: { argv: ["git", "push", "-u", "origin", "feat/held"] } }); await unchanged();
  await f.held("git", ["push", "-u", "origin", "feat/held"]);
  expect(await runHandover(f.context, params)).toMatchObject({ status: "handed-over", owner: "another-user", report: { branch: "feat/held", unsharedCommits: [] } });
}, HANDOVER_TIMEOUT_MS);
it("lists a branchless unit's detached commits when it pauses", async () => {
  const f = await detachedFixture(), sha = await f.commit();
  expect(await runPause(f.context, { name: "example", identity: "test-user", reason: "Wait." })).toMatchObject({ status: "paused", report: { checkoutPath: f.holder, unsharedCommits: [sha] } });
});
it("hands over a branchless unit whose detached checkout is at published base", async () => {
  const f = await detachedFixture();
  expect(await runHandover(f.context, { name: "example", to: "another-user" })).toMatchObject({ status: "handed-over",
    report: { branch: null, unsharedCommits: [], heldOnlyCommits: [], warnings: [] } });
});
it.each(["detached", "base", "protected base"])("counts commits only the local base holds as unshared, checkout=%s", async (checkout) => {
  const f = await detachedFixture();
  await f.exec("git", ["commit", "--allow-empty", "-m", "local base"]);
  const sha = (await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  if (checkout === "detached") await f.held("git", ["switch", "--detach", "main"]);
  const context = checkout === "detached" ? f.context : { ...f.context, baseProtected: checkout === "protected base",
    locusPorts: { ...f.context.locusPorts, findHoldingCheckout: boundHolderLookup(f.record, () => f.root) } };
  const refusal = await runHandover(context, { name: "example", to: "another-user" });
  expect(refusal).toMatchObject({ status: "rejected", reason: expect.stringContaining(sha) });
  if (checkout === "base") expect(refusal).toMatchObject({ remedy: { argv: ["git", "push", "-u", "origin", "main"] } });
  else {
    expect(refusal).toMatchObject({ reason: expect.stringContaining("git switch -c <name>") });
    expect(refusal).not.toHaveProperty("remedy.argv");
  }
});
it("counts the holder's commit when its branch is renamed during the check", async () => {
  const f = await detachedFixture(), sha = await f.commit();
  await f.held("git", ["switch", "-c", "feat/before"]);
  const exec: GitExec = async (command, args, options) => {
    const result = await f.exec(command, args, options);
    if (args[0] === "symbolic-ref") await f.held("git", ["branch", "-m", "feat/after"]);
    return result;
  };
  expect(await runHandover({ ...f.context, exec }, { name: "example", to: "another-user" })).toMatchObject({ status: "rejected", reason: expect.stringContaining(sha) });
});
it("checks the checkout of a unit whose linked branch was renamed with Git", async () => {
  const f = await fixture(), params = { name: "example", to: "another-user" };
  await f.exec("git", ["branch", "-m", "feat/renamed"]);
  expect(await runHandover(f.context, params)).toMatchObject({ status: "rejected", reason: expect.stringContaining(f.sha),
    remedy: { argv: ["git", "push", "-u", "origin", "feat/renamed"] } });
  await f.exec("git", ["push", "-u", "origin", "feat/renamed"]);
  expect(await runHandover(f.context, params)).toMatchObject({ status: "handed-over", report: { branch: "feat/renamed", unsharedCommits: [] } });
});
it("hands over a unit whose linked branch was never in this clone", async () => {
  const f = await fixture();
  await f.exec("git", ["push", "origin", "feat/example"]); await f.exec("git", ["switch", "--detach", "main"]); await f.exec("git", ["branch", "-D", "feat/example"]);
  expect(await runHandover(f.context, { name: "example", to: "another-user" })).toMatchObject({ status: "handed-over", report: { unsharedCommits: [] } });
});
it.each([true, false])("refuses until a fetched base resolves and the commits are on origin, linked=%s", async (linked) => {
  const f = linked ? await fixture(false) : await detachedFixture(false), params = { name: "example", to: "another-user" };
  const holder = "held" in f ? f.held : f.exec, branch = "feat/example";
  if ("commit" in f) await f.commit();
  // a shallow origin whose missing parent this clone lacks: Git reports success and leaves the tracking ref unset
  const upstream = await repository(false), shallow = join(upstream.root, ".git", "shallow.git");
  for (const message of ["upstream", "upstream tip"]) await upstream.exec("git", ["commit", "--allow-empty", "-m", message]);
  await upstream.exec("git", ["clone", "--bare", "--depth", "1", pathToFileURL(upstream.root).href, shallow]);
  await f.exec("git", ["remote", "add", "origin", shallow]);
  expect(await runHandover(f.context, params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("origin/main still does not resolve") });
  await writeFile(join("holder" in f ? f.holder : f.root, "pending.txt"), "uncommitted\n");
  expect(await runPause(f.context, { name: "example", identity: "test-user", reason: "Wait." })).toMatchObject({ status: "paused",
    report: { kind: "observed", changedPaths: ["pending.txt"], origin: "unresolved", unsharedCommits: [], warnings: [expect.stringContaining("origin/main still does not resolve")] } });
  await rm(join("holder" in f ? f.holder : f.root, "pending.txt"));
  await upstream.exec("git", ["--git-dir", shallow, "fetch", "--unshallow", pathToFileURL(upstream.root).href]);
  if (!linked) await holder("git", ["switch", "-c", branch]);
  expect(await runHandover(f.context, params)).toMatchObject({ status: "rejected", remedy: { argv: ["git", "push", "-u", "origin", branch] } });
  await holder("git", ["push", "-u", "origin", branch]);
  expect(await runHandover(f.context, params)).toMatchObject({ status: "handed-over", report: { branch, unsharedCommits: [] } });
}, HANDOVER_TIMEOUT_MS);
it("reports a branchless unit's detached commits as held only here when no origin exists", async () => {
  const f = await detachedFixture(false), sha = await f.commit();
  expect(await runHandover(f.context, { name: "example", to: "another-user" })).toMatchObject({ status: "handed-over",
    report: { origin: "none", unsharedCommits: [], heldOnlyCommits: [sha], warnings: [] } });
});
it.each([true, false])("says commits cannot be listed when no published base is known offline, linked=%s", async (linked) => {
  const f = linked ? await fixture(false) : await detachedFixture(false);
  await f.exec("git", ["remote", "add", "origin", join(f.root, "missing.git")]);
  expect(await readUnsharedWork(f.context, f.record)).toMatchObject({ kind: "observed", origin: "unreachable", unsharedCommits: [],
    warnings: expect.arrayContaining([expect.stringContaining("unshared commits cannot be listed")]) });
});
