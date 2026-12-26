/** The projection's ignore guard over real repositories. */
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { execa } from "execa";
import { createTempRepoCore, removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { makeGitProcessError, type GitFailureEvidence } from "../../../helpers/git-exec-fake.js";
import { createExecaGitExec, createExecaGitExecInput } from "../../../../src/lib/git/process-executor.js";
import type { GitExecInput } from "../../../../src/lib/git/exec.js";
import type { GitDirectoryFileAccess } from "../../../../src/lib/git/directories.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { guardProjectionIgnores } from "../../../../src/lib/store/projection/ignore-guard.js";

const git = createExecaGitExec();
const execInput = createExecaGitExecInput();
const fs: GitDirectoryFileAccess = { lstat, readFile: (path) => readFile(path, "utf8"), realpath };
const identity = SlugSchema.parse("andrew");
const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

const EXCLUDE_LINES = [".arc/active/", ".arc/backlog/", ".arc/completed/", ".arc/system/.local/"];

async function repository(options: { exclude?: readonly string[]; gitignore?: readonly string[] } = {}): Promise<string> {
  const cwd = await createTempRepoCore({ prefix: "arc-projection-guard-" });
  directories.push(cwd);
  await writeLines(cwd, ".git/info/exclude", options.exclude ?? EXCLUDE_LINES);
  await writeLines(cwd, ".gitignore", options.gitignore ?? [".arc/user/*/"]);
  await writeLines(cwd, ".arc/user/.npmignore", ["*"]);
  return cwd;
}

async function writeLines(cwd: string, path: string, lines: readonly string[]): Promise<void> {
  await mkdir(dirname(join(cwd, path)), { recursive: true });
  await writeFile(join(cwd, path), lines.map((line) => `${line}\n`).join(""));
}

/** An excludes file outside the repository, set as `core.excludesFile`. */
async function excludesFile(cwd: string, directory: string, name: string, lines: readonly string[]): Promise<string> {
  const parent = await mkdtemp(join(tmpdir(), "arc-projection-excludes-file-"));
  directories.push(parent);
  const path = join(parent, directory, name);
  await writeLines(parent, join(directory, name), lines);
  await git("git", ["config", "core.excludesFile", path], { cwd });
  return path;
}

function counted(): { exec: GitExecInput; calls: () => number } {
  let calls = 0;
  return { exec: async (args, input, options) => { calls += 1; return execInput(args, input, options); }, calls: () => calls };
}

it("passes in two queries with every root ignored and the personal root ignored by .gitignore", async () => {
  const cwd = await repository();
  const io = counted();
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: io.exec, fs })).toMatchObject({ kind: "passed" });
  expect(io.calls()).toBe(2);
});

it("returns info/exclude and each .gitignore on the path to every root and the aside folder, absent ones included", async () => {
  const cwd = await repository();
  const verdict = await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs });
  expect(verdict.kind === "passed" ? [...verdict.ignoreFiles].sort() : verdict).toEqual([
    ".git/info/exclude", ".arc/user/.npmignore", ".gitignore", ".arc/.gitignore", ".arc/user/.gitignore", ".arc/system/.gitignore",
    ".arc/system/.local/.gitignore",
  ].map((path) => join(cwd, path)).sort());
});

it("passes a root holding a tracked file where its rule exists", async () => {
  const cwd = await repository();
  await writeLines(cwd, ".arc/active/meta-a.md", ["# A"]);
  await git("git", ["add", "-f", ".arc/active/meta-a.md"], { cwd });
  await git("git", ["commit", "-m", "tracked"], { cwd });
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({ kind: "passed" });
});

it("passes a root ignored only through core.excludesFile and returns that file", async () => {
  const cwd = await repository({ exclude: EXCLUDE_LINES.filter((line) => line !== ".arc/completed/") });
  const path = await excludesFile(cwd, "excludes", "ignore", [".arc/completed/"]);
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs }))
    .toMatchObject({ kind: "passed", ignoreFiles: expect.arrayContaining([path]) });
});

it("parses a core.excludesFile source whose path holds a colon intact", async () => {
  const cwd = await repository({ exclude: EXCLUDE_LINES.filter((line) => line !== ".arc/completed/") });
  // A Windows path already holds the drive's colon; a colon is not a legal file-name character there.
  const path = await excludesFile(cwd, process.platform === "win32" ? "excludes" : "ex:cludes", "ignore", [".arc/completed/"]);
  expect(path).toContain(":");
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs }))
    .toMatchObject({ kind: "passed", ignoreFiles: expect.arrayContaining([path]) });
});

it("refuses a root no rule ignores, naming its missing line, and passes once the line is added", async () => {
  const cwd = await repository({ exclude: EXCLUDE_LINES.filter((line) => line !== ".arc/backlog/") });
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toEqual({
    kind: "refused", reason: "not-ignored",
    roots: [{ path: ".arc/backlog/", line: ".arc/backlog/", file: "info/exclude" }],
    remedy: expect.stringContaining("`.arc/backlog/`"),
  });
  await writeLines(cwd, ".git/info/exclude", EXCLUDE_LINES);
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({ kind: "passed" });
});

it("reads Git's exit status 1, with no root ignored, as a refusal naming every path", async () => {
  const cwd = await repository({ exclude: [], gitignore: [] });
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({
    kind: "refused", reason: "not-ignored",
    roots: [
      { path: ".arc/active/", line: ".arc/active/", file: "info/exclude" },
      { path: ".arc/backlog/", line: ".arc/backlog/", file: "info/exclude" },
      { path: ".arc/completed/", line: ".arc/completed/", file: "info/exclude" },
      { path: ".arc/user/andrew/", line: ".arc/user/*/", file: ".gitignore" },
      { path: ".arc/system/.local/projection/", line: ".arc/system/.local/", file: "info/exclude" },
    ],
  });
});

it.each<[string, GitFailureEvidence]>([
  ["another exit status", { exitCode: 128, stderr: "fatal: bad config" }],
  ["a timeout", { timedOut: true }],
  ["a cancellation", { isCanceled: true }],
  ["a signal", { signal: "SIGKILL" }],
])("refuses every root on %s, naming the failure, and the next guard passes", async (_label, evidence) => {
  const cwd = await repository();
  const failure = makeGitProcessError({ command: "git", args: ["check-ignore"], ...evidence });
  let failed = false;
  const exec: GitExecInput = async (args, input, options) => {
    if (failed) return execInput(args, input, options);
    failed = true;
    throw failure;
  };
  expect(await guardProjectionIgnores({ root: cwd, identity, exec, fs })).toEqual({
    kind: "refused", reason: "guard-failed",
    paths: [".arc/active/", ".arc/backlog/", ".arc/completed/", ".arc/user/andrew/", ".arc/system/.local/projection/"],
    failure: failure.message, remedy: expect.stringContaining("again"),
  });
  expect(await guardProjectionIgnores({ root: cwd, identity, exec, fs })).toMatchObject({ kind: "passed" });
});

it("refuses a root a ! pattern re-includes as not ignored", async () => {
  const cwd = await repository({ gitignore: [".arc/user/*/", "!.arc/active/"] });
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({
    kind: "refused", reason: "not-ignored", roots: [{ path: ".arc/active/", line: ".arc/active/", file: "info/exclude" }],
  });
});

it("refuses the personal root ignored only from info/exclude, naming .gitignore, and passes once the line moves", async () => {
  const cwd = await repository({ exclude: [...EXCLUDE_LINES, ".arc/user/*/"], gitignore: [] });
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({
    kind: "refused", reason: "not-ignored", roots: [{ path: ".arc/user/andrew/", line: ".arc/user/*/", file: ".gitignore" }],
    remedy: expect.stringContaining("`.arc/user/*/` to .gitignore"),
  });
  await writeLines(cwd, ".git/info/exclude", EXCLUDE_LINES);
  await writeLines(cwd, ".gitignore", [".arc/user/*/"]);
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({ kind: "passed" });
});

it.each([[".arc/.gitignore", "user/*/"], [".arc/user/.gitignore", "*/"]])(
  "passes the personal root ignored from %s on its path",
  async (path, line) => {
    const cwd = await repository({ gitignore: [] });
    await writeLines(cwd, path, [line]);
    expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs }))
      .toMatchObject({ kind: "passed", ignoreFiles: expect.arrayContaining([join(cwd, path)]) });
  },
);

it("refuses the personal root ignored only through a core.excludesFile named .gitignore outside the repository", async () => {
  const cwd = await repository({ gitignore: [] });
  await excludesFile(cwd, "home", ".gitignore", [".arc/user/*/"]);
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({
    kind: "refused", reason: "not-ignored", roots: [{ path: ".arc/user/andrew/", line: ".arc/user/*/", file: ".gitignore" }],
  });
});


it("refuses a global-only pattern in a regular nested .gitignore and permits its worktree-relative repair", async () => {
  const cwd = await repository({ gitignore: [] });
  const personal = ".arc/user/andrew/sentinel.txt";
  await writeLines(cwd, personal, ["personal sentinel"]);
  await writeLines(cwd, ".arc/user/.gitignore", [".arc/user/*/"]);
  await git("git", ["config", "core.excludesFile", ".arc/user/.gitignore"], { cwd });
  await writeFile(join(cwd, "package.json"), JSON.stringify({ name: "ignore-proof-fixture", version: "1.0.0" }));
  const packed = async () => {
    const { stdout } = await execa("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
      cwd, env: { npm_config_cache: join(cwd, "npm-cache") },
    });
    const packs = JSON.parse(stdout) as Array<{ files: Array<{ path: string }> }>;
    return packs.flatMap((pack) => pack.files.map((file) => file.path));
  };
  expect(await packed()).not.toContain(personal);
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({
    kind: "refused", reason: "not-ignored", roots: [{ path: ".arc/user/andrew/", file: ".gitignore" }],
  });
  await writeLines(cwd, ".arc/user/.gitignore", ["*/"]);
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({ kind: "passed" });
  expect(await packed()).not.toContain(personal);
}, 30_000);


it.each([".arc/user/andrew", ".arc/user", ".arc/active"])("names the symbolic link at %s that no retry gets past, and passes once it is replaced", async (link) => {
  const cwd = await repository(), target = await mkdtemp(join(tmpdir(), "arc-projection-link-target-"));
  directories.push(target);
  await rm(join(cwd, link), { recursive: true, force: true });
  await symlink(target, join(cwd, link), "dir");
  const refused = await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs });
  expect(refused).toMatchObject({ kind: "refused", reason: "guard-failed", remedy: expect.stringContaining(`Replace the symbolic link ${link} with`) });
  expect(refused).toMatchObject({ remedy: expect.stringContaining("writes into no root") });
  expect(refused).not.toMatchObject({ remedy: expect.stringContaining("run the command again") });
  await rm(join(cwd, link));
  await writeLines(cwd, ".arc/user/.npmignore", ["*"]);
  expect(await guardProjectionIgnores({ root: cwd, identity, exec: execInput, fs })).toMatchObject({ kind: "passed" });
});

it("keeps the guard's own failure when the search for a link fails too", async () => {
  const cwd = await repository(), failure = makeGitProcessError({ command: "git", args: ["check-ignore"], timedOut: true });
  // a name too long for the file system makes every look for a link throw
  const root = join(cwd, "x".repeat(5000));
  expect(await guardProjectionIgnores({ root, identity, exec: async () => { throw failure; }, fs })).toMatchObject({
    kind: "refused", reason: "guard-failed", failure: failure.message, remedy: expect.stringContaining("run the command again"),
  });
});

it("fails closed when the worktree-context query fails and permits retry", async () => {
  const cwd = await repository();
  let calls = 0;
  const exec: GitExecInput = async (args, input, options) => {
    calls++;
    if (calls === 2) throw makeGitProcessError({ command: "git", args: [...args], exitCode: 128, stderr: "query failed" });
    return execInput(args, input, options);
  };
  expect(await guardProjectionIgnores({ root: cwd, identity, exec, fs })).toMatchObject({
    kind: "refused", reason: "guard-failed", paths: expect.arrayContaining([".arc/active/", ".arc/user/andrew/"]),
  });
  expect(await guardProjectionIgnores({ root: cwd, identity, exec, fs })).toMatchObject({ kind: "passed" });
});
