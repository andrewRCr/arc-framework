/** removing a checkout keeps work that a plain git status does not show, and still removes one that holds none */
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanupTempDir, createTempRepo, makeGitExec } from "../helpers/integration.js";
import { readWorktreeLock } from "../helpers/worktree-lock.js";
import { removeDeliveryGateCheckout } from "../../src/lib/delivery/residue-reaping.js";
import { removeCheckoutCommand } from "../../src/lib/git/checkout-work.js";
import { quoteShellArgument } from "../../src/lib/release/commit-message-retry.js";
import { createExecaRawGitExec } from "../../src/lib/git/process-executor.js";
import { isWorktreeClean } from "../../src/lib/git/worktree-cleanup.js";
import {
  checkWorktreeRemoval, describeRemovalRefusal, lockSpawnedCheckout, PROJECTION_LOCK_REASON, readCheckoutChanges, removeWorktreeCheckout,
} from "../../src/lib/git/worktree-removal.js";

let root: string | undefined;
afterEach(async () => { if (root !== undefined) await cleanupTempDir(root); root = undefined; });

/** a repository that ignores one folder, with a linked checkout on its own branch */
async function fixture() {
  const repository = root = await createTempRepo();
  const exec = makeGitExec(repository), path = join(repository, "checkout"), nested = join(path, "ignored", "agent");
  await writeFile(join(repository, ".gitignore"), "ignored\ncheckout/\n");
  await writeFile(join(repository, "settings.txt"), "shared\n");
  await mkdir(join(repository, "kept"));
  await writeFile(join(repository, "kept", "other.txt"), "other\n");
  await exec("git", ["add", "."]);
  await exec("git", ["commit", "-m", "base"]);
  await exec("git", ["worktree", "add", "-b", "topic", path]);
  return {
    path, nested, exec, git: makeGitExec(path),
    nest: () => exec("git", ["worktree", "add", "-b", "agent", nested]),
    remove: (beforeRetire?: () => Promise<void>) => removeWorktreeCheckout({ exec, checkoutPath: path, primaryWorktreePath: repository, beforeRetire }),
    refusal: async () => {
      const check = await checkWorktreeRemoval({ exec, checkoutPath: path, disposition: "remove" });
      if (check.kind !== "refused") throw new Error(`Expected a refusal, got ${check.kind}`);
      return describeRemovalRefusal(check);
    },
    lock: () => exec("git", ["worktree", "lock", "--reason", "mine", path]),
  };
}

/** find the command a refusal gives for seeing one file's edit, and run it */
async function showEdit(git: ReturnType<typeof makeGitExec>, text: string, file = "settings.txt") {
  const [mode, oid] = (await git("git", ["ls-files", "-s", file])).stdout.split(" "), entry = `${mode},${oid},${file}`;
  expect(text).toContain(` update-index --cacheinfo ${quoteShellArgument(entry)} --no-assume-unchanged -- ${quoteShellArgument(file)}`);
  await git("git", ["update-index", "--cacheinfo", entry, "--no-assume-unchanged", "--", file]);
  expect((await git("git", ["status", "--porcelain"])).stdout).toContain(` M ${file}`);
}

it("keeps a checkout holding another registered checkout, and removes it once that one is gone", async () => {
  const h = await fixture();
  await h.nest();
  await writeFile(join(h.nested, "draft.txt"), "unsaved\n");
  const refused = await h.remove();
  expect(refused).toMatchObject({ kind: "refused", check: { reason: "nested-checkout", paths: [expect.stringMatching(/ignored.agent$/u)] } });
  expect(await readFile(join(h.nested, "draft.txt"), "utf8")).toBe("unsaved\n");
  expect(await h.refusal()).toMatch(/holds another checkout: .*; commit or discard the changes in .*ignored.agent: draft.txt. Then retry for the commands/u);

  await rm(join(h.nested, "draft.txt"));
  expect(await h.refusal()).toMatch(/run git -c status.showUntrackedFiles=normal worktree remove .*ignored.agent'?, then retry/u);
  await h.exec("git", ["worktree", "remove", h.nested]);
  expect(await h.remove()).toEqual({ kind: "removed" });
});

it.each(["an untracked file the settings hide", "an edit a mark hides"])("suggests no removal command while a nested checkout holds %s", async (held) => {
  const h = await fixture(), git = makeGitExec(h.nested);
  await h.nest();
  if (held.startsWith("an untracked")) {
    await h.exec("git", ["config", "status.showUntrackedFiles", "no"]);
    await writeFile(join(h.nested, "draft.txt"), "unsaved\n");
  } else {
    await git("git", ["update-index", "--skip-worktree", "settings.txt"]);
    await writeFile(join(h.nested, "settings.txt"), "mine\n");
  }
  const text = await h.refusal();
  expect(text).toContain(held.startsWith("an untracked") ? "draft.txt" : "update-index --cacheinfo ");
  expect(text).not.toContain("worktree remove");
  if (held.startsWith("an edit")) await showEdit(git, text);

  // the command it gives later refuses a file that has appeared since
  if (held.startsWith("an untracked")) {
    await rm(join(h.nested, "draft.txt"));
    const refused = await h.remove();
    if (refused.kind !== "refused" || refused.check.reason !== "nested-checkout") throw new Error(`Expected a refusal, got ${JSON.stringify(refused)}`);
    const path = refused.check.paths[0] ?? "";
    expect(await h.refusal()).toContain(removeCheckoutCommand(path));
    await writeFile(join(h.nested, "draft.txt"), "unsaved\n");
    await expect(h.exec("git", ["-c", "status.showUntrackedFiles=normal", "worktree", "remove", path])).rejects.toThrow(/contains modified or untracked files/u);
  }
});

it("names a nested checkout it can't look into, and gives no removal command", async () => {
  const h = await fixture(), link = join(h.nested, ".git");
  await h.nest();
  const working = await readFile(link, "utf8");
  await writeFile(link, "gitdir: /missing\n");
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "nested-checkout", unreadable: [{ path: expect.stringMatching(/ignored.agent$/u) }] } });
  expect(await h.refusal()).toMatch(/ARC can't tell what .*ignored.agent holds: .*save any work there by hand before you repair or remove it. Then retry$/su);
  expect(await h.refusal()).not.toContain("worktree remove");
  await writeFile(link, working);
  expect(await h.refusal()).toMatch(/worktree remove .*ignored.agent'?, then retry$/u);
});

it("counts a nested checkout as there when it can't look at the folder", async () => {
  const h = await fixture();
  await h.nest();
  const check = await checkWorktreeRemoval({ exec: h.exec, checkoutPath: h.path, disposition: "remove", folderExists: async (path) => {
    if (path !== h.path) throw new Error("permission denied");
    return true;
  } });
  expect(check).toMatchObject({ kind: "refused", reason: "nested-checkout", paths: [expect.stringMatching(/ignored.agent$/u)] });
});

it("says what is inside a locked checkout before it says who locked it", async () => {
  const h = await fixture();
  await h.nest();
  await h.lock();
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "nested-checkout" } });
  await h.exec("git", ["worktree", "remove", h.nested]);
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "locked", lockReason: "mine" } });
});

it("keeps a nested checkout that has no changes, since only its registration may hold its commits", async () => {
  const h = await fixture();
  await h.nest();
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "nested-checkout" } });
  expect(existsSync(h.nested)).toBe(true);
});

it("suggests removing the innermost nested checkout first, so no suggested command deletes another", async () => {
  const h = await fixture(), innermost = join(h.nested, "ignored", "inner");
  await h.nest();
  await h.exec("git", ["worktree", "add", "-b", "inner", innermost]);
  const refused = await h.remove();
  if (refused.kind !== "refused" || refused.check.reason !== "nested-checkout") throw new Error(`Expected a refusal, got ${JSON.stringify(refused)}`);
  expect(refused.check.paths).toEqual([expect.stringMatching(/agent.ignored.inner$/u), expect.stringMatching(/ignored.agent$/u)]);
  for (const path of refused.check.paths) {
    expect(existsSync(path)).toBe(true);
    await h.exec("git", ["worktree", "remove", path]);
  }
  expect(await h.remove()).toEqual({ kind: "removed" });
});

// macOS and Windows refuse to create such a name
it.runIf(process.platform === "linux").each([true, false])("keeps a checkout holding another whose folder name isn't UTF-8, with that folder there: %s", async (present) => {
  const h = await fixture(), nested = Buffer.concat([Buffer.from(join(h.path, "ignored", "ag")), Buffer.from([0xe9])]);
  const worktree = (verb: string) => h.git("sh", ["-c", `git worktree ${verb} "$(printf 'ignored/ag\\351')"`]);
  await worktree("add -b agent");
  const draft = Buffer.concat([nested, Buffer.from("/draft.txt")]);
  if (present) await writeFile(draft, "unsaved\n");
  else await rm(nested, { recursive: true });

  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "nested-checkout", unreadable: [{ path: expect.stringMatching(/ignored.ag\uFFFD$/u) }] } });
  expect(existsSync(h.path)).toBe(true);
  expect(existsSync(draft)).toBe(present);
  expect(await h.refusal()).toMatch(/its name isn't valid UTF-8.*save any work there and remove it by hand, or run git worktree prune if its folder is gone. Then retry$/u);
  expect(await h.refusal()).not.toContain("worktree remove");
  if (present) { await rm(draft); await worktree("remove"); }
  else await h.exec("git", ["worktree", "prune"]);
  expect(await h.remove()).toEqual({ kind: "removed" });
});

it.runIf(process.platform === "linux")("suggests no command for nested checkouts whose names decode alike, or for the one that holds them", async () => {
  const h = await fixture(), named = (name: string) => `"$(printf 'ignored/ag\\${name}')"`;
  await h.nest();
  await makeGitExec(h.nested)("sh", ["-c", `git worktree add -b first ${named("351")} && git worktree add -b second ${named("357\\277\\275")} && printf unsaved > ${named("351")}/draft.txt`]);
  const refused = await h.remove();
  expect(refused).toMatchObject({ kind: "refused", check: { reason: "nested-checkout", unreadable: [{}, {}] } });
  expect(refused).not.toHaveProperty("check.work");
  expect(await h.refusal()).not.toContain("worktree remove");
});

it("removes a checkout beside another whose name it begins", async () => {
  const h = await fixture();
  await h.exec("git", ["worktree", "add", "-b", "longer", `${h.path}-longer`]);
  expect(await h.remove()).toEqual({ kind: "removed" });
  expect(existsSync(`${h.path}-longer`)).toBe(true);
});

it("lists untracked files that the person's Git settings hide", async () => {
  const h = await fixture();
  await h.exec("git", ["config", "status.showUntrackedFiles", "no"]);
  await writeFile(join(h.path, "draft.txt"), "unsaved\n");
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["draft.txt"] } });
  expect(await readFile(join(h.path, "draft.txt"), "utf8")).toBe("unsaved\n");
  expect(await isWorktreeClean({ exec: h.exec, cwd: h.path })).toBe(false);
  expect(await readCheckoutChanges(h.exec, h.path)).toEqual({ kind: "known", paths: ["draft.txt"] });
});

it.each([
  { marks: ["--skip-worktree"], hidden: ["skip-worktree"] },
  { marks: ["--assume-unchanged"], hidden: ["assume-unchanged"] },
  { marks: ["--skip-worktree", "--assume-unchanged"], hidden: ["skip-worktree", "assume-unchanged"] },
])("keeps a checkout whose edited file is marked $marks, and says how to see the edit", async ({ marks, hidden }) => {
  const h = await fixture();
  for (const mark of marks) await h.git("git", ["update-index", mark, "settings.txt"]);
  await writeFile(join(h.path, "settings.txt"), "mine\n");
  const index = await readFile((await h.git("git", ["rev-parse", "--git-path", "index"])).stdout.trim());

  const refused = await h.remove();
  expect(refused).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["settings.txt"], hidden: hidden.map((mark) => ({ mark })) } });
  expect(await readFile(join(h.path, "settings.txt"), "utf8")).toBe("mine\n");
  expect(await readFile((await h.git("git", ["rev-parse", "--git-path", "index"])).stdout.trim())).toEqual(index);

  const text = await h.refusal();
  for (const mark of hidden) expect(text).toContain(`marked ${mark}; to see the edits, run git -C ${quoteShellArgument(h.path)} update-index `);
  await showEdit(h.git, text);
  await h.git("git", ["restore", "settings.txt"]);
  expect(await h.remove()).toEqual({ kind: "removed" });
});

// macOS and Windows refuse to create such a name
it.runIf(process.platform === "linux").each([
  { mark: "skip-worktree", exit: "clearing the mark" }, { mark: "assume-unchanged", exit: "clearing the mark" },
  { mark: "skip-worktree", exit: "leaving the sparse checkout" },
])("keeps a checkout whose $mark file has a name that isn't UTF-8, until $exit", async ({ mark, exit }) => {
  const h = await fixture(), name = Buffer.from([0x63, 0x61, 0x66, 0xe9]), file = Buffer.concat([Buffer.from(`${h.path}/`), name]);
  const setMark = (option: string) => createExecaRawGitExec(h.path)(["update-index", option, "-z", "--stdin"], { input: Buffer.concat([name, Buffer.from([0])]) });
  await writeFile(file, "shared\n");
  await h.git("git", ["add", "."]);
  await h.git("git", ["commit", "-m", "old encoding"]);
  if (exit === "leaving the sparse checkout") await h.git("git", ["sparse-checkout", "set", "--no-cone", "/settings.txt"]);
  else { await setMark(`--${mark}`); await writeFile(file, "mine\n"); }

  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "unobservable" } });
  expect(existsSync(file)).toBe(exit === "clearing the mark");
  const text = await h.refusal();
  expect(text).toContain(`the exact name of caf\uFFFD in ${h.path}, likely because it isn't valid UTF-8, and the file is marked ${mark}`);
  if (exit === "leaving the sparse checkout") {
    expect(text).toContain("git sparse-checkout disable");
    await h.git("git", ["sparse-checkout", "disable"]);
  } else {
    expect(text).toContain(`save any edit in the file elsewhere, then clear its mark there with git update-index --no-${mark}`);
    await setMark(`--no-${mark}`);
    expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty" } });
    expect(await readFile(file, "utf8")).toBe("mine\n");
    await h.git("git", ["restore", "."]);
  }
  expect(await h.remove()).toEqual({ kind: "removed" });
});

it.each(["--skip-worktree", "--assume-unchanged"])("keeps a %s file's edit that keeps its length and time, also after the command that shows it", async (mark) => {
  const h = await fixture(), file = join(h.path, "settings.txt");
  // an old time, which an edit then keeps, leaves Git only the length to go by
  const old = new Date("2026-01-01T00:00:00Z");
  await h.exec("git", ["config", "core.trustctime", "false"]);
  await utimes(file, old, old);
  await h.git("git", ["update-index", "--refresh"]);
  await h.git("git", ["update-index", mark, "settings.txt"]);
  await writeFile(file, "mine..\n");
  await utimes(file, old, old);
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["settings.txt"] } });
  await showEdit(h.git, await h.refusal());
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["settings.txt"] } });
  expect(await readFile(file, "utf8")).toBe("mine..\n");
  await h.git("git", ["restore", "settings.txt"]);
  expect(await h.remove()).toEqual({ kind: "removed" });
});

it("sees an edit where Git's settings mark every file, and removes the checkout once it is gone", async () => {
  const h = await fixture();
  await h.exec("git", ["config", "core.ignoreStat", "true"]);
  await h.git("git", ["update-index", "--assume-unchanged", "settings.txt"]);
  await writeFile(join(h.path, "settings.txt"), "mine\n");
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["settings.txt"] } });
  await showEdit(h.git, await h.refusal());
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["settings.txt"] } });
  await writeFile(join(h.path, "settings.txt"), "shared\n");
  expect(await h.remove()).toEqual({ kind: "removed" });
});

it.runIf(process.platform === "linux").each(["--skip-worktree", "--assume-unchanged"])("keeps a checkout whose %s file shares its decoded name with another", async (mark) => {
  const h = await fixture(), name = Buffer.from([0x63, 0x61, 0x66, 0xe9]), file = Buffer.concat([Buffer.from(`${h.path}/`), name]);
  await writeFile(file, "shared\n");
  await writeFile(join(h.path, "caf\uFFFD"), "other\n");
  await h.git("git", ["add", "."]);
  await h.git("git", ["commit", "-m", "two names"]);
  await createExecaRawGitExec(h.path)(["update-index", mark, "-z", "--stdin"], { input: Buffer.concat([name, Buffer.from([0])]) });
  await writeFile(file, "mine\n");
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "unobservable" } });
  expect(await readFile(file, "utf8")).toBe("mine\n");
});

/** a checkout a delivery makes for resolving a conflict, with another one's place inside it */
async function deliveryFixture() {
  const h = await fixture(), gate = join(h.path, "..", ".git", "arc", "delivery-resolutions", "plan", "member"), git = makeGitExec(gate), inner = join(gate, "ignored", "agent");
  await h.exec("git", ["worktree", "add", "--detach", gate]);
  const expectedHead = (await git("git", ["rev-parse", "HEAD"])).stdout.trim();
  /** run one step just before the first Git command that the pattern matches */
  const remove = (step?: () => Promise<unknown>, before = /^worktree remove/u) => removeDeliveryGateCheckout({ path: gate, expectedHead, pathExists: async (path) => existsSync(path),
    exec: async (command, args, options) => {
      if (before.test(args.join(" "))) { const once = step; step = undefined; await once?.(); }
      return h.exec(command, args, options);
    } });
  return { h, gate, git, inner, remove };
}

it.each([
  { arrival: "another checkout", reason: "dirty" }, { arrival: "a commit", reason: "head-mismatch" }, { arrival: "a branch", reason: "attached" },
])("keeps a delivery's conflict-resolution checkout that gains $arrival while its contents are read", async ({ arrival, reason }) => {
  const { h, gate, git, inner, remove } = await deliveryFixture();
  const arrive = async () => {
    if (arrival === "another checkout") { await h.exec("git", ["worktree", "add", "-b", "agent", inner]); await writeFile(join(inner, "draft.txt"), "unsaved\n"); }
    if (arrival === "a commit") await git("git", ["commit", "--allow-empty", "-m", "late"]);
    if (arrival === "a branch") await git("git", ["switch", "-c", "late"]);
  };
  expect(await remove(arrive, /^ls-files/u)).toEqual({ status: "refused", reason });
  expect(existsSync(arrival === "another checkout" ? join(inner, "draft.txt") : gate)).toBe(true);
});

it.each(["its folder", "the folder above it"])("removes a delivery's conflict-resolution checkout once a file stands where a nested one had %s", async (place) => {
  const { h, inner, remove } = await deliveryFixture(), folder = dirname(inner);
  await h.exec("git", ["worktree", "add", "-b", "agent", inner]);
  await rm(folder, { recursive: true });
  if (place === "its folder") { await mkdir(folder); await writeFile(inner, "a file\n"); }
  else await writeFile(folder, "a file\n");
  expect(await remove()).toEqual({ status: "removed" });
});

it.each(["another checkout", "an edit a mark hides", "an untracked file the settings hide"])("keeps a delivery's conflict-resolution checkout that holds %s", async (held) => {
  const { h, gate, git, inner, remove } = await deliveryFixture();
  if (held === "another checkout") await h.exec("git", ["worktree", "add", "-b", "agent", inner]);
  if (held === "an edit a mark hides") {
    await git("git", ["update-index", "--skip-worktree", "settings.txt"]);
    await writeFile(join(gate, "settings.txt"), "mine\n");
  }
  if (held === "an untracked file the settings hide") {
    await h.exec("git", ["config", "status.showUntrackedFiles", "no"]);
    expect(await remove(() => writeFile(join(gate, "draft.txt"), "unsaved\n"))).toEqual({ status: "refused", reason: "remove-failed" });
    await rm(join(gate, "draft.txt"));
  } else {
    expect(await remove()).toEqual({ status: "refused", reason: "dirty" });
    if (held === "another checkout") await h.exec("git", ["worktree", "remove", inner]);
    else await writeFile(join(gate, "settings.txt"), "shared\n");
  }
  expect(await remove()).toEqual({ status: "removed" });
});

it("names changes Git reports beside the ones a mark hides", async () => {
  const h = await fixture();
  await h.git("git", ["update-index", "--skip-worktree", "settings.txt"]);
  await writeFile(join(h.path, "settings.txt"), "mine\n");
  await writeFile(join(h.path, "draft.txt"), "unsaved\n");
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["draft.txt", "settings.txt"] } });
});

it.each(["a plain checkout", "an unedited skip-worktree file", "an unedited assume-unchanged file",
  "a marked file whose line endings Git converts", "a sparse checkout",
  "a nested registration whose folder is gone", "a nested registration whose parent folder is now a file"])("removes %s", async (state) => {
  const h = await fixture();
  if (state.includes("skip-worktree")) await h.git("git", ["update-index", "--skip-worktree", "settings.txt"]);
  if (state.includes("assume-unchanged")) await h.git("git", ["update-index", "--assume-unchanged", "settings.txt"]);
  if (state.includes("line endings")) {
    await h.exec("git", ["config", "core.autocrlf", "true"]);
    await rm(join(h.path, "settings.txt"));
    await h.git("git", ["restore", "settings.txt"]);
    expect(await readFile(join(h.path, "settings.txt"), "utf8")).toBe("shared\r\n");
    await h.git("git", ["update-index", "--skip-worktree", "settings.txt"]);
  }
  if (state === "a sparse checkout") {
    await h.git("git", ["sparse-checkout", "set", "--no-cone", "/settings.txt"]);
    expect(existsSync(join(h.path, "kept"))).toBe(false);
  }
  if (state.startsWith("a nested")) { await h.nest(); await rm(h.nested, { recursive: true }); }
  if (state.endsWith("now a file")) {
    await rm(join(h.path, "ignored"), { recursive: true });
    await writeFile(join(h.path, "ignored"), "a file\n");
  }
  expect(await h.remove()).toEqual({ kind: "removed" });
  expect(existsSync(h.path)).toBe(false);
});

it.each(["another checkout", "a hidden untracked file"])("keeps and relocks a checkout that gains %s after the check", async (arrival) => {
  const h = await fixture();
  expect(await lockSpawnedCheckout(h.exec, h.path)).toEqual({ kind: "locked" });
  await h.exec("git", ["config", "status.showUntrackedFiles", "no"]);
  let looks = 0;
  const failed = await h.remove(async () => {
    if (++looks !== 2) return;
    if (arrival === "another checkout") await h.nest();
    else await writeFile(join(h.path, "draft.txt"), "unsaved\n");
  });
  expect(failed).toMatchObject({ kind: "failed", step: "remove" });
  expect(existsSync(arrival === "another checkout" ? h.nested : join(h.path, "draft.txt"))).toBe(true);
  expect(await readWorktreeLock(h.exec, h.path)).toBe(PROJECTION_LOCK_REASON);
});
