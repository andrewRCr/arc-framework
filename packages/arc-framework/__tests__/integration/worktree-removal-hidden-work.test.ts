/** removing a checkout keeps work that a plain git status does not show, and still removes one that holds none */
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { afterEach, expect, it } from "vitest";
import { cleanupTempDir, createTempRepo, makeGitExec } from "../helpers/integration.js";
import { readWorktreeLock } from "../helpers/worktree-lock.js";
import { removeDeliveryGateCheckout } from "../../src/lib/delivery/residue-reaping.js";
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

/** what no text about checkouts inside another gives, since each could delete work there */
const COMMAND_FOR_NESTED = /git worktree|git -C|update-index/u;

/** the command a refusal gives for seeing a file's edit */
const showCommand = (h: Awaited<ReturnType<typeof fixture>>, file: string) =>
  `git -C ${quoteShellArgument(h.path)} diff ${quoteShellArgument(`:0:${file}`)} -- ${quoteShellArgument(`./${file}`)}`;

/** run the command a refusal gives for seeing an edit, which shows it and changes nothing, then follow its other steps */
async function showThenDrop(h: Awaited<ReturnType<typeof fixture>>, marks: readonly string[], file = "settings.txt") {
  const readIndex = async () => readFile((await h.git("git", ["rev-parse", "--git-path", "index"])).stdout.trim());
  const text = await h.refusal(), command = showCommand(h, file);
  const edit = await readFile(join(h.path, file), "utf8"), index = await readIndex();
  for (const mark of marks) {
    expect(text).toContain(`git status leaves out ${file}, marked ${mark}; save each edit you want elsewhere, delete the file and retry; to see the edit, run ${command}`);
  }
  expect((await h.exec("sh", ["-c", command])).stdout).toContain(`\n+${edit.trim()}`);
  expect(await readIndex()).toEqual(index);
  expect(await readFile(join(h.path, file), "utf8")).toBe(edit);
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: [file] } });
  await rm(join(h.path, file));
  expect(await h.remove()).toEqual({ kind: "removed" });
}

it("keeps a checkout holding another registered checkout, and removes it once that one is gone", async () => {
  const h = await fixture();
  await h.nest();
  await writeFile(join(h.nested, "draft.txt"), "unsaved\n");
  const refused = await h.remove();
  expect(refused).toMatchObject({ kind: "refused", check: { reason: "nested-checkout", paths: [expect.stringMatching(/ignored.agent$/u)] } });
  expect(await readFile(join(h.nested, "draft.txt"), "utf8")).toBe("unsaved\n");
  expect(await h.refusal()).toMatch(/holds other checkouts: .*ignored.agent; save any work in each.* and remove it, innermost first; then retry$/u);
  expect(await h.refusal()).not.toMatch(COMMAND_FOR_NESTED);

  await rm(join(h.nested, "draft.txt"));
  await h.exec("git", ["worktree", "remove", h.nested]);
  expect(await h.remove()).toEqual({ kind: "removed" });
});

it.each(["clean", "missing its .git file", "unable to read its .git file"])("gives no command for checkouts inside others when the innermost is %s", async (state) => {
  const h = await fixture(), innermost = join(h.nested, "ignored", "inner"), link = join(innermost, ".git");
  await h.nest();
  await h.exec("git", ["worktree", "add", "-b", "inner", innermost]);
  await writeFile(join(innermost, "draft.txt"), "unsaved\n");
  if (state.startsWith("missing")) await rm(link);
  // removed first, since Git hides the file on Windows, which refuses to overwrite a hidden one
  if (state.startsWith("unable")) { await rm(link); await writeFile(link, "gitdir: /missing\n"); }
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "nested-checkout",
    paths: [expect.stringMatching(/agent.ignored.inner$/u), expect.stringMatching(/ignored.agent$/u)] } });
  expect(await h.refusal()).not.toMatch(COMMAND_FOR_NESTED);
  expect(await readFile(join(innermost, "draft.txt"), "utf8")).toBe("unsaved\n");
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

it("names the innermost nested checkout first, so removing each in turn deletes no other", async () => {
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

  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "nested-checkout", paths: [expect.stringMatching(/ignored.ag\uFFFD$/u)] } });
  expect(existsSync(h.path)).toBe(true);
  expect(existsSync(draft)).toBe(present);
  expect(await h.refusal()).not.toMatch(COMMAND_FOR_NESTED);
  if (present) await rm(draft);
  await worktree("remove");
  expect(await h.remove()).toEqual({ kind: "removed" });
});

it.runIf(process.platform === "linux")("gives no command for nested checkouts whose names decode alike, or for the one that holds them", async () => {
  const h = await fixture(), named = (name: string) => `"$(printf 'ignored/ag\\${name}')"`;
  await h.nest();
  await makeGitExec(h.nested)("sh", ["-c", `git worktree add -b first ${named("351")} && git worktree add -b second ${named("357\\277\\275")} && printf unsaved > ${named("351")}/draft.txt`]);
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "nested-checkout", paths: [expect.stringMatching(/\uFFFD$/u), expect.stringMatching(/\uFFFD$/u), expect.stringMatching(/agent$/u)] } });
  expect(await h.refusal()).not.toMatch(COMMAND_FOR_NESTED);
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

  await showThenDrop(h, hidden);
});

it("names every hidden edit, and shows the first one's command for the rest to follow", async () => {
  const h = await fixture(), named = "-it's here.txt";
  await writeFile(join(h.path, named), "shared\n");
  await h.git("git", ["add", "."]);
  await h.git("git", ["commit", "-m", "an awkward name"]);
  await h.git("git", ["update-index", "--skip-worktree", "--", named, "settings.txt"]);
  for (const file of [named, "settings.txt"]) await writeFile(join(h.path, file), "mine\n");
  const command = showCommand(h, named);
  expect(await h.refusal()).toContain(`git status leaves out ${named}, settings.txt, marked skip-worktree; save each edit you want elsewhere, delete the file and retry; `
    + `to see the edit in ${named}, and each other one the same way, run ${command}`);
  expect((await h.exec("sh", ["-c", command])).stdout).toContain("\n+mine");
});

// Windows allows no colon in a name
it.skipIf(process.platform === "win32").each(["0:notes", ":notes", "0:no*es"])("shows the edit in a file named %s, not another file's", async (file) => {
  const h = await fixture();
  await writeFile(join(h.path, file), "shared\n");
  // read as a Git expression, 0:notes means the staged contents of this one, which match the edit
  await writeFile(join(h.path, "notes"), "mine\n");
  await h.git("git", ["add", "."]);
  await h.git("git", ["commit", "-m", "names Git can misread"]);
  await h.git("git", ["--literal-pathspecs", "update-index", "--skip-worktree", "--", file]);
  await writeFile(join(h.path, file), "mine\n");
  await showThenDrop(h, ["skip-worktree"], file);
});

it.each(["an unlocked", "a locked"])("keeps %s checkout that has lost its .git file, and says how to put it back", async (lock) => {
  // the repository's main checkout is around this one, so Git answers from there and reports nothing to lose
  const h = await fixture(), file = join(h.path, "settings.txt");
  if (lock === "a locked") expect(await lockSpawnedCheckout(h.exec, h.path)).toEqual({ kind: "locked" });
  await h.git("git", ["update-index", "--skip-worktree", "settings.txt"]);
  await writeFile(file, "mine\n");
  await rm(join(h.path, ".git"));
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "unobservable" } });
  expect(await h.refusal()).toContain(`${h.path} has no .git file, so Git can answer for a checkout around it and ARC can't tell what this one holds; put the file back by running git worktree repair in the primary checkout`);

  await h.exec("git", ["worktree", "repair"]);
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["settings.txt"] } });
  expect(await readFile(file, "utf8")).toBe("mine\n");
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

it.each(["skip-worktree", "assume-unchanged"])("keeps a %s file's edit that keeps its length and time, and shows it all the same", async (mark) => {
  const h = await fixture(), file = join(h.path, "settings.txt");
  // an old time, which an edit then keeps, leaves Git only the length to go by
  const old = new Date("2026-01-01T00:00:00Z");
  await h.exec("git", ["config", "core.trustctime", "false"]);
  await utimes(file, old, old);
  await h.git("git", ["update-index", "--refresh"]);
  await h.git("git", ["update-index", `--${mark}`, "settings.txt"]);
  await writeFile(file, "mine..\n");
  await utimes(file, old, old);
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["settings.txt"] } });
  await showThenDrop(h, [mark]);
});

it("sees an edit where Git's settings mark every file, and removes the checkout once the file is gone", async () => {
  const h = await fixture();
  await h.exec("git", ["config", "core.ignoreStat", "true"]);
  await h.git("git", ["update-index", "--assume-unchanged", "settings.txt"]);
  await writeFile(join(h.path, "settings.txt"), "mine\n");
  expect(await h.remove()).toMatchObject({ kind: "refused", check: { reason: "dirty", paths: ["settings.txt"] } });
  await showThenDrop(h, ["assume-unchanged"]);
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

it("refuses only once its git status has finished, which can hold the index lock until then", async () => {
  const h = await fixture();
  let finished = false;
  await rm(join(h.path, ".git"));
  const check = await checkWorktreeRemoval({ checkoutPath: h.path, disposition: "remove", exec: async (command, args, options) => {
    const result = await h.exec(command, args, options);
    if (args[0] === "status") { await setTimeout(200); finished = true; }
    return result;
  } });
  expect(check).toMatchObject({ kind: "refused", reason: "unobservable" });
  expect(finished).toBe(true);
});

it("says how to put back the .git file of a checkout with no other around it, where every Git command fails", async () => {
  const h = await fixture(), beside = `${dirname(h.path)}-beside`;
  try {
    await h.exec("git", ["worktree", "add", "-b", "beside", beside]);
    await rm(join(beside, ".git"));
    const check = await checkWorktreeRemoval({ exec: h.exec, checkoutPath: beside, disposition: "remove" });
    expect(check).toMatchObject({ kind: "refused", reason: "unobservable", detail: expect.stringContaining("put the file back by running git worktree repair in the primary checkout") });
  } finally { await cleanupTempDir(beside); }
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

it("keeps a delivery's conflict-resolution checkout whose .git file is gone when the removal starts and comes back during it", async () => {
  const h = await fixture(), link = join(h.path, ".git"), was = await readFile(link, "utf8"), expectedHead = (await h.git("git", ["rev-parse", "HEAD"])).stdout.trim();
  await h.git("git", ["switch", "--detach"]);
  await h.git("git", ["update-index", "--skip-worktree", "settings.txt"]);
  await writeFile(join(h.path, "settings.txt"), "mine\n");
  await rm(link);
  const remove = () => removeDeliveryGateCheckout({ path: h.path, expectedHead, pathExists: async (path) => existsSync(path), exec: async (command, args, options) => {
    const result = await h.exec(command, args, options);
    if (args[0] === "ls-files" && !existsSync(link)) await writeFile(link, was);
    return result;
  } });
  expect(await remove()).toEqual({ status: "refused", reason: "unavailable" });
  if (!existsSync(link)) await writeFile(link, was);
  expect(await remove()).toEqual({ status: "refused", reason: "dirty" });
  expect(await readFile(join(h.path, "settings.txt"), "utf8")).toBe("mine\n");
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
    expect(await remove(() => writeFile(join(gate, "draft.txt"), "unsaved\n"))).toEqual({ status: "refused", reason: "remove-failed",
      detail: expect.stringMatching(/nonzero-exit \(exit 128\): .*delivery-resolutions/u) });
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
