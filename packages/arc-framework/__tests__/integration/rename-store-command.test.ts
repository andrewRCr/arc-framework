import { boundHolderLookup } from "../helpers/store/bound-checkout.js";
/** Record rename composes the production marker, worktree and command adapters. */
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { afterEach, expect, it, vi } from "vitest";
import { promises as nativeFs, readFileSync, writeFileSync } from "node:fs";
import { runStoreRename } from "../../src/lib/work-unit/verbs/rename-store.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";
import { makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { createUserIOContext } from "../../src/lib/io-context.js";
import { RenameCommandInputSchema } from "../../src/handlers/lifecycle.js";
import { runRenameCommand } from "../../src/commands/rename.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { storeRenameAdapters } from "../../src/commands/rename-store.js";
import { createInRepoRenameRetirementContext } from "../../src/lib/work-unit/direct-retirement-driver.js";
import { readWorktreeMarker, writeWorktreeOwnershipMarker, resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";
import { resolveWorktreePathsByBranch } from "../../src/lib/git/worktree-roster.js";
import { timeLimit } from "../helpers/time-limit.js";
import { digestBytes } from "../../src/lib/kernel/index.js";

const mockReadFile = vi.hoisted(() => vi.fn<typeof import("node:fs/promises").readFile>());
vi.mock("node:fs/promises", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs/promises")>();
  return { ...fs, readFile: mockReadFile.mockImplementation(fs.readFile) };
});
const roots: string[] = [];
afterEach(async () => { await removeGitBackedDirs(roots.splice(0)); });
async function fixture(spawned: boolean, prefix = "arc-rename-store-") {
  const root = await createTempRepoCore({ prefix, identity: "test-user" }); roots.push(root);
  const exec = makeGitExec(root); await exec("git", ["branch", "-M", "main"]); await exec("git", ["commit", "--allow-empty", "-m", "base"]);
  const checkout = spawned ? `${root}.source` : root, target = spawned ? `${root}.target` : root;
  if (spawned) await exec("git", ["worktree", "add", "-b", "feat/source", checkout]);
  else await exec("git", ["switch", "-c", "feat/source"]);
  const h = createLifecycleHarness(); const primary = await h.seedMeta("source", {}, undefined,
    { branches: [{ repository: "repo", ref: "feat/source", linkedAs: "created", excluded: [] }] });
  await writeWorktreeOwnershipMarker(checkout, { createdByArc: true, createdFor: boundWorkUnitSubject(primary), spawningIdentity: "test-user" });
  const io = createUserIOContext(); io.exec = exec; io.execInput = undefined;
  const command = { ...h, cwd: root, identity: "test-user", baseBranch: "main", io, projectId: async () => "repo",
    retirement: createInRepoRenameRetirementContext({ cwd: root, exec, readBlob: async () => { throw new Error("No tracked retirement applies"); } }),
    transitionWriter: { record: async () => { throw new Error("No lineage applies"); }, rollback: async () => { throw new Error("No lineage applies"); } } };
  return { ...h, primary, root, checkout, target, exec, command };
}
it("renames from the bound command without legacy stdin expansion, moves a spawned holder and leaves tracked HEAD unchanged", async () => {
  const f = await fixture(true), commands: string[][] = [];
  f.command.io.exec = async (command, args, options) => { commands.push(args); return f.exec(command, args, options); };
  const head = (await f.exec("git", ["rev-parse", "HEAD"])).stdout;
  expect(await runRenameCommand(f.command, { sourceSlug: "source", targetSlug: "target" })).toMatchObject({ status: "renamed", recordBatch: "applied", checkout: { kind: "renamed", checkoutPath: f.target } });
  expect(lifecycleSuccess(await f.store.read({ reference: f.primary.reference })).reference.owner.name).toBe("target");
  expect(await readWorktreeMarker(f.target)).toMatchObject({ kind: "present", marker: { wuName: "target" } });
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(head);
  expect(commands).toContainEqual(["worktree", "move", "-f", "-f", f.checkout, f.target]);
});
it("keeps the primary holder in place and its rollback restores the exact prior marker bytes", async () => {
  const f = await fixture(false), markerPath = resolveWorktreeMarkerPath(f.checkout);
  const marker = await readWorktreeMarker(f.checkout); if (marker.kind !== "present") throw new Error("Missing marker");
  // Deliberately retain a noncanonical byte generation, which a semantic reverse alone loses.
  const original = Buffer.from(`${JSON.stringify(marker.marker)}\n`); await writeFile(markerPath, original);
  const receipt = await storeRenameAdapters(f.command).renameCheckout?.({ checkoutPath: f.checkout, sourceSlug: "source", targetSlug: "target" });
  if (receipt === undefined) throw new Error("No checkout adapter");
  expect(await readWorktreeMarker(f.checkout)).toMatchObject({ kind: "present", marker: { wuName: "target" } });
  await receipt.rollback(); expect(await readFile(markerPath)).toEqual(original);
});
it.each([false, true])("leaves legacy workspace files and notes untouched with destination present: %s", async (destinationPresent) => {
  const f = await fixture(false);
  const source = join(f.root, ".arc", "user", "test-user", "source");
  const target = join(f.root, ".arc", "user", "test-user", "target");
  await mkdir(source, { recursive: true }); await writeFile(join(source, "SESSION-NOTES.md"), "# Source notes\n");
  if (destinationPresent) {
    await mkdir(target, { recursive: true }); await writeFile(join(target, "SESSION-NOTES.md"), "# Target notes\n");
  }
  const notes = (await f.exec("git", ["for-each-ref", "--format=%(refname) %(objectname)", "refs/notes/"])).stdout;
  expect(await runRenameCommand(f.command, { sourceSlug: "source", targetSlug: "target" }))
    .toMatchObject({ status: "renamed", recordBatch: "applied" });
  expect(lifecycleSuccess(await f.store.read({ reference: f.primary.reference })).reference.owner.name).toBe("target");
  expect(await readFile(join(source, "SESSION-NOTES.md"), "utf8")).toBe("# Source notes\n");
  if (destinationPresent) expect(await readFile(join(target, "SESSION-NOTES.md"), "utf8")).toBe("# Target notes\n");
  else await expect(readFile(join(target, "SESSION-NOTES.md"))).rejects.toMatchObject({ code: "ENOENT" });
  expect((await f.exec("git", ["for-each-ref", "--format=%(refname) %(objectname)", "refs/notes/"])).stdout).toBe(notes);
});
it("preserves a marker changed between compensation's check and the inverse transaction snapshot", async () => {
  const f = await fixture(false), path = resolveWorktreeMarkerPath(f.checkout);
  let race = false, concurrent: Buffer | undefined;
  f.command.io.exec = async (command, args, options) => {
    if (race && args[0] === "worktree" && args[1] === "list") {
      race = false;
      const marker = await readWorktreeMarker(f.checkout); if (marker.kind !== "present") throw new Error("Missing marker");
      concurrent = Buffer.from(`${JSON.stringify({ ...marker.marker, spawningIdentity: "another-user" })}\n`); await writeFile(path, concurrent);
    }
    return f.exec(command, args, options);
  };
  const receipt = await storeRenameAdapters(f.command).renameCheckout?.({ checkoutPath: f.checkout, sourceSlug: "source", targetSlug: "target" });
  if (receipt === undefined) throw new Error("No checkout adapter"); race = true;
  await expect(receipt.rollback()).rejects.toThrow("rollback");
  expect(await readFile(path)).toEqual(concurrent);
  expect(await readWorktreeMarker(f.checkout)).toMatchObject({ kind: "present", marker: { wuName: "target", spawningIdentity: "another-user" } });
});

it("completes a retry while retaining a peer's advanced old remote head", async () => {
  const f = await fixture(false); const remote = join(f.root, ".git", "remote.git");
  await f.exec("git", ["init", "--bare", remote]); await f.exec("git", ["remote", "add", "origin", remote]);
  await f.exec("git", ["push", "origin", "feat/source"]);
  let failPush = true;
  f.command.io.exec = async (command, args, options) => {
    if (failPush && args.join(" ") === "push -u origin feat/target") {
      failPush = false; throw makeGitProcessError({ command: "git", args, exitCode: 1, stderr: "temporary push failure" });
    }
    return f.exec(command, args, options);
  };
  const params = { sourceSlug: "source", targetSlug: "target" };
  expect(await runRenameCommand(f.command, params)).toMatchObject({ status: "partial" });
  const landed = lifecycleSuccess(await f.store.read({ reference: f.primary.reference }));
  const history = lifecycleSuccess(await f.store.history({ reference: f.primary.reference }));
  const head = (await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim(), marker = await readWorktreeMarker(f.checkout);
  const peer = join(f.root, ".git", "peer"); await f.exec("git", ["clone", "--branch", "feat/source", remote, peer]);
  const peerExec = makeGitExec(peer);
  await peerExec("git", ["config", "user.name", "Peer"]); await peerExec("git", ["config", "user.email", "peer@example.invalid"]);
  await writeFile(join(peer, "peer-work"), "preserve this peer commit\n"); await peerExec("git", ["add", "peer-work"]);
  await peerExec("git", ["commit", "-m", "peer work"]); await peerExec("git", ["push", "origin", "feat/source"]);
  const advanced = (await peerExec("git", ["rev-parse", "HEAD"])).stdout.trim();
  expect(await runRenameCommand(f.command, params)).toMatchObject({ status: "renamed", recordBatch: "existing",
    remote: { status: "retained", oldOid: advanced }, report: { keptBranches: [{ branch: "feat/source", reason: "continuation" }] } });
  expect((await f.exec("git", ["ls-remote", "--heads", "origin", "refs/heads/feat/source"])).stdout).toContain(advanced);
  expect((await f.exec("git", ["ls-remote", "--heads", "origin", "refs/heads/feat/target"])).stdout).toContain(head);
  expect(lifecycleSuccess(await f.store.read({ reference: f.primary.reference }))).toEqual(landed);
  expect(lifecycleSuccess(await f.store.history({ reference: f.primary.reference }))).toEqual(history);
  expect(await readWorktreeMarker(f.checkout)).toEqual(marker);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(head);
}, timeLimit("derived43790ms"));

it.each([
  { detached: false, prefix: "arc-rename-store-" },
  { detached: true, prefix: "arc-rename-store-" },
  { detached: false, prefix: "arc rename-store-" },
])("defers the holder's own folder move while completing the logical rename, detached=$detached, prefix=$prefix", async ({ detached, prefix }) => {
  const f = await fixture(true, prefix);
  roots.push(f.checkout, f.target);
  if (detached) {
    await f.exec("git", ["switch", "--detach"], { cwd: f.checkout });
    lifecycleSuccess(await f.store.write({ action: "put", reference: f.primary.reference, expected: f.primary.version,
      content: f.primary.content, placement: { kind: "active" }, links: { branches: [] }, provenance: { verb: "unlink", lifecycleAction: "unlink" } }));
  }
  await mkdir(join(f.checkout, "inside"));
  const boundCwd = join(f.checkout, "inside");
  const command = { ...f.command, cwd: boundCwd, io: { ...f.command.io, exec: makeGitExec(boundCwd) } };
  command.io.exec = async (cmd, args, options) => {
    if (args[0] === "worktree" && args[1] === "move") throw makeGitProcessError({ command: "git", args, exitCode: 128, stderr: "Permission denied: occupied directory" });
    return f.exec(cmd, args, { cwd: boundCwd, ...options });
  };
  const result = await runRenameCommand(command, { sourceSlug: "source", targetSlug: "target" });
  expect(result).toMatchObject({ status: "renamed", checkout: { checkoutPath: f.checkout } });
  const notice = result.status === "renamed" && result.worktree && "followUpNotice" in result.worktree
    ? result.worktree.followUpNotice : undefined;
  const moveCommand = notice?.match(/(git worktree move -f -f [^\n]+), then run arc rename /u)?.[1];
  if (!moveCommand) throw new Error(`Missing move and replay in follow-up: ${notice}`);
  expect(lifecycleSuccess(await f.store.read({ reference: f.primary.reference })).reference.owner.name).toBe("target");
  const pending = { from: f.checkout, to: f.target, branch: detached ? null : "feat/target" };
  expect(await readWorktreeMarker(f.checkout)).toMatchObject({ kind: "present", marker: { wuName: "target", renameMovePending: pending } });

  // A replay before the move lands leaves the move pending for the follow-up to finish.
  expect(await runRenameCommand(command, { sourceSlug: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  const request = { checkoutPath: f.checkout, sourceSlug: "source", targetSlug: "target" };
  expect(await storeRenameAdapters(command).readCheckoutMove?.(request)).toEqual({ landed: false, to: f.target });
  expect(await readWorktreeMarker(f.checkout)).toMatchObject({ kind: "present", marker: { renameMovePending: pending } });

  // A Git shell alias executes the displayed command through Git's shell on every platform.
  await f.exec("git", ["-c", `alias.finish-rename=!${moveCommand}`, "finish-rename"]);
  const moved = { ...f.command, cwd: f.target, io: { ...f.command.io, exec: makeGitExec(f.target) } };
  expect(await storeRenameAdapters(moved).readCheckoutMove?.({ ...request, checkoutPath: f.target })).toMatchObject({ landed: true });
  expect(await runRenameCommand(moved, { sourceSlug: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  const settled = await readWorktreeMarker(f.target);
  expect(settled).toMatchObject({ kind: "present", marker: { wuName: "target", createdFor: { name: "target" } } });
  expect(settled.kind === "present" ? settled.marker.renameMovePending : "absent").toBeUndefined();
});

it("refuses a replay's branch catch-up until the recorded move lands, then settles the move and catches up", async () => {
  const f = await fixture(true);
  roots.push(f.checkout, f.target);
  // the checkout holds a linked branch other than the work branch the rename selects, so a replay has a catch-up due
  await f.exec("git", ["switch", "-c", "chore/source"], { cwd: f.checkout });
  lifecycleSuccess(await f.store.write({ action: "put", reference: f.primary.reference, expected: f.primary.version,
    content: f.primary.content, placement: { kind: "active" }, provenance: { verb: "link", lifecycleAction: "link" },
    links: { branches: [{ repository: "repo", ref: "chore/source", linkedAs: "created", excluded: [] },
      { repository: "repo", ref: "feat/source", linkedAs: "created", excluded: [] }] } }));
  const commandAt = (cwd: string) => ({ ...f.command, cwd, io: { ...f.command.io, exec: makeGitExec(cwd) } });
  const params = { sourceSlug: "source", targetSlug: "target" };
  expect(await runRenameCommand(commandAt(f.checkout), params)).toMatchObject({ status: "renamed" });
  const recorded = await readWorktreeMarker(f.checkout);
  expect(recorded).toMatchObject({ kind: "present", marker: { renameMovePending: { branch: "chore/source", to: f.target } } });
  const history = lifecycleSuccess(await f.store.history({ reference: f.primary.reference }));
  const held = async (checkout: string) => (await f.exec("git", ["symbolic-ref", "--short", "HEAD"], { cwd: checkout })).stdout.trim();

  expect(await runRenameCommand(commandAt(f.checkout), params)).toMatchObject({ status: "rejected",
    reason: expect.stringContaining("has not landed") });
  expect(await held(f.checkout)).toBe("chore/source");
  expect(await readWorktreeMarker(f.checkout)).toEqual(recorded);
  expect(lifecycleSuccess(await f.store.history({ reference: f.primary.reference }))).toEqual(history);

  await f.exec("git", ["worktree", "move", "-f", "-f", f.checkout, f.target]);
  expect(await runRenameCommand(commandAt(f.target), params)).toMatchObject({ status: "renamed" });
  expect(await held(f.target)).toBe("chore/target");
  const settled = await readWorktreeMarker(f.target);
  expect(settled).toMatchObject({ kind: "present", marker: { wuName: "target" } });
  expect(settled).not.toHaveProperty("marker.renameMovePending");
}, timeLimit("derived43790ms"));

/** a self-rename recorded from a checkout on a linked branch the rename does not select, so a replay has a catch-up due */
async function catchUpFixture() {
  const f = await fixture(true);
  await f.exec("git", ["switch", "-c", "chore/source"], { cwd: f.checkout });
  lifecycleSuccess(await f.store.write({ action: "put", reference: f.primary.reference, expected: f.primary.version,
    content: f.primary.content, placement: { kind: "active" }, provenance: { verb: "link", lifecycleAction: "link" },
    links: { branches: [{ repository: "repo", ref: "chore/source", linkedAs: "created", excluded: [] },
      { repository: "repo", ref: "feat/source", linkedAs: "created", excluded: [] }] } }));
  const commandAt = (cwd: string) => ({ ...f.command, cwd, io: { ...f.command.io, exec: makeGitExec(cwd) } });
  const params = { sourceSlug: "source", targetSlug: "target" };
  expect(await runRenameCommand(commandAt(f.checkout), params)).toMatchObject({ status: "renamed" });
  const held = async (checkout: string) => (await f.exec("git", ["symbolic-ref", "--short", "HEAD"], { cwd: checkout })).stdout.trim();
  return { f, commandAt, params, held };
}

it("names the checkout's own path in a replay's refusal, never another checkout now at the recorded source", async () => {
  const { f, commandAt, params } = await catchUpFixture();
  const elsewhere = `${f.root}.elsewhere`;
  roots.push(f.checkout, f.target, elsewhere);
  await f.exec("git", ["worktree", "move", "-f", "-f", f.checkout, elsewhere]);
  await f.exec("git", ["worktree", "add", "-b", "other/unit", f.checkout]);

  const result = await runRenameCommand(commandAt(elsewhere), params);
  expect(result).toMatchObject({ status: "rejected", reason: expect.stringContaining("has not landed") });
  const remedy = result.status === "rejected" ? result.remedy?.text ?? "" : "";
  expect(remedy).toMatch(/git worktree move -f -f \S*\.elsewhere'? \S*\.target/u);
  expect(remedy).not.toContain(".source");
  expect((await resolveWorktreePathsByBranch(f.exec)).get("other/unit")).toBe(f.checkout);
}, timeLimit("derived43790ms"));

it("settles only the move a replay read, refusing with branch, marker and record kept once the folder moved back", async () => {
  const { f, commandAt, held } = await catchUpFixture();
  roots.push(f.checkout, f.target);
  await f.exec("git", ["worktree", "move", "-f", "-f", f.checkout, f.target]);
  const recorded = await readWorktreeMarker(f.target);
  const history = lifecycleSuccess(await f.store.history({ reference: f.primary.reference }));
  const primary = commandAt(f.root);
  const adapters = storeRenameAdapters(primary);
  const read = adapters.readCheckoutMove!;

  const replay = await runStoreRename({ ...primary, exec: primary.io.exec, ...adapters, readCheckoutMove: async (request) => {
    const reading = await read(request);
    // the person moves the folder back between the replay's reading and its settlement
    await f.exec("git", ["worktree", "move", "-f", "-f", f.target, f.checkout]);
    return reading;
  } }, { operand: "source", targetSlug: "target" });

  expect(replay).toMatchObject({ status: "rejected" });
  expect(await held(f.checkout)).toBe("chore/source");
  expect(await readWorktreeMarker(f.checkout)).toEqual(recorded);
  expect(lifecycleSuccess(await f.store.history({ reference: f.primary.reference }))).toEqual(history);
}, timeLimit("derived43790ms"));

it.each(["inside", "outside"])("settles a landed move from %s when the repo name contains the former slug", async (replayFrom) => {
  const f = await fixture(true);
  const checkout = join(f.root, "source-framework.source");
  const destination = join(f.root, "source-framework.target");
  await f.exec("git", ["worktree", "move", f.checkout, checkout]);
  const commandAt = (cwd: string) => ({ ...f.command, cwd, io: { ...f.command.io, exec: makeGitExec(cwd) } });
  const params = { sourceSlug: "source", targetSlug: "target" };
  expect(await runRenameCommand(commandAt(checkout), params)).toMatchObject({ status: "renamed" });
  expect(await readWorktreeMarker(checkout)).toMatchObject({ kind: "present",
    marker: { renameMovePending: { from: checkout, to: destination } } });
  await f.exec("git", ["worktree", "move", "-f", "-f", checkout, destination]);

  expect(await runRenameCommand(commandAt(replayFrom === "inside" ? destination : f.root), params))
    .toMatchObject({ status: "renamed" });
  expect((await resolveWorktreePathsByBranch(f.exec)).get("feat/target")).toBe(destination);
  const settled = await readWorktreeMarker(destination);
  expect(settled).toMatchObject({ kind: "present", marker: { wuName: "target" } });
  expect(settled).not.toHaveProperty("marker.renameMovePending");
});

it("preserves a reverse rename's pending move when it replaces the marker observed by a replay", async () => {
  const f = await fixture(true);
  roots.push(f.checkout, f.target);
  const commandAt = (cwd: string) => ({ ...f.command, cwd, io: { ...f.command.io, exec: makeGitExec(cwd) } });
  const forward = { sourceSlug: "source", targetSlug: "target" };
  const reverse = { sourceSlug: "target", targetSlug: "source" };
  expect(await runRenameCommand(commandAt(f.checkout), forward)).toMatchObject({ status: "renamed" });
  await f.exec("git", ["worktree", "move", "-f", "-f", f.checkout, f.target]);
  const moved = commandAt(f.target);
  const path = resolveWorktreeMarkerPath(f.target);
  expect(await readWorktreeMarker(f.target))
    .toMatchObject({ marker: { renameMovePending: { to: f.target, newSlug: "target" } } });

  const read = storeRenameAdapters(moved).readCheckoutMove!;
  let reverseBytes: string | undefined;
  const replay = await runStoreRename({ ...moved, exec: moved.io.exec, readCheckoutMove: (request) => {
    // Complete the reverse rename after the replay reads the landed marker's bytes.
    mockReadFile.mockImplementationOnce(async (...args) => {
      const observed = await nativeFs.readFile(...args);
      expect(args[0]).toBe(path);
      expect(await runRenameCommand(moved, reverse)).toMatchObject({ status: "renamed" });
      reverseBytes = await nativeFs.readFile(path, "utf8");
      return observed;
    });
    return read(request);
  } }, { operand: forward.sourceSlug, targetSlug: forward.targetSlug });

  expect(JSON.parse(reverseBytes ?? "null")).toMatchObject({ wuName: "source",
    renameMovePending: { oldSlug: "target", newSlug: "source", from: f.target, to: f.checkout } });
  expect(await readFile(path, "utf8")).toBe(reverseBytes);
  expect(replay).toMatchObject({ status: "rejected",
    reason: expect.stringMatching(/generation-changed.*arc agenda session-init --json/u) });
  await f.exec("git", ["worktree", "move", "-f", "-f", f.target, f.checkout]);
  expect(await runRenameCommand(commandAt(f.checkout), reverse)).toMatchObject({ status: "renamed" });
  const settled = await readWorktreeMarker(f.checkout);
  expect(settled).toMatchObject({ kind: "present", marker: { wuName: "source" } });
  expect(settled).not.toHaveProperty("marker.renameMovePending");
}, timeLimit("derived43790ms"));

it.each([false, true])("rolls back only its tracking changes after record conflict, concurrent tracking=%s", async (concurrent) => {
  const f = await fixture(false);
  const key = "branch.feat/source";
  await f.exec("git", ["config", "--local", `${key}.remote`, "."]);
  await f.exec("git", ["config", "--local", "--add", `${key}.merge`, "refs/heads/main"]);
  await f.exec("git", ["config", "--local", "--add", `${key}.merge`, "refs/heads/extra"]);
  const batch = f.store.batch.bind(f.store); let once = true;
  f.store.batch = async (input) => {
    if (once) {
      once = false;
      lifecycleSuccess(await f.store.write({ action: "put", reference: f.primary.reference, expected: f.primary.version,
        placement: { kind: "active" }, content: f.primary.content, provenance: { verb: "edit", lifecycleAction: "edit" } }));
      if (concurrent) {
        await f.exec("git", ["config", "--local", "branch.feat/target.remote", "."]);
        await f.exec("git", ["config", "--local", "branch.feat/target.merge", "refs/heads/main"]);
      }
    }
    return batch(input);
  };
  const params = { sourceSlug: "source", targetSlug: "target" };
  expect(await runRenameCommand(f.command, params)).toMatchObject({ status: "rejected", refusal: { code: "version-conflict" } });
  expect(lifecycleSuccess(await f.store.read({ reference: f.primary.reference })).reference.owner.name).toBe("source");
  expect((await f.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout.trim()).toBe("feat/source");
  expect((await f.exec("git", ["config", "--local", "--get-all", `${key}.remote`])).stdout.trim()).toBe(".");
  expect((await f.exec("git", ["config", "--local", "--get-all", `${key}.merge`])).stdout.trim().split("\n"))
    .toEqual(concurrent ? ["refs/heads/main"] : ["refs/heads/main", "refs/heads/extra"]);
  expect(await runRenameCommand(f.command, params)).toMatchObject({ status: "renamed" });
  expect((await f.exec("git", ["for-each-ref", "--format=%(upstream)", "refs/heads/feat/target"])).stdout.trim()).toBe("");
}, timeLimit("derived43790ms"));


it("renames the promoted work branch while retaining the holder's Errand link and remote", async () => {
  const f = await fixture(false);
  await f.exec("git", ["switch", "-c", "chore/source", "main"]);
  const before = (await f.exec("git", ["rev-parse", "chore/source"])).stdout.trim();
  const remote = join(f.root, ".git", "remote.git");
  await f.exec("git", ["init", "--bare", remote]); await f.exec("git", ["remote", "add", "origin", remote]);
  await f.exec("git", ["push", "origin", "chore/source", "feat/source"]);
  const errand = { repository: "repo", ref: "chore/source", linkedAs: "created" as const, excluded: [] };
  lifecycleSuccess(await f.store.write({ action: "put", reference: f.primary.reference, expected: f.primary.version,
    content: f.primary.content, placement: { kind: "active" }, links: { branches: [errand, ...f.primary.links!.branches!] },
    provenance: { verb: "edit", lifecycleAction: "edit" } }));
  const input = RenameCommandInputSchema.parse({ slug: "source", newSlug: "target" });
  expect(await runRenameCommand(f.command, { sourceSlug: input.slug, targetSlug: input.newSlug })).toMatchObject({ status: "renamed",
    report: { keptBranches: [{ branch: "chore/source", reason: "other-link" }] } });
  const current = lifecycleSuccess(await f.store.read({ reference: f.primary.reference }));
  expect(current.links?.branches).toEqual([errand, { ...f.primary.links!.branches![0], ref: "feat/target" }]);
  expect((await f.exec("git", ["rev-parse", "chore/source"])).stdout.trim()).toBe(before);
  expect((await f.exec("git", ["symbolic-ref", "--short", "HEAD"])).stdout.trim()).toBe("chore/source");
  expect((await f.exec("git", ["ls-remote", "--heads", "origin", "refs/heads/chore/source"])).stdout).toContain(before);
  expect((await f.exec("git", ["ls-remote", "--heads", "origin", "refs/heads/feat/source"])).stdout).toBe("");
  expect((await f.exec("git", ["ls-remote", "--heads", "origin", "refs/heads/feat/target"])).stdout).toContain(before);
}, timeLimit("derived43790ms"));

it("reports a failed inner checkout rollback before receipt return and retries after owner repair", async () => {
  const f = await fixture(true), marker = await readFile(resolveWorktreeMarkerPath(f.checkout));
  f.command.io.exec = async (command, args, options) => {
    if (args[0] === "worktree" && args[1] === "move") {
      if (args.at(-2) === f.checkout) {
        await f.exec(command, args, options);
        throw makeGitProcessError({ command, args, exitCode: 128, stderr: "post-move failure" });
      }
      throw makeGitProcessError({ command, args, exitCode: 128, stderr: "owner must repair blocked inverse move" });
    }
    return f.exec(command, args, options);
  };
  const params = { sourceSlug: "source", targetSlug: "target" };
  const result = await runRenameCommand(f.command, params);
  expect(result).toMatchObject({ status: "rejected", recovery: { kind: "rollback",
    failures: [{ step: "checkout-rename", reason: expect.stringContaining("blocked inverse move") }],
    inspect: [["arc", "locus", "--json"], ["git", "worktree", "list", "--porcelain"]],
    repair: expect.stringMatching(/owner.*preserve/isu), retryAfterRepair: [["arc", "rename", "source", "target"]] } });
  if (result.status !== "rejected") throw new Error("Expected rejected preparation");
  expect(result.recovery?.failures[0]?.reason).toContain(f.target);
  expect(lifecycleSuccess(await f.store.read({ reference: f.primary.reference }))).toEqual(f.primary);
  expect(await readWorktreeMarker(f.target)).toMatchObject({ kind: "present", marker: { wuName: "target" } });
  await expect(readFile(resolveWorktreeMarkerPath(f.checkout))).rejects.toMatchObject({ code: "ENOENT" });
  f.command.io.exec = f.exec;
  await f.exec("git", ["worktree", "move", "-f", "-f", f.target, f.checkout]);
  await writeFile(resolveWorktreeMarkerPath(f.checkout), marker);
  expect(await runRenameCommand(f.command, params)).toMatchObject({ status: "renamed" });
  expect(lifecycleSuccess(await f.store.read({ reference: f.primary.reference })).reference.owner.name).toBe("target");
}, timeLimit("derived43790ms"));

it("retains compensation before the adapter's final marker observation and preserves a concurrent generation", async () => {
  const f = await fixture(false), path = resolveWorktreeMarkerPath(f.checkout), original = await readFile(path);
  const adapter = storeRenameAdapters(f.command).renameCheckout!;
  let concurrent: Buffer | undefined;
  const result = await runStoreRename({ store: f.store, cwd: f.root, exec: f.exec, baseBranch: "main", projectId: async () => "repo",
    locusPorts: { checkMarkerExclusivity: async () => ({ kind: "clear" }), findHoldingCheckout: boundHolderLookup(f.primary, () => f.checkout),
      writeAnchoredMarker: async () => ({ kind: "unadmitted" }) },
    renameCheckout: (request, onPrepared) => adapter(request, (receipt) => {
      onPrepared?.(receipt);
      const marker = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      concurrent = Buffer.from(`${JSON.stringify({ ...marker, spawningIdentity: "another-user" })}\n`);
      writeFileSync(path, concurrent);
    }),
  }, { operand: "source", targetSlug: "target" });
  expect(result).toMatchObject({ status: "rejected", reason: expect.stringContaining("marker changed"),
    recovery: { kind: "rollback", failures: [{ step: "checkout-rename", reason: expect.stringContaining("marker changed") }],
      retryAfterRepair: [["arc", "rename", "source", "target"]] } });
  expect(await readFile(path)).toEqual(concurrent);
  expect(lifecycleSuccess(await f.store.read({ reference: f.primary.reference }))).toEqual(f.primary);
  await writeFile(path, original);
  expect(await runRenameCommand(f.command, { sourceSlug: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
});

/** a rename recorded from inside its own checkout, whose folder move is still to come */
async function deferredFixture() {
  const f = await fixture(true);
  roots.push(f.checkout, f.target);
  const commandAt = (cwd: string, exec = makeGitExec(cwd)) => ({ ...f.command, cwd, io: { ...f.command.io, exec } });
  const params = { sourceSlug: "source", targetSlug: "target" };
  return { f, commandAt, params };
}
const registeredAt = async (exec: ReturnType<typeof makeGitExec>, branch: string) =>
  (await resolveWorktreePathsByBranch(exec)).get(branch);
const recoveredTextOf = (result: Awaited<ReturnType<typeof runRenameCommand>>): string =>
  result.status === "rejected" ? `${result.reason}\n${result.remedy?.text ?? ""}` : "";

it("refuses a replay whose checkout moved away after it was selected, keeping the branch its move records", async () => {
  const { f, params, held } = await catchUpFixture();
  const elsewhere = `${f.root}.elsewhere`;
  roots.push(f.checkout, f.target, elsewhere);
  const recorded = await readWorktreeMarker(f.checkout);
  const history = lifecycleSuccess(await f.store.history({ reference: f.primary.reference }));
  let moved = false;
  const command = { ...f.command, io: { ...f.command.io, exec: (async (cmd, args, options) => {
    if (!moved && args[0] === "remote") {
      moved = true;
      await f.exec("git", ["worktree", "move", "-f", "-f", f.checkout, elsewhere]);
      await f.exec("git", ["worktree", "add", "-b", "other/unit", f.checkout]);
    }
    return f.exec(cmd, args, options);
  }) as typeof f.exec } };

  const result = await runRenameCommand(command, params);
  expect(moved).toBe(true);
  expect(result).toMatchObject({ status: "rejected", reason: expect.stringContaining("moved") });
  expect(await held(elsewhere)).toBe("chore/source");
  expect(await readWorktreeMarker(elsewhere)).toEqual(recorded);
  expect(lifecycleSuccess(await f.store.history({ reference: f.primary.reference }))).toEqual(history);
}, timeLimit("derived43790ms"));

it("names the worktree registered at a replay's destination, and the forced move only once that is free", async () => {
  const { f, commandAt, params } = await catchUpFixture();
  roots.push(f.checkout, f.target, `${f.target}.saved`, `${f.target}.kept`);
  await f.exec("git", ["worktree", "add", "-b", "other/target", f.target]);
  await f.exec("git", ["worktree", "lock", "--reason", "other unit", f.target]);
  // a locked registration whose folder is missing is the one a doubly forced move would drop
  await nativeFs.rename(f.target, `${f.target}.saved`);

  const occupied = await runRenameCommand(commandAt(f.checkout), params);
  expect(occupied).toMatchObject({ status: "rejected", reason: expect.stringContaining("other/target") });
  expect(recoveredTextOf(occupied)).not.toContain("worktree move -f");
  expect(recoveredTextOf(occupied)).toContain("arc rename 'source' 'target'");
  expect(await registeredAt(f.exec, "other/target")).toBe(f.target);

  await nativeFs.rename(`${f.target}.saved`, f.target);
  await f.exec("git", ["worktree", "move", "-f", "-f", f.target, `${f.target}.kept`]);
  expect(recoveredTextOf(await runRenameCommand(commandAt(f.checkout), params)))
    .toContain(`git worktree move -f -f '${f.checkout}' '${f.target}'`);
}, timeLimit("derived43790ms"));

it("records a self-rename's move without prescribing it onto another worktree's registration", async () => {
  const { f, commandAt, params } = await deferredFixture();
  await f.exec("git", ["worktree", "add", "-b", "other/target", f.target]);

  const result = await runRenameCommand(commandAt(f.checkout), params);
  expect(result).toMatchObject({ status: "renamed", worktree: { from: f.checkout, to: f.target } });
  const notice = result.status === "renamed" && result.worktree && "followUpNotice" in result.worktree
    ? result.worktree.followUpNotice : undefined;
  expect(notice).toContain("other/target");
  expect(notice).toContain("arc agenda session-init --json");
  expect(notice).not.toContain("worktree move -f");
  expect(await readWorktreeMarker(f.checkout)).toMatchObject({ kind: "present", marker: { renameMovePending: { to: f.target } } });
}, timeLimit("derived43790ms"));

it("reads the holder's branch past a tag of the same name, in a fresh rename and in a replay", async () => {
  const fresh = await fixture(true);
  roots.push(fresh.checkout, fresh.target);
  await fresh.exec("git", ["tag", "feat/source"]);
  expect(await runRenameCommand(fresh.command, { sourceSlug: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  expect(await registeredAt(fresh.exec, "feat/target")).toBe(fresh.target);

  const { f, commandAt, params, held } = await catchUpFixture();
  roots.push(f.checkout, f.target);
  await f.exec("git", ["tag", "chore/source"]);
  expect(await runRenameCommand(commandAt(f.checkout), params)).toMatchObject({ status: "rejected",
    reason: expect.stringContaining("has not landed") });
  await f.exec("git", ["worktree", "move", "-f", "-f", f.checkout, f.target]);
  expect(await runRenameCommand(commandAt(f.target), params)).toMatchObject({ status: "renamed" });
  expect(await held(f.target)).toBe("chore/target");
  expect(lifecycleSuccess(await f.store.read({ reference: f.primary.reference })).links?.branches?.map(link => link.ref))
    .toContain("chore/target");
}, timeLimit("derived43790ms"));

it.each(["replay", "settlement"] as const)("keeps the pending move when a read fails after a %s's marker write", async (path) => {
  const { f, commandAt, params } = await deferredFixture();
  expect(await runRenameCommand(commandAt(f.checkout), params)).toMatchObject({ status: "renamed" });
  await f.exec("git", ["worktree", "move", "-f", "-f", f.checkout, f.target]);
  const markerPath = resolveWorktreeMarkerPath(f.target), recorded = await readFile(markerPath);
  let failed = false;
  const at = makeGitExec(f.target);
  const command = commandAt(f.target, async (cmd, args, options) => {
    if (!failed && args[0] === "worktree" && args[1] === "list" && !readFileSync(markerPath, "utf8").includes("renameMovePending")) {
      failed = true;
      if (path === "settlement") throw makeGitProcessError({ command: "git", args, exitCode: 128, stderr: "roster read failed" });
      // the transaction's own check passes; the adapter's final reading of the marker is the one that fails
      let reads = 0;
      mockReadFile.mockImplementation(async (...read) => {
        if (read[0] === markerPath && ++reads === 2) {
          mockReadFile.mockImplementation(nativeFs.readFile);
          throw Object.assign(new Error("marker read failed"), { code: "EIO" });
        }
        return nativeFs.readFile(...read);
      });
    }
    return at(cmd, args, options);
  });
  const settleMove = digestBytes(recorded);

  const result = await runRenameCommand(command, path === "settlement"
    ? { ...params, sourceSlug: boundWorkUnitSubject(f.primary).uid, settleMove } : params);
  expect(failed).toBe(true);
  expect(result).toMatchObject({ status: "rejected", reason: expect.stringContaining("read failed") });
  expect(await readFile(markerPath)).toEqual(recorded);
}, timeLimit("derived43790ms"));

it.each([true, false])("reports a renamed branch still unpublished when its move settles, push failed=%s", async (failPush) => {
  const { f, commandAt, params } = await deferredFixture(), remote = join(f.root, ".git", "remote.git");
  await f.exec("git", ["init", "--bare", remote]); await f.exec("git", ["remote", "add", "origin", remote]);
  await f.exec("git", ["push", "-u", "origin", "feat/source"]);
  const at = makeGitExec(f.checkout);
  expect(await runRenameCommand(commandAt(f.checkout, async (cmd, args, options) => {
    if (failPush && args[0] === "push") throw makeGitProcessError({ command: "git", args, exitCode: 1, stderr: "temporary push failure" });
    return at(cmd, args, options);
  }), params)).toMatchObject({ status: failPush ? "partial" : "renamed" });
  await f.exec("git", ["worktree", "move", "-f", "-f", f.checkout, f.target]);
  const { uid } = boundWorkUnitSubject(f.primary);
  const settle = { sourceSlug: uid, targetSlug: "target", settleMove: digestBytes(await readFile(resolveWorktreeMarkerPath(f.target))) };

  const settled = await runRenameCommand(commandAt(f.target), settle);
  expect(settled).toMatchObject({ status: "renamed", advisories: failPush
    ? [expect.stringMatching(new RegExp(`feat/target.*feat/source.*arc rename '${uid}' 'target'`, "su"))] : [] });
  expect(await readWorktreeMarker(f.target)).not.toHaveProperty("marker.renameMovePending");
  expect(await runRenameCommand(commandAt(f.target), { ...params, sourceSlug: uid })).toMatchObject({ status: "renamed" });
  expect((await f.exec("git", ["ls-remote", "--heads", "origin", "refs/heads/feat/target"])).stdout).toContain("feat/target");
}, timeLimit("derived43790ms"));

it("settles a move offline, saying the renamed branch's publication could not be checked", async () => {
  const { f, commandAt, params } = await deferredFixture();
  expect(await runRenameCommand(commandAt(f.checkout), params)).toMatchObject({ status: "renamed" });
  await f.exec("git", ["worktree", "move", "-f", "-f", f.checkout, f.target]);
  await f.exec("git", ["remote", "add", "origin", join(f.root, ".git", "missing.git")]);

  expect(await runRenameCommand(commandAt(f.target), { ...params, sourceSlug: boundWorkUnitSubject(f.primary).uid,
    settleMove: digestBytes(await readFile(resolveWorktreeMarkerPath(f.target))) })).toMatchObject({ status: "renamed",
    advisories: [expect.stringMatching(/Could not check whether origin has the renamed branch feat\/target/u)] });
  expect(await readWorktreeMarker(f.target)).not.toHaveProperty("marker.renameMovePending");
}, timeLimit("derived43790ms"));
