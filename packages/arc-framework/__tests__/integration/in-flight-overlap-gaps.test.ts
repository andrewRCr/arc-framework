/** what the overlap read says it could not see, each cause by itself, and how it keeps to one observation */
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readInFlightOverlap, type OverlapGapReason } from "../../src/lib/errand/store-overlap.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { sameReference } from "../../src/lib/store/identity.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { addBareRemote } from "../helpers/integration.js";
import { createOverlapFixture, onceBefore, writeIn, type OverlapFixture } from "../helpers/in-flight-overlap-fixture.js";

const SHARED = "src/shared.ts";

/** read, and expect exactly these gaps, each with something to tell a person */
async function expectGaps(f: OverlapFixture, reasons: readonly OverlapGapReason[], ...options: Partial<Parameters<OverlapFixture["read"]>[1]>[]) {
  const result = await f.read([SHARED], ...options);
  expect(result).toMatchObject({ state: "incomplete", missing: reasons.map(reason => ({ reason, detail: expect.stringMatching(/\S/u) })) });
  return result.state === "incomplete" ? result.missing : [];
}

it("is incomplete for an item whose branch this clone does not have, and clean once it does", async () => {
  const f = await createOverlapFixture();
  await f.errand("other", { branch: false });
  const [gap] = await expectGaps(f, ["tip-unreadable"]);
  expect(gap).toMatchObject({ item: { workItem: "other", branch: "chore/other" }, detail: expect.stringContaining("chore/other") });
  await f.exec("git", ["branch", "chore/other", "main"]);
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 1 });
});

it("is incomplete for a tip whose commits are missing, and still reads the other items", async () => {
  const f = await createOverlapFixture();
  await f.errand("whole", { files: { [SHARED]: "changed\n" } });
  await f.errand("broken", { branch: false });
  await f.exec("git", ["pack-refs", "--all"]);
  await writeIn(f.root, ".git/refs/remotes/origin/chore/broken", `${"1".repeat(40)}\n`);
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", overlaps: [{ workItem: "whole", paths: [SHARED] }],
    missing: [{ reason: "tip-unreadable", item: { workItem: "broken" } }] });
});

it("is incomplete for a tip that shares no history with the base", async () => {
  const f = await createOverlapFixture();
  await f.errand("other", { branch: false });
  const tree = (await f.exec("git", ["rev-parse", "main^{tree}"])).stdout.trim();
  const orphan = (await f.exec("git", ["commit-tree", tree, "-m", "orphan"])).stdout.trim();
  await f.errand("plain");
  await f.exec("git", ["branch", "chore/other", orphan]);
  await expectGaps(f, ["tip-unreadable"]);
});

it("is incomplete for a checkout that Git can't read, and clean once it can", async () => {
  const f = await createOverlapFixture(), other = await f.errand("other", { held: "a checkout" });
  const failing: GitExec = (command, args, options) => options?.cwd === other.path && args[0] === "status"
    ? Promise.reject(new Error("the index is unreadable")) : f.exec(command, args, options);
  const [gap] = await expectGaps(f, ["checkout-unreadable"], { exec: failing });
  expect(gap).toMatchObject({ item: { workItem: "other" }, detail: expect.stringContaining("the index is unreadable") });
  expect(await f.read([SHARED])).toMatchObject({ state: "clean" });
});

it("is incomplete where the edits that Git hides can't be read", async () => {
  const f = await createOverlapFixture(), other = await f.errand("other", { held: "a checkout" });
  const failing: GitExec = (command, args, options) => options?.cwd === other.path && args[0] === "ls-files" && args.includes("-v")
    ? Promise.reject(new Error("no marks")) : f.exec(command, args, options);
  await writeIn(other.path, "src/other.ts", "changed\n");
  await expectGaps(f, ["hidden-edits-unreadable"], { exec: failing });
  expect(await f.read(["src/other.ts"], { exec: failing })).toMatchObject({ state: "overlap",
    overlaps: [{ paths: ["src/other.ts"] }], missing: [{ reason: "hidden-edits-unreadable" }] });
});

it("is incomplete for a checkout that changes while it is read", async () => {
  const f = await createOverlapFixture(), other = await f.errand("other", { held: "a checkout" });
  let edits = 0;
  const changing: GitExec = async (command, args, options) => {
    const result = await f.exec(command, args, options);
    if (options?.cwd === other.path && args[0] === "status") await writeFile(join(other.path, SHARED), edits++ % 2 === 0 ? "changed\n" : "export const shared = 1;\n");
    return result;
  };
  await expectGaps(f, ["checkout-changed"], { exec: changing });
});

it("is incomplete for a checkout in the middle of a merge, and clean once the merge ends", async () => {
  const f = await createOverlapFixture(), other = await f.errand("other", { held: "a checkout" });
  await f.commitTo((await f.errand("incoming")).branch, { "src/other.ts": "incoming\n" });
  await f.exec("git", ["merge", "-q", "--no-ff", "--no-commit", "chore/incoming"], { cwd: other.path });
  await expectGaps(f, ["merge-in-progress"]);
  await f.exec("git", ["merge", "--abort"], { cwd: other.path });
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 2 });
});

it("is incomplete for an item claimed in two checkouts, whose commits are still read", async () => {
  const f = await createOverlapFixture(), other = await f.errand("other", { held: "a checkout", files: { [SHARED]: "changed\n" } });
  await f.claim(await f.checkout("copied"), other.slug, other.claimId);
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", overlaps: [{ workItem: "other", paths: [SHARED] }],
    missing: [{ reason: "warning" }, { reason: "location-unknown", item: { workItem: "other" } }] });
  expect(await f.read(["src/other.ts"])).toMatchObject({ state: "incomplete", missing: [{ reason: "warning" }, { reason: "location-unknown" }] });
});

it.each(["detached", "on another branch"])("is incomplete for an Errand whose checkout is %s, since it may hold commits of its own there", async where => {
  const f = await createOverlapFixture(), other = await f.errand("other", { held: "a checkout" });
  await f.exec("git", where === "detached" ? ["switch", "-q", "--detach"] : ["switch", "-q", "-c", "chore/elsewhere"], { cwd: other.path });
  await writeIn(other.path, SHARED, "changed\n");
  await f.exec("git", ["commit", "-qam", "elsewhere"], { cwd: other.path });
  await expectGaps(f, ["warning", "location-unknown"]);
  await f.exec("git", ["switch", "-q", other.branch], { cwd: other.path });
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 1 });
});

it("is incomplete for a record that can't be read, and not for the branch that record might name as well", async () => {
  const f = await createOverlapFixture();
  const broken = await f.seedMeta("broken");
  const stored = [...f.store.state.records.values()].find(record => sameReference(record.reference, broken.reference));
  if (stored === undefined) throw new Error("Missing stored record");
  const whole = stored.content;
  stored.content = "not a design unit's metadata";
  const gaps = await f.read([SHARED]);
  expect(gaps).toMatchObject({ state: "incomplete" });
  expect(gaps.state === "incomplete" && gaps.missing.every(({ reason }) => reason === "warning")).toBe(true);
  expect(JSON.stringify(gaps)).toContain("broken");
  stored.content = whole;
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 1 });
});

it("stays clean beside a fetched branch that no record names, though it changes the path", async () => {
  const f = await createOverlapFixture();
  await f.exec("git", ["branch", "chore/unnamed", "main"]);
  const tip = await f.commitTo("chore/unnamed", { [SHARED]: "changed\n" });
  await f.exec("git", ["update-ref", "refs/remotes/origin/chore/fetched", tip]);
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 0 });
});

it("is incomplete for a path whose exact name it was not given", async () => {
  const f = await createOverlapFixture();
  expect(await f.read(["docs/caf\uFFFD.md"])).toMatchObject({ state: "incomplete", missing: [{ reason: "path-unreadable" }] });
});

it("is incomplete, and accuses no item, where the asking checkout's own claim can't be read", async () => {
  const f = await createOverlapFixture();
  await writeIn(f.asking.path, SHARED, "changed\n");
  await f.exec("git", ["commit", "-qam", "own change"], { cwd: f.asking.path });
  const marker = resolveWorktreeMarkerPath(f.asking.path), whole = await readFile(marker);
  await writeFile(marker, "not a marker");
  await expectGaps(f, ["caller-unknown"]);
  await writeFile(marker, whole);
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 0 });
});

it("is incomplete where the checkouts can't be listed", async () => {
  const f = await createOverlapFixture();
  const failing: GitExec = (command, args, options) => args[0] === "worktree" ? Promise.reject(new Error("no list")) : f.exec(command, args, options);
  await expectGaps(f, ["checkouts-unreadable"], { exec: failing });
});

it("reads again when a branch moves during the read, and finds the edit that moved with it", async () => {
  const f = await createOverlapFixture(), other = await f.errand("other", { held: "a checkout" });
  // the edit is committed after the branch was looked at and before the checkout is, so neither read alone shows it
  await writeIn(other.path, SHARED, "changed\n");
  const exec = onceBefore(f.exec, (args, cwd) => cwd === other.path && args[0] === "rev-parse",
    () => f.exec("git", ["commit", "-qam", "land the edit"], { cwd: other.path }));
  expect(await f.read([SHARED], { exec })).toMatchObject({ state: "overlap", missing: [], overlaps: [{ workItem: "other", paths: [SHARED] }] });
});

it("reads again when a record arrives during the read", async () => {
  const f = await createOverlapFixture();
  await f.exec("git", ["branch", "chore/late", "main"]);
  await f.commitTo("chore/late", { [SHARED]: "changed\n" });
  await f.errand("first");
  const exec = onceBefore(f.exec, args => args[0] === "diff", () => f.errand("late", { branch: false }));
  expect(await f.read([SHARED], { exec })).toMatchObject({ state: "overlap", missing: [], overlaps: [{ workItem: "late" }] });
});

it.each(["refs", "records", "checkouts"] as const)("is incomplete when the %s move in every pass", async part => {
  const f = await createOverlapFixture();
  await f.errand("other");
  let moves = 0;
  const move = {
    refs: () => f.exec("git", ["branch", `unrelated-${moves}`, "main"]),
    records: () => f.seedMeta(`unrelated-${moves}`, {}, { kind: "backlog", commitment: "planned" }),
    checkouts: () => f.checkout(`unrelated-${moves}`),
  }[part];
  const exec: GitExec = async (command, args, options) => {
    if (args[0] === "diff") { moves += 1; await move(); }
    return f.exec(command, args, options);
  };
  const [gap] = await expectGaps(f, ["moved"], { exec });
  expect(gap?.detail).toContain(`The ${part} changed`);
});

it("is incomplete when a store that answers from one captured state has moved on since", async () => {
  const f = await createOverlapFixture(), captured = await f.store.version();
  const store: typeof f.store = Object.assign(Object.create(f.store), { version: () => Promise.resolve(captured) });
  expect(await f.read([SHARED], { store, live: f.store })).toMatchObject({ state: "clean" });
  await f.errand("late", { files: { [SHARED]: "changed\n" } });
  await expectGaps(f, ["moved"], { store, live: f.store });
});

it("is unavailable without an identity, and fetches nothing for it", async () => {
  const f = await createOverlapFixture(), calls: string[][] = [];
  const exec: GitExec = (command, args, options) => { calls.push(args); return f.exec(command, args, options); };
  expect(await readInFlightOverlap({ store: f.store, exec, cwd: f.asking.path, identity: null, baseBranch: "main", targetPaths: [SHARED], fetch: true }))
    .toEqual({ state: "unavailable", reason: "identity-unset", detail: expect.stringContaining("arc.identity"), fetch: { status: "none" } });
  expect(calls).toEqual([]);
});

it("is unavailable when the store can't be read, and clean once it can", async () => {
  const f = await createOverlapFixture(), version = f.store.version.bind(f.store);
  f.store.version = () => Promise.reject(new Error("the store is gone"));
  expect(await f.read([SHARED])).toMatchObject({ state: "unavailable", reason: "store-unreadable", detail: expect.stringContaining("the store is gone") });
  f.store.version = version;
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 0 });
});

it("fetches only when asked, and then reads what the fetch brought", async () => {
  const f = await createOverlapFixture(), remote = await addBareRemote(f.root), other = await f.errand("other");
  await f.exec("git", ["push", "-q", "origin", other.branch]);
  const ahead = await f.commitTo(other.branch, { [SHARED]: "changed\n" });
  await f.exec("git", ["push", "-q", remote, other.branch]);
  await f.exec("git", ["branch", "-f", other.branch, "main"]);
  // a clone set to fetch the base alone still gets the branch
  await f.exec("git", ["config", "remote.origin.fetch", "+refs/heads/main:refs/remotes/origin/main"]);
  await f.exec("git", ["update-ref", `refs/remotes/origin/${other.branch}`, "main"]);
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", fetch: { status: "none" } });
  expect(await f.read([SHARED], { fetch: true })).toMatchObject({ state: "overlap", fetch: { status: "done" }, overlaps: [{ workItem: "other" }] });
  expect((await f.exec("git", ["rev-parse", `origin/${other.branch}`])).stdout.trim()).toBe(ahead);
});

it("tells a failed fetch apart from what the read itself found", async () => {
  const f = await createOverlapFixture(), remote = await addBareRemote(f.root);
  await rm(remote, { recursive: true, force: true });
  expect(await f.read([SHARED], { fetch: true })).toMatchObject({ state: "clean", fetch: { status: "failed", detail: expect.stringMatching(/\S/u) } });
});

it("starts no more Git processes for the commits of many items", async () => {
  const f = await createOverlapFixture();
  const count = async () => {
    const calls: string[] = [];
    await f.read([SHARED], { exec: (command, args, options) => { calls.push(args[0] ?? ""); return f.exec(command, args, options); } });
    return calls.sort();
  };
  for (const name of ["one", "two"]) await f.errand(name, { files: { "src/other.ts": `${name}\n` } });
  const two = await count();
  for (const name of ["three", "four", "five"]) await f.errand(name, { files: { "src/other.ts": `${name}\n` } });
  expect(await count()).toEqual(two);
});

it("reads nothing of work that has finished, and still places a checkout that holds it", async () => {
  const f = await createOverlapFixture(), asked: string[] = [], listed: string[] = [];
  await f.exec("git", ["branch", "feat/finished", "main"]);
  const tip = await f.commitTo("feat/finished", { [SHARED]: "changed\n" });
  const finished = await f.seedMeta("finished", { state: "Shipped", currentWorkflow: null }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    { branches: [{ repository: f.project, ref: "feat/finished", linkedAs: "created", excluded: [] }] });
  const exec: GitExec = (command, args, options) => { asked.push(...args, options?.input ?? ""); return f.exec(command, args, options); };
  const list = f.store.list.bind(f.store);
  f.store.list = async input => {
    const listing = await list(input);
    if (listing.status === "ok" && listing.result.status === "complete") listed.push(...listing.result.records.map(({ reference }) => reference.owner.name));
    return listing;
  };
  expect(await f.read([SHARED], { exec })).toMatchObject({ state: "clean", items: 0 });
  expect(listed).toContain("asking");
  expect(listed).not.toContain("finished");
  expect(asked.filter(text => text.includes(tip) || text.includes("finished"))).toEqual([]);
  const held = await f.checkout("finished");
  await writeWorktreeMarker(held, { spawnedByArc: false, spawningIdentity: "test-user", createdAt: "2026-10-15T00:00:00Z",
    createdFor: boundWorkUnitSubject(finished) });
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 0 });
});
