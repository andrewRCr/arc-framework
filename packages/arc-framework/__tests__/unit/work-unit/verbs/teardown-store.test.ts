/** Exact terminal snapshots govern ref-set cleanup and retained checkout coordinates. */
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boundWorkUnitSubject } from "../../../helpers/store/bound-checkout.js";
import { createRetirementHarness as fixture, retirementLink as link } from "../../../helpers/store/retirement-harness.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { writeLineageRecord, parseLineageRecord } from "../../../../src/lib/store/kinds/lineage/index.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { runTeardown } from "../../../../src/lib/work-unit/verbs/teardown.js";
import { PROJECTION_LOCK_REASON } from "../../../../src/lib/git/worktree-removal.js";
import { writeWorktreeMarker, readWorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { readCheckoutLayoutContext } from "../../../../src/lib/store/checkout-layout.js";
import { beginProjectionCommand } from "../../../../src/lib/store/projection/process-state.js";
import { nodeReconcileWorkUnitWorktreeFs } from "../../../../src/lib/work-unit/mutators/reconcile-work-unit-worktree.js";

it.each([false, true])("invalidates the retained checkout's cached claim after store teardown, native fallback=%s", async fallback => {
  const h = await fixture({ held: true, spawned: false });
  const root = await mkdtemp(join(tmpdir(), "teardown-store-layout-"));
  onTestFinished(async () => { await rm(root, { recursive: true, force: true }); beginProjectionCommand(); });
  const original = await h.ctx.readMarker!(h.ctx.cwd);
  if (original.kind !== "present") throw new Error("Expected the retirement fixture's bound marker");
  await writeWorktreeMarker(root, original.marker);
  h.ctx.cwd = root;
  const exec = h.ctx.exec;
  h.ctx.exec = async (command, args, options) => {
    const result = await exec(command, args, options);
    return args[0] === "worktree" && args[1] === "list" ? { ...result, stdout: result.stdout.replaceAll("/repo", root) } : result;
  };
  h.ctx.readMarker = readWorktreeMarker;
  h.ctx.worktreeFs = { ...h.ctx.worktreeFs!, removeFile: fallback ? undefined
    : async function(this: NonNullable<typeof h.ctx.worktreeFs>, path: string) {
      if (!await this.directoryExists(root)) throw new Error("The retained checkout must still exist");
      await nodeReconcileWorkUnitWorktreeFs.removeFile!(path);
    } };
  expect((await readCheckoutLayoutContext(root)).claim).toBe("demo");
  expect(await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).toMatchObject({ status: "torn-down" });
  expect(await readWorktreeMarker(root)).toEqual({ kind: "absent" });
  expect((await readCheckoutLayoutContext(root)).claim).toBeNull();
});
describe("store retirement ref sets", () => {
  it("discards a created branch locally and remotely on abandonment lineage", async () => {
    const h = await fixture(); expect(await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: true });
    expect([...h.refs.keys()]).not.toContain("refs/heads/feat/demo"); expect([...h.refs.keys()]).not.toContain("refs/remotes/origin/feat/demo"); expect([...h.refs.keys()]).not.toContain("remote/feat/demo");
  });
  it.each(["archive", "decompose"] as const)("reaps a landed created branch after %s", async (end) => {
    const h = await fixture({ end }); expect(await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: true });
    expect(h.refs.has("refs/heads/feat/demo")).toBe(false);
  });
  it("keeps origin's branch when the base fetch fails and only the local base holds the merge", async () => {
    const h = await fixture({ end: "archive" });
    const localMerge = "1".repeat(40);
    h.refs.set("refs/heads/main", localMerge);
    const exec = h.ctx.exec;
    h.ctx.exec = async (command, args, options) => {
      if (args[0] === "fetch") throw Object.assign(new Error("fatal: unable to access 'origin'"), { exitCode: 128 });
      if (args[0] === "cherry") return { stdout: args[1] === localMerge ? "" : "+ unlanded\n" };
      return exec(command, args, options);
    };
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: false,
      notices: expect.arrayContaining([expect.stringContaining("Kept origin/feat/demo: the main base could not be refreshed")]) });
    expect(h.refs.has("remote/feat/demo")).toBe(true);
    expect(h.refs.has("refs/remotes/origin/feat/demo")).toBe(true);
  });
  it("keeps origin's branch when the fetched base holds the merge but origin advertises another base", async () => {
    const h = await fixture({ end: "archive" });
    const fetchedMerge = "1".repeat(40);
    h.refs.set("refs/remotes/origin/main", fetchedMerge);
    const exec = h.ctx.exec;
    h.ctx.exec = async (command, args, options) => args[0] === "cherry"
      ? { stdout: args[1] === fetchedMerge ? "" : "+ unlanded\n" } : exec(command, args, options);
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: false,
      notices: expect.arrayContaining([expect.stringContaining("Kept origin/feat/demo: origin advertises a different main")]) });
    expect(h.refs.has("remote/feat/demo")).toBe(true);
    expect(h.refs.has("refs/remotes/origin/feat/demo")).toBe(true);
  });
  it("keeps origin's branch when a branch named after the base's ref is listed first and holds the fetched merge", async () => {
    const h = await fixture({ end: "archive" });
    const fetchedMerge = "1".repeat(40), advertisedBase = h.refs.get("remote/main")!;
    h.refs.set("refs/remotes/origin/main", fetchedMerge);
    const exec = h.ctx.exec;
    h.ctx.exec = async (command, args, options) => {
      if (args[0] === "ls-remote" && args.at(-1) === "refs/heads/main") {
        return { stdout: `${fetchedMerge}\trefs/heads/archive/refs/heads/main\n${advertisedBase}\trefs/heads/main\n` };
      }
      if (args[0] === "cherry") return { stdout: args[1] === fetchedMerge ? "" : "+ unlanded\n" };
      return exec(command, args, options);
    };
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: false,
      notices: expect.arrayContaining([expect.stringContaining("Kept origin/feat/demo: origin advertises a different main")]) });
    expect(h.refs.has("remote/feat/demo")).toBe(true);
  });
  it("keeps origin's branch when origin pushes somewhere other than it fetches", async () => {
    const h = await fixture({ end: "archive" });
    const exec = h.ctx.exec;
    h.ctx.exec = async (command, args, options) => {
      if (args[0] === "remote" && args[1] === "get-url") return { stdout: args.includes("--push") ? "https://push.example/repo.git\n" : "https://fetch.example/repo.git\n" };
      return exec(command, args, options);
    };
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: false,
      notices: expect.arrayContaining([expect.stringContaining("Kept origin/feat/demo: origin does not push to exactly the one URL it fetches from")]) });
    expect(h.refs.has("remote/feat/demo")).toBe(true);
    expect(h.state().mutations.some((args) => args[0] === "push")).toBe(false);
  });
  it("keeps origin's branch when its push URL differs from its fetch URL only by a trailing space", async () => {
    const h = await fixture({ end: "archive" });
    const exec = h.ctx.exec;
    h.ctx.exec = async (command, args, options) => {
      if (args[0] !== "remote" || args[1] !== "get-url") return exec(command, args, options);
      const listed = args.includes("--push") ? "/srv/repo.git \n" : "/srv/repo.git\n";
      // the production executor trims trailing whitespace unless output is preserved
      return { stdout: options?.preserveOutput === true ? listed : listed.trimEnd() };
    };
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: false,
      notices: expect.arrayContaining([expect.stringContaining("Kept origin/feat/demo: origin does not push to exactly the one URL it fetches from")]) });
    expect(h.refs.has("remote/feat/demo")).toBe(true);
  });
  it("finishes a landed teardown without a remote notice when the repository has no origin", async () => {
    const h = await fixture({ end: "archive" });
    const exec = h.ctx.exec;
    h.ctx.exec = async (command, args, options) => {
      if (args[0] === "remote") return { stdout: "" };
      if (args[0] === "fetch") throw Object.assign(new Error("fatal: 'origin' does not appear to be a git repository"), { exitCode: 128 });
      return exec(command, args, options);
    };
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: false });
    expect(result.status === "torn-down" && result.notices.some((notice) => notice.includes("Kept origin/"))).toBe(false);
  });
  it.each([
    { landing: "whole" as const, deleted: true },
    { landing: "partial" as const, deleted: false },
    { landing: undefined, deleted: false },
  ])("reads a squashed branch's landing from its record ($landing)", async ({ landing, deleted }) => {
    const h = await fixture({ end: "archive", unlanded: true, landing });
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: deleted, remoteBranchDeleted: deleted });
    expect(result.status === "torn-down" && result.notices.some((notice) =>
      notice.startsWith("Kept feat/demo: ARC could not confirm that its commits landed in base"))).toBe(!deleted);
    for (const ref of ["refs/heads/feat/demo", "refs/remotes/origin/feat/demo", "remote/feat/demo"]) expect(h.refs.has(ref)).toBe(!deleted);
  });
  it("keeps origin's branch when it holds commits that did not land with the local branch", async () => {
    const h = await fixture({ end: "archive" });
    const later = "9".repeat(40), exec = h.ctx.exec;
    h.refs.set("refs/remotes/origin/feat/demo", later); h.refs.set("remote/feat/demo", later);
    h.ctx.exec = async (command, args, options) => args[0] === "cherry" && args[2] === later
      ? { stdout: `+ ${later}\n` } : exec(command, args, options);
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: false,
      notices: expect.arrayContaining(["Kept origin/feat/demo: ARC could not confirm that its commits landed in base."]) });
    expect(h.refs.get("remote/feat/demo")).toBe(later);
  });
  it.each([false, true])("reaps only a promoted Errand ref with no work beyond base and the retiring head, own work=%s", async (secondaryOwnWork) => {
    const h = await fixture({ branches: [link("chore/demo"), link()], secondaryOwnWork });
    expect(await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).toMatchObject({ status: "torn-down" });
    expect(h.refs.has("refs/heads/chore/demo")).toBe(secondaryOwnWork); expect(h.refs.has("refs/remotes/origin/chore/demo")).toBe(secondaryOwnWork);
    expect(h.refs.has("remote/chore/demo")).toBe(true);
  });
  it.each(["archive", "abandon"] as const)("keeps adopted branches and their checkout after %s", async (end) => {
    const h = await fixture({ end, branches: [link("feat/demo", "adopted")], held: true });
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: false, notices: expect.arrayContaining([expect.stringContaining("git switch"), expect.stringContaining("git branch -D feat/demo")]) });
    expect(h.refs.has("refs/heads/feat/demo")).toBe(true); expect(h.state().current).toBe("feat/demo");
  });
  it.each([undefined, null, "owner hold", PROJECTION_LOCK_REASON])("offers removal by path for a missing adopted checkout with lock %s", async (locked) => {
    const h = await fixture({ branches: [link("feat/demo", "adopted")] });
    const path = "/repo/missing checkout";
    h.ctx.scanWorktrees = async () => ({ ok: true, worktrees: [
      { path: "/repo", head: h.refs.get("refs/heads/main")!, branch: "main", detached: false, primary: true, folderPresent: true },
      { path, head: h.refs.get("refs/heads/feat/demo")!, branch: "feat/demo", detached: false, primary: false, folderPresent: false,
        ...(locked === undefined ? {} : { locked }) },
    ] });
    h.ctx.worktreeFs = { ...h.ctx.worktreeFs!, directoryExists: async (target) => target !== path };
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: false, remoteBranchDeleted: false, worktreeRemoved: null });
    if (result.status !== "torn-down") throw Error("teardown must retain the adopted branch");
    const removal = result.notices.find((notice) => notice.includes("git worktree remove"));
    expect(removal).toEqual(expect.stringContaining("After confirming the folder is still missing"));
    expect(removal).toContain("git worktree remove '/repo/missing checkout'");
    if (locked === undefined) expect(removal).not.toContain("git worktree unlock");
    else if (locked === PROJECTION_LOCK_REASON) expect(removal).toContain("missing, git worktree unlock '/repo/missing checkout', then git worktree remove");
    else expect(removal).toContain("its lock's owner may run git worktree unlock '/repo/missing checkout', then git worktree remove");
    expect(result.notices.some((notice) => notice.includes("git switch"))).toBe(false);
    expect(result.notices).toContain("Owner cleanup: git branch -D feat/demo");
    expect(h.refs.has("refs/heads/feat/demo")).toBe(true);
    expect(h.refs.has("remote/feat/demo")).toBe(true);
  });
  it("returns a clean anchored holder to base before deleting its created branch", async () => {
    const h = await fixture({ held: true }); expect(await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).toMatchObject({ status: "torn-down", branchDeleted: true });
    expect(h.state().current).toBe("main");
  });
  it("keeps a dirty anchored checkout on its branch and reports the changed path", async () => {
    const h = await fixture({ held: true, dirty: true }); const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: false, notices: expect.arrayContaining([expect.stringContaining("personal.txt")]) });
    expect(h.state().current).toBe("feat/demo"); expect(h.refs.has("refs/heads/feat/demo")).toBe(true);
  });
  it("refuses legacy lineage lacking an explicit snapshot before deleting any ref", async () => {
    const h = await fixture({ noSnapshot: true }); expect(await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).toMatchObject({ status: "rejected", reason: expect.stringContaining("retiredBranches") });
    expect(h.state().mutations).toEqual([]);
  });
  it("preserves the UID in missing-lineage repair and retries the repaired snapshot", async () => {
    const h = await fixture({ noSnapshot: true }), subject = { kind: "owner" as const, owner: h.meta.reference.owner };
    expect(await runTeardown(h.ctx, { subject, base: "main" })).toMatchObject({ status: "rejected",
      reason: expect.stringContaining(`then retry arc teardown ${boundWorkUnitSubject(h.meta).uid};`) });
    const terminal = lifecycleSuccess(await h.store.read({ reference: recordReferences["lineage/transition"](h.meta.reference.owner) }));
    const lineage = parseLineageRecord(terminal.content);
    if (lineage === null) throw Error("terminal fixture must decode");
    lifecycleSuccess(await h.store.write({ action: "put", reference: terminal.reference, expected: terminal.version,
      content: writeLineageRecord({ ...lineage, retiredBranches: [link()] }), provenance: { verb: "repair-lineage", lifecycleAction: "repair-lineage" } }));
    expect(await runTeardown(h.ctx, { subject, base: "main" })).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: true });
    const repaired = lifecycleSuccess(await h.store.read({ reference: terminal.reference }));
    expect(await h.store.write({ action: "put", reference: repaired.reference, expected: repaired.version,
      content: writeLineageRecord({ ...lineage, retiredBranches: [] }), provenance: { verb: "repair-lineage", lifecycleAction: "repair-lineage" } })).toMatchObject({ status: "refused" });
  });
  it("refuses a live primary even when terminal lineage was seeded beside it", async () => {
    const h = await fixture({ ended: false });
    lifecycleSuccess(await h.store.write({ action: "put", reference: recordReferences["lineage/transition"](h.meta.reference.owner), expected: null,
      content: writeLineageRecord({ schemaVersion: 2, origin: { name: h.meta.reference.owner.name }, kind: "abandon", successors: [], incoming: [], retiredBranches: [link()] }), provenance: { verb: "seed-lifecycle", lifecycleAction: "create" } }));
    expect(await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).toMatchObject({ status: "rejected", reason: expect.stringContaining("has not ended") });
    expect(h.state().mutations).toEqual([]);
  });

  it.each(["slug", "owner"] as const)("preserves typed ordinary teardown retry arguments after a transient remote cleanup failure, selector=%s", async selector => {
    const h = await fixture(), original = h.ctx.exec;
    const subject = selector === "slug" ? { kind: "slug" as const, slug: "demo" } : { kind: "owner" as const, owner: h.meta.reference.owner };
    const operand = selector === "slug" ? "demo" : boundWorkUnitSubject(h.meta).uid;
    h.ctx.exec = (command, args, options) => args[0] === "push" ? Promise.reject(Error("injected remote failure")) : original(command, args, options);
    expect(await runTeardown(h.ctx, { subject, base: "main" })).toMatchObject({ status: "rejected", remedy: { argv: ["arc", "teardown", operand] } });
    h.ctx.exec = original;
    expect(await runTeardown(h.ctx, { subject, base: "main" })).toMatchObject({ status: "torn-down", branchDeleted: true });
  });

});
it.each([false, true])("refuses an unbound retirement holder before changing refs, locus port=%s", async port => {
  const h = await fixture({ end: "archive", held: true });
  const { classifyUnboundMarker } = await import("../../../../src/lib/locus/unbound-marker.js");
  const { createDefaultLocusPorts } = await import("../../../../src/lib/work-unit/locus-ports.js");
  const marker = { spawnedByArc: false, createdFor: { kind: "work-unit" as const, name: "demo" }, spawningIdentity: "test-user", createdAt: new Date(0).toISOString() };
  const classified = await classifyUnboundMarker({ store: h.store, cwd: "/repo", marker });
  if (classified.kind !== "unbound") throw new Error(classified.reason);
  h.ctx.readMarker = async () => ({ kind: "present", marker });
  if (port) h.ctx.locusPorts = { ...createDefaultLocusPorts(), findHoldingCheckout: async () => ({ kind: "unbound", path: "/repo", exits: classified.exits, reason: classified.reason }) };
  const refs = [...h.refs];
  const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
  expect(result).toMatchObject({ status: "rejected", reason: expect.stringContaining("arc locus release") });
  expect([...h.refs]).toEqual(refs);
});
it("names both bound and unbound retirement holders before changing refs without locus ports", async () => {
  const h = await fixture({ end: "archive", held: true });
  const { boundWorkUnitSubject } = await import("../../../helpers/store/bound-checkout.js");
  h.ctx.scanWorktrees = async () => ({ ok: true, worktrees: [
    { path: "/repo", head: h.refs.get("refs/heads/feat/demo")!, branch: "feat/demo", detached: false, primary: true, folderPresent: true },
    { path: "/unbound", head: h.refs.get("refs/heads/main")!, branch: null, detached: true, primary: false, folderPresent: true },
  ] });
  h.ctx.readMarker = async path => ({ kind: "present", marker: { spawnedByArc: false, createdFor: path === "/repo" ? boundWorkUnitSubject(h.meta)
    : { kind: "work-unit", name: "demo" }, spawningIdentity: "test-user", createdAt: new Date(0).toISOString() } });
  const refs = [...h.refs], result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
  expect(result).toMatchObject({ status: "rejected", reason: expect.stringContaining("/repo") });
  expect(JSON.stringify(result)).toContain("/unbound");
  expect(JSON.stringify(result)).toContain("arc locus release");
  expect([...h.refs]).toEqual(refs);
});

it("keeps a retiring branch and reports no direct rename for holders without its former slug", async () => {
  const h = await fixture();
  const first = await h.seedMeta("one", {}, { kind: "active" }, { branches: [link()] });
  const second = await h.seedMeta("two", {}, { kind: "active" }, { branches: [link()] });
  const result = await runTeardown(h.ctx, { subject: { kind: "owner", owner: h.meta.reference.owner }, base: "main" });
  expect(result).toMatchObject({ status: "torn-down", branchDeleted: false, remoteBranchDeleted: false });
  expect(h.refs.has("refs/heads/feat/demo")).toBe(true);
  if (result.status !== "torn-down") throw new Error("Expected retained branch");
  for (const record of [first, second]) expect(result.notices.join(" ")).toContain(
    `No direct rename repair for \`${record.reference.owner.name}\` (UID ${record.reference.owner.type === "work-item" ? record.reference.owner.uid : ""})`);
});

describe("store teardown and the checkouts it retires", () => {
  it("refuses a linked holder without an ARC ownership marker before changing any checkout or ref", async () => {
    const h = await fixture({ end: "archive", linked: { marked: false } });
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "rejected", reason: expect.stringContaining("no ARC ownership marker") });
    expect(h.state()).toMatchObject({ mutations: [], linkedBranch: "feat/demo", linkedPresent: true });
    expect(h.refs.has("refs/heads/feat/demo")).toBe(true);
    expect(h.refs.has("remote/feat/demo")).toBe(true);
  });

  it("preserves an unmarked checkout that takes the retiring branch after the initial roster scan", async () => {
    const h = await fixture({ end: "archive", linked: { marked: false } });
    const scan = h.ctx.scanWorktrees!;
    const roster = await scan(h.ctx.exec);
    if (!roster.ok) throw new Error(roster.message);
    // Initially detached at the same commit, /linked holds feat/demo on subsequent scans.
    h.ctx.scanWorktrees = vi.fn(scan).mockResolvedValueOnce({
      ok: true,
      worktrees: roster.worktrees.map(item => item.path === "/linked" ? { ...item, branch: null, detached: true } : item),
    });
    const refs = new Map(h.refs);
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect({ status: result.status, holder: h.state().linkedBranch, refs: h.refs }).toEqual({
      status: "rejected", holder: "feat/demo", refs,
    });
    expect(result).toMatchObject({ reason: expect.stringContaining("git switch --detach") });
    expect(h.state().mutations).toEqual([]);

    await h.ctx.exec("git", ["switch", "--detach"], { cwd: "/linked" });
    await expect(runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" }))
      .resolves.toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: true });
  });

  it("keeps an adopted branch's linked holder without an ownership marker, as it keeps any adopted holder", async () => {
    const h = await fixture({ end: "archive", branches: [link("feat/demo", "adopted")], linked: { marked: false } });
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: false });
    expect(h.state()).toMatchObject({ mutations: [], linkedBranch: "feat/demo", linkedPresent: true });
  });

  it("moves to the primary before a removing self-teardown removes its checkout, and reaps the branch", async () => {
    const h = await fixture({ end: "archive", linked: { marked: true, invoking: true } });
    Object.assign(h.ctx, { selfTeardownMode: "remove", platform: "linux" });
    const result = await runTeardown(h.ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, worktreeRemoved: "/linked" });
    expect(h.state()).toMatchObject({ hops: ["/repo"], linkedPresent: false });
    expect(h.refs.has("refs/heads/feat/demo")).toBe(false);
  });
});
