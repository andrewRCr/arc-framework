/** the paths and the size a merge given ahead is judged by, read from real repositories */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import type { RawGitExec } from "../../src/lib/git/exec.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { readChangeRange } from "../../src/lib/merge-given-ahead/change-range.js";
import { makeGitExec } from "../helpers/integration.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";

const binary = Uint8Array.from([0, 1, 2, 10, 0, 10]);
const numbered = (count: number) => Array.from({ length: count }, (_, index) => `line ${index}\n`).join("");

/** a repository whose `main` holds one commit, with the change's branch checked out and nothing on it yet */
async function repository(files: Record<string, string> = { "root.txt": "root\n" }) {
  const cwd = await createTempRepoCore({ prefix: "arc-change-range-", objectFormat: "sha1" });
  onTestFinished(() => removeGitBackedDir(cwd));
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args)).stdout.trim();
  const write = async (path: string, content: string | Uint8Array) => {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), content);
    await git("add", "--", path);
  };
  const commit = async (message: string) => {
    await git("commit", "-m", message);
    return git("rev-parse", "HEAD");
  };
  for (const [path, content] of Object.entries(files)) await write(path, content);
  const base = await commit("base");
  await git("switch", "-c", "change");
  const read = (headSha: string, baseSha = base) =>
    readChangeRange({ exec: createRawGitExec(cwd), checkoutRoot: cwd, baseSha, headSha });
  return { cwd, git, write, commit, base, read };
}

const known = (lines: number, files: number) => ({ kind: "known", metrics: { lines, files } });

it("lists a rename at both ends and a copy without its unchanged source", async () => {
  const { git, write, commit, read } = await repository({ "old.ts": numbered(20), "source.ts": numbered(30) });
  await git("mv", "old.ts", "new.ts");
  await write("copied.ts", `${numbered(30)}one more\n`);
  expect(await read(await commit("rename and copy")))
    .toEqual({ kind: "read", paths: ["copied.ts", "new.ts", "old.ts"], size: known(1, 2) });
});

it("reads from the merge base, leaving out what the base branch changed since", async () => {
  const { git, write, commit, read } = await repository();
  await write("change.ts", numbered(3));
  const head = await commit("change");
  await git("switch", "main");
  await write("base-only.ts", numbered(5));
  expect(await read(head, await commit("move the base"))).toEqual({ kind: "read", paths: ["change.ts"], size: known(3, 1) });
});

it("names a history with two merge bases instead of choosing one", async () => {
  const { git, write, commit, read } = await repository();
  await write("change.ts", "change\n");
  const change = await commit("change");
  await git("switch", "main");
  await write("main.ts", "main\n");
  const main = await commit("main");
  await git("merge", "--no-edit", change);
  await git("switch", "change");
  await git("merge", "--no-edit", main);
  expect(await read(await git("rev-parse", "change"), await git("rev-parse", "main")))
    .toEqual({ kind: "no-single-merge-base", reason: "ambiguous" });
});

it("names a history that shares no commit with the base", async () => {
  const { git, write, commit, read } = await repository();
  await git("switch", "--orphan", "unrelated");
  await write("change.ts", "change\n");
  expect(await read(await commit("unrelated"))).toEqual({ kind: "no-single-merge-base", reason: "unrelated" });
});

it("reads the whole checkout from a folder inside it, past a person's diff.relative", async () => {
  const { cwd, git, write, commit, base } = await repository();
  await write("outside.ts", numbered(4));
  await write("nested/inside.ts", numbered(2));
  const headSha = await commit("change");
  await git("config", "diff.relative", "true");
  const exec = createRawGitExec(join(cwd, "nested"));
  expect(await readChangeRange({ exec, checkoutRoot: cwd, baseSha: base, headSha }))
    .toEqual({ kind: "read", paths: ["nested/inside.ts", "outside.ts"], size: known(6, 2) });
});

it("sees a changed submodule under diff.ignoreSubmodules=all, in the paths and in the count", async () => {
  const { git, commit, read } = await repository();
  const pin = (character: string) =>
    git("update-index", "--add", "--cacheinfo", `160000,${character.repeat(40)},vendor/component`);
  await pin("1");
  const base = await commit("pin the submodule");
  await pin("2");
  const head = await commit("move the submodule");
  await git("config", "diff.ignoreSubmodules", "all");
  // without this, the case would pass on a repository that hides nothing
  expect(await git("diff", "--name-only", base, head)).toBe("");
  expect(await read(head, base)).toEqual({ kind: "read", paths: ["vendor/component"], size: known(2, 1) });
});

it("lists a deleted file, and counts the lines it held", async () => {
  const { git, commit, read } = await repository({ "named/removed.ts": numbered(7), "kept.ts": "kept\n" });
  await git("rm", "named/removed.ts");
  expect(await read(await commit("delete"))).toEqual({ kind: "read", paths: ["named/removed.ts"], size: known(7, 1) });
});

// each is the whole of Git's output, so a trim at either end of it would show. a file system may not take them, and Git
// on Windows keeps such a name out of the index too unless told to, though a fetched commit can hold one.
it.each([" leading.ts", "trailing.ts ", "\uFEFFmarked.ts"])("reads the path %j as it is", async path => {
  const { git, commit, read } = await repository();
  await git("-c", "core.protectNTFS=false", "update-index", "--add", "--cacheinfo", `100644,${await git("rev-parse", "HEAD:root.txt")},${path}`);
  expect(await read(await commit("add"))).toMatchObject({ kind: "read", paths: [path] });
});

it("refuses a path that is not UTF-8 instead of giving another name for it", async () => {
  const { cwd, git, commit, read } = await repository();
  const entry = Buffer.from(`100644 ${await git("rev-parse", "HEAD:root.txt")}\tcaf\xE9.ts\0`, "latin1");
  await createRawGitExec(cwd)(["update-index", "-z", "--index-info"], { input: entry });
  await expect(read(await commit("add"))).rejects.toMatchObject({ code: "ERR_ENCODING_INVALID_ENCODED_DATA" });
});

it("counts a binary file as a path and as no lines", async () => {
  const { write, commit, read } = await repository();
  await write("image.bin", binary);
  await write("text.ts", numbered(2));
  expect(await read(await commit("add"))).toEqual({ kind: "read", paths: ["image.bin", "text.ts"], size: known(2, 2) });
});

it("says the count is not known where Git cannot read a file's lines, and still lists its path", async () => {
  const { cwd, git, write, commit, read } = await repository();
  await write("change.ts", numbered(3));
  const head = await commit("change");
  const blob = await git("rev-parse", `${head}:change.ts`);
  await rm(join(cwd, ".git", "objects", blob.slice(0, 2), blob.slice(2)), { force: true });
  expect(await read(head))
    .toEqual({ kind: "read", paths: ["change.ts"], size: { kind: "unknown", reason: "git-failure" } });
});

it("fails on a base this clone does not hold, which is no answer about the history", async () => {
  const { base, read } = await repository();
  await expect(read(base, "f".repeat(40))).rejects.toThrow("The merge base could not be established.");
});

const uncountedText = { kind: "unknown", reason: "uncounted-text" };

type Repository = Awaited<ReturnType<typeof repository>>;

const infoAttributes = ({ cwd }: Repository, text: string) => writeFile(join(cwd, ".git", "info", "attributes"), text);

/** a person's own settings that have Git read a text file as binary, each of which alone leaves it out of the count */
const HIDING: ReadonlyArray<readonly [string, (repo: Repository) => Promise<unknown>]> = [
  ["core.attributesFile", async ({ cwd, git }) => {
    const file = join(cwd, ".git", "person-attributes");
    await writeFile(file, "* -diff\n");
    await git("config", "core.attributesFile", file);
  }],
  [".git/info/attributes", repo => infoAttributes(repo, "* -diff\n")],
  ["a diff driver's binary setting", async repo => {
    await infoAttributes(repo, "* diff=code\n");
    await repo.git("config", "diff.code.binary", "true");
  }],
  ["core.bigFileThreshold", ({ git }) => git("config", "core.bigFileThreshold", "1")],
];

describe.each(HIDING)("under %s", (_setting, hide) => {
  it("does not know the size of a text file Git leaves uncounted", async () => {
    const repo = await repository();
    await repo.write("change.ts", numbered(3));
    const head = await repo.commit("change");
    expect(await repo.read(head)).toEqual({ kind: "read", paths: ["change.ts"], size: known(3, 1) });
    await hide(repo);
    expect(await repo.read(head)).toEqual({ kind: "read", paths: ["change.ts"], size: uncountedText });
  });

  it("still counts a file that really is binary as no lines", async () => {
    const repo = await repository();
    await repo.write("image.bin", binary);
    const head = await repo.commit("add");
    await hide(repo);
    expect(await repo.read(head)).toEqual({ kind: "read", paths: ["image.bin"], size: known(0, 1) });
  });
});

it("does not know the size of a text file the repository's own attributes mark", async () => {
  const { write, commit, read } = await repository({ ".gitattributes": "*.lock -diff\n" });
  await write("deps.lock", numbered(3));
  expect(await read(await commit("change"))).toEqual({ kind: "read", paths: ["deps.lock"], size: uncountedText });
});

it("takes a file for text where its first NUL comes after the 8000 bytes Git looks at", async () => {
  const repo = await repository();
  await repo.write("long.ts", `${"x".repeat(7_999)}\n\0\n`);
  const head = await repo.commit("add");
  expect(await repo.read(head)).toMatchObject({ size: known(2, 1) });
  await infoAttributes(repo, "* -diff\n");
  expect(await repo.read(head)).toMatchObject({ size: uncountedText });
});

it("does not know the size of a copy whose source alone is marked", async () => {
  const { write, commit, read } = await repository({ ".gitattributes": "vendor/** -diff\n", "vendor/a.ts": numbered(30) });
  await write("src/a.ts", `${numbered(30)}one more\n`);
  expect(await read(await commit("copy"))).toEqual({ kind: "read", paths: ["src/a.ts"], size: uncountedText });
});

it.each([["text to binary", numbered(3), binary], ["binary to text", binary, numbered(3)]])(
  "counts a file that changes from %s as no lines", async (_change, before, after) => {
    const { write, commit, read } = await repository();
    await write("file", before);
    const base = await commit("before");
    await write("file", after);
    expect(await read(await commit("after"), base)).toEqual({ kind: "read", paths: ["file"], size: known(0, 1) });
  });

it("does not know the size where an uncounted file's content cannot be read", async () => {
  const { cwd, write, commit, base } = await repository();
  await write("image.bin", binary);
  const headSha = await commit("add");
  const git = createRawGitExec(cwd);
  const exec: RawGitExec = async (args, options) => {
    if (args[0] === "cat-file") throw new Error("content is out of reach");
    return git(args, options);
  };
  expect(await readChangeRange({ exec, checkoutRoot: cwd, baseSha: base, headSha }))
    .toEqual({ kind: "read", paths: ["image.bin"], size: { kind: "unknown", reason: "git-failure" } });
});
