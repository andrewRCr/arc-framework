/** the change a checkout holds before it is all committed, read from real repositories */
import { appendFile, mkdir, readdir, readFile, rm, stat, symlink, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { describe, expect, it, onTestFinished } from "vitest";

import type { RawGitExec } from "../../src/lib/git/exec.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { readChangeRange } from "../../src/lib/merge-given-ahead/change-range.js";
import { readWorkingChange } from "../../src/lib/merge-given-ahead/working-change.js";
import { makeGitExec } from "../helpers/integration.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";

const binary = Uint8Array.from([0, 1, 2, 10, 0, 10]);
const numbered = (count: number, word = "line") => Array.from({ length: count }, (_, index) => `${word} ${index}\n`).join("");
const known = (lines: number, files: number) => ({ kind: "known", metrics: { lines, files } });

/** a repository whose `main` holds the files given, with the change's branch checked out and nothing changed yet */
async function repository(files: Record<string, string | Uint8Array> = { "root.txt": "root\n" }) {
  const cwd = await createTempRepoCore({ prefix: "arc-working-change-", objectFormat: "sha1" });
  onTestFinished(() => removeGitBackedDir(cwd));
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args)).stdout.trim();
  const write = async (path: string, content: string | Uint8Array) => {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), content);
  };
  const commit = async (message: string) => {
    await git("add", "-A");
    await git("commit", "-m", message);
    return git("rev-parse", "HEAD");
  };
  for (const [path, content] of Object.entries(files)) await write(path, content);
  const base = await commit("base");
  await git("switch", "-c", "change");
  const read = (baseSha = base, raw: RawGitExec = createRawGitExec(cwd)) => readWorkingChange({ exec: raw, checkoutRoot: cwd, baseSha });
  return { cwd, git, write, commit, base, read };
}

/** make a repository inside another one, with one commit */
async function repositoryInside(cwd: string, path: string) {
  await mkdir(join(cwd, path), { recursive: true });
  const exec = makeGitExec(join(cwd, path));
  const commit = async () => {
    await exec("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "inner"]);
  };
  await exec("git", ["init", "--initial-branch=main", "."]);
  await commit();
  return { commit };
}

describe("tracked changes", () => {
  it("takes in what is committed, staged and not staged alike", async () => {
    const { git, write, commit, read } = await repository({ "edited.ts": numbered(3), "removed.ts": numbered(4, "removed") });
    await write("committed.ts", numbered(5, "committed"));
    await commit("change");
    await write("staged.ts", numbered(6, "staged"));
    await git("add", "staged.ts");
    await write("edited.ts", `${numbered(3)}one more\n`);
    await git("rm", "removed.ts");
    expect(await read()).toEqual({ kind: "read", paths: ["committed.ts", "edited.ts", "removed.ts", "staged.ts"], size: known(16, 4) });
  });

  it("starts at the merge base, leaving out what the base branch changed since", async () => {
    const { git, write, commit, read } = await repository();
    await write("change.ts", numbered(3));
    await commit("change");
    await git("switch", "main");
    await write("base-only.ts", numbered(5));
    const moved = await commit("move the base");
    await git("switch", "change");
    expect(await read(moved)).toEqual({ kind: "read", paths: ["change.ts"], size: known(3, 1) });
  });

  it("counts a rename at both of its paths, and only the lines it changed", async () => {
    const { cwd, git, read } = await repository({ "old.ts": numbered(20) });
    await git("mv", "old.ts", "new.ts");
    await appendFile(join(cwd, "new.ts"), "one more\n");
    expect(await read()).toEqual({ kind: "read", paths: ["new.ts", "old.ts"], size: known(1, 1) });
  });

  it("shows a changed submodule that every setting hides", async () => {
    const { cwd, git, write, commit, read } = await repository();
    const inner = await repositoryInside(cwd, "vendor/component");
    await write(".gitmodules", '[submodule "component"]\n\tpath = vendor/component\n\turl = ./component\n\tignore = all\n');
    await git("config", "diff.ignoreSubmodules", "all");
    const base = await commit("add the submodule");
    await inner.commit();
    // without this, the case would pass on a repository that hides nothing
    expect(await git("diff", "--name-only", base)).toBe("");
    expect(await read(base)).toEqual({ kind: "read", paths: ["vendor/component"], size: known(2, 1) });
  });

  it("leaves out a file that was written again with the content it had, whatever diff.autoRefreshIndex says", async () => {
    const { cwd, git, write, read } = await repository({ "same.ts": numbered(3) });
    await git("config", "diff.autoRefreshIndex", "false");
    await write("same.ts", numbered(3));
    await utimes(join(cwd, "same.ts"), 1, 1);
    expect(await git("diff", "--name-only", "HEAD")).toBe("same.ts");
    expect(await read()).toEqual({ kind: "read", paths: [], size: known(0, 0) });
  });

  it("finds an edit that kept a file's size and was made in the same second as the index", async () => {
    const { write, commit, read } = await repository({ "file.ts": "one\n" });
    await write("file.ts", "two\n");
    const base = await commit("same second");
    await write("file.ts", "six\n");
    // the index a read works from is then written in a later second than the edit
    await delay(1_100);
    expect(await read(base)).toEqual({ kind: "read", paths: ["file.ts"], size: known(2, 1) });
  });
});

describe("untracked files", () => {
  it("counts each line as added, in any folder, and leaves out a file Git ignores", async () => {
    const { git, write, read } = await repository({ ".gitignore": "*.log\n" });
    await git("config", "status.showUntrackedFiles", "no");
    await write("new.ts", numbered(3));
    await write("deep/er/last line open.ts", "one\ntwo");
    await write("deep/er/empty.ts", "");
    await write("ignored.log", numbered(50));
    expect(await read()).toEqual({ kind: "read", paths: ["deep/er/empty.ts", "deep/er/last line open.ts", "new.ts"], size: known(5, 3) });
  });

  it("counts every line of a file that copies or moves a tracked one", async () => {
    const { cwd, write, read } = await repository({ "moved.ts": numbered(20), "kept.ts": numbered(30, "kept") });
    await rm(join(cwd, "moved.ts"));
    await write("moved-here.ts", numbered(20));
    await write("copied.ts", numbered(30, "kept"));
    expect(await read()).toEqual({ kind: "read", paths: ["copied.ts", "moved-here.ts", "moved.ts"], size: known(70, 3) });
  });

  it("counts a binary file as a path and no lines", async () => {
    const { write, read } = await repository();
    await write("image.bin", binary);
    expect(await read()).toEqual({ kind: "read", paths: ["image.bin"], size: known(0, 1) });
  });

  it("counts a symbolic link as the one line Git stores for it, and never what it leads to", async context => {
    const { cwd, write, read } = await repository({ ".gitignore": "target.ts\n" });
    await write("target.ts", numbered(90));
    try { await symlink("target.ts", join(cwd, "link.ts")); } catch { context.skip("this platform makes no symbolic link"); }
    expect(await read()).toEqual({ kind: "read", paths: ["link.ts"], size: known(1, 1) });
  });

  it("names a repository inside this one as Git would store it", async () => {
    const { cwd, read } = await repository();
    await repositoryInside(cwd, "inner");
    expect(await read()).toEqual({ kind: "read", paths: ["inner"], size: known(1, 1) });
  });
});

describe("edits an index mark hides", () => {
  it.each(["--assume-unchanged", "--skip-worktree"])("counts an edit under %s", async mark => {
    const { git, write, read } = await repository({ "marked.ts": numbered(3), "unedited.ts": numbered(4) });
    // Git then marks what it puts in an index again
    await git("config", "core.ignoreStat", "true");
    await git("update-index", mark, "marked.ts", "unedited.ts");
    await write("marked.ts", `${numbered(3)}hidden\n`);
    expect(await git("diff", "--name-only", "HEAD")).toBe("");
    expect(await read()).toEqual({ kind: "read", paths: ["marked.ts"], size: known(1, 1) });
  });

  it("counts a deletion that assume-unchanged hides, and no file a sparse checkout leaves out", async () => {
    const { cwd, git, read } = await repository({ "deleted.ts": numbered(3), "left-out.ts": numbered(4) });
    await git("update-index", "--assume-unchanged", "deleted.ts");
    await git("update-index", "--skip-worktree", "left-out.ts");
    await rm(join(cwd, "deleted.ts"));
    await rm(join(cwd, "left-out.ts"));
    expect(await read()).toEqual({ kind: "read", paths: ["deleted.ts"], size: known(3, 1) });
  });
});

describe("a text file Git gives no count for", () => {
  const uncounted = { kind: "unknown", reason: "uncounted-text" };
  const attributes = { ".gitattributes": "*.lock -diff\n*.bin -diff\n" };

  it.each(["tracked", "untracked"])("leaves the size not known where it is %s", async state => {
    const { git, write, read } = await repository(attributes);
    await write("deps.lock", numbered(3));
    if (state === "tracked") await git("add", "deps.lock");
    expect(await read()).toEqual({ kind: "read", paths: ["deps.lock"], size: uncounted });
  });

  it("still counts a file that really is binary as no lines, whether changed, removed or new", async () => {
    const { cwd, write, read } = await repository({ ...attributes, "changed.bin": binary, "removed.bin": binary });
    await write("changed.bin", Uint8Array.from([...binary, 0]));
    await rm(join(cwd, "removed.bin"));
    await write("new.bin", binary);
    await write("text.ts", numbered(2));
    expect(await read()).toEqual({ kind: "read", paths: ["changed.bin", "new.bin", "removed.bin", "text.ts"], size: known(2, 4) });
  });

  it("does not take what a symbolic link leads to for the link's own content", async context => {
    const { cwd, read } = await repository({ ...attributes, "deps.lock": numbered(3), "image.bin": binary });
    await rm(join(cwd, "deps.lock"));
    try { await symlink("image.bin", join(cwd, "deps.lock")); } catch { context.skip("this platform makes no symbolic link"); }
    expect(await read()).toEqual({ kind: "read", paths: ["deps.lock"], size: uncounted });
  });
});

describe("a history that gives no single start", () => {
  it("names two merge bases instead of choosing one", async () => {
    const { git, write, commit, read } = await repository();
    await write("change.ts", "change\n");
    const change = await commit("change");
    await git("switch", "main");
    await write("main.ts", "main\n");
    const main = await commit("main");
    await git("merge", "--no-edit", change);
    await git("switch", "change");
    await git("merge", "--no-edit", main);
    expect(await read(await git("rev-parse", "main"))).toEqual({ kind: "no-single-merge-base", reason: "ambiguous" });
  });

  it("fails on a base this clone does not hold, which is no answer about the history", async () => {
    const { read } = await repository();
    await expect(read("f".repeat(40))).rejects.toThrow("The merge base could not be established.");
  });
});

it("reads past a name that is not UTF-8 where it has no part in the change, and refuses one that has", async () => {
  const { cwd, git, write, read } = await repository();
  await write("change.ts", numbered(3));
  const named = async (mode: string) => {
    const entry = Buffer.from(`${mode} ${await git("rev-parse", "HEAD:root.txt")}\tcaf\xE9.ts\0`, "latin1");
    await createRawGitExec(cwd)(["update-index", "-z", "--index-info"], { input: entry });
  };
  // only the index holds the file, since a file system may not take its name, so the checkout has no such change
  await named("100644");
  expect(await read()).toEqual({ kind: "read", paths: ["change.ts"], size: known(3, 1) });
  await git("config", "core.ignoreStat", "true");
  await named("100755");
  await expect(read()).rejects.toMatchObject({ code: "ERR_ENCODING_INVALID_ENCODED_DATA" });
});

it("counts a tracked change as the merge counts it once it is committed", async () => {
  const { cwd, git, write, commit, base, read } = await repository({ "old.ts": numbered(20), "source.ts": numbered(30, "source"), "edited.ts": numbered(9) });
  await git("mv", "old.ts", "new.ts");
  await write("copied.ts", `${numbered(30, "source")}one more\n`);
  await write("edited.ts", numbered(4));
  await git("add", "-A");
  const before = await read();
  const headSha = await commit("change");
  expect(before).toEqual({ kind: "read", paths: ["copied.ts", "edited.ts", "new.ts", "old.ts"], size: known(6, 3) });
  expect(await readChangeRange({ exec: createRawGitExec(cwd), checkoutRoot: cwd, baseSha: base, headSha })).toEqual(before);
});

it("writes nothing in the repository, where an index is split into shared files too", async () => {
  const { cwd, git, write, read } = await repository({ "marked.ts": numbered(3), "touched.ts": numbered(4) });
  await git("config", "core.splitIndex", "true");
  await git("config", "splitIndex.maxPercentChange", "0");
  await git("update-index", "--split-index", "--assume-unchanged", "marked.ts");
  await write("marked.ts", numbered(5));
  await write("touched.ts", numbered(4));
  await utimes(join(cwd, "touched.ts"), 1, 1);
  await write("new.ts", numbered(2));
  const state = async () => {
    const files = await readdir(join(cwd, ".git"), { recursive: true, withFileTypes: true });
    return { index: await readFile(join(cwd, ".git", "index")), written: (await stat(join(cwd, ".git", "index"))).mtimeMs,
      files: files.filter(file => file.isFile()).map(file => join(file.parentPath, file.name)).sort() };
  };
  const before = await state();
  expect(await read()).toEqual({ kind: "read", paths: ["marked.ts", "new.ts"], size: known(4, 2) });
  expect(await state()).toEqual(before);
});

it("starts as many Git processes for many changed files as for a few", async () => {
  const processes = async (count: number) => {
    const repo = await repository(Object.fromEntries(Array.from({ length: count }, (_, index) => [
      [`marked-${index}.ts`, numbered(2)], [`edited-${index}.bin`, binary]]).flat()) as Record<string, string | Uint8Array>);
    for (let index = 0; index < count; index++) {
      await repo.git("update-index", "--skip-worktree", `marked-${index}.ts`);
      await repo.write(`marked-${index}.ts`, numbered(3));
      await repo.write(`edited-${index}.bin`, Uint8Array.from([...binary, 0]));
      await repo.write(`new-${index}.ts`, numbered(1));
    }
    const raw = createRawGitExec(repo.cwd);
    let started = 0;
    const result = await repo.read(repo.base, (args, options) => { started++; return raw(args, options); });
    expect(result).toMatchObject({ kind: "read", size: known(count * 2, count * 3) });
    return started;
  };
  // the merge base, the index, the marks, the untracked names, two index writes, three diffs and three reads of old content
  expect([await processes(1), await processes(30)]).toEqual([12, 12]);
});
