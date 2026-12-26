/** removing a checkout keeps work that a plain git status does not show, and still removes one that holds none */
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanupTempDir, createTempRepo, makeGitExec } from "../helpers/integration.js";
import { readWorktreeLock } from "../helpers/worktree-lock.js";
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
  await writeFile(join(repository, ".gitignore"), "ignored/\ncheckout/\n");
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
  };
}

it("keeps a checkout holding another registered checkout, and removes it once that one is gone", async () => {
  const h = await fixture();
  await h.nest();
  await writeFile(join(h.nested, "draft.txt"), "unsaved\n");
  const refused = await h.remove();
  expect(refused).toMatchObject({ kind: "refused", check: { reason: "nested-checkout", paths: [expect.stringMatching(/ignored.agent$/u)] } });
  expect(await readFile(join(h.nested, "draft.txt"), "utf8")).toBe("unsaved\n");
  expect(await h.refusal()).toMatch(/holds another checkout: .*save any work there, run git worktree remove .*, then retry/u);

  await rm(join(h.nested, "draft.txt"));
  await h.exec("git", ["worktree", "remove", h.nested]);
  expect(await h.remove()).toEqual({ kind: "removed" });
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

  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "unobservable" } });
  expect(existsSync(h.path)).toBe(true);
  expect(existsSync(draft)).toBe(present);
  expect(await h.refusal()).toMatch(/ignored.ag\uFFFD, a name that isn't valid UTF-8.*git worktree remove, or run git worktree prune if its folder is gone/u);
  if (present) { await rm(draft); await worktree("remove"); }
  else await h.exec("git", ["worktree", "prune"]);
  expect(await h.remove()).toEqual({ kind: "removed" });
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
  for (const mark of hidden) {
    expect(text).toContain(`git -C ${quoteShellArgument(h.path)} update-index --no-${mark} -- ${quoteShellArgument("settings.txt")}`);
    await h.git("git", ["update-index", `--no-${mark}`, "--", "settings.txt"]);
  }
  expect((await h.git("git", ["status", "--porcelain"])).stdout).toContain("settings.txt");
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
  expect(text).toContain(`the name of caf\uFFFD in ${h.path} isn't valid UTF-8, and the file is marked ${mark}`);
  if (exit === "leaving the sparse checkout") {
    expect(text).toContain("git sparse-checkout disable");
    await h.git("git", ["sparse-checkout", "disable"]);
  } else {
    expect(text).toContain(`git update-index --no-${mark}`);
    await setMark(`--no-${mark}`);
    expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty" } });
    expect(await readFile(file, "utf8")).toBe("mine\n");
    await h.git("git", ["restore", "."]);
  }
  expect(await h.remove()).toEqual({ kind: "removed" });
});

it("names changes Git reports beside the ones a mark hides", async () => {
  const h = await fixture();
  await h.git("git", ["update-index", "--skip-worktree", "settings.txt"]);
  await writeFile(join(h.path, "settings.txt"), "mine\n");
  await writeFile(join(h.path, "draft.txt"), "unsaved\n");
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["draft.txt", "settings.txt"] } });
});

it.each(["a plain checkout", "an unedited skip-worktree file", "an unedited assume-unchanged file",
  "a marked file whose line endings Git converts", "a sparse checkout", "a nested registration whose folder is gone"])("removes %s", async (state) => {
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
