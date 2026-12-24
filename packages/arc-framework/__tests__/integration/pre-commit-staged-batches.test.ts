/** The pre-commit hook reads staged files together: many files cost no more programs, and no finding is lost. */

import { chmod, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import { execa } from "execa";
import { afterEach, describe, expect, it } from "vitest";

import { cleanupTempDir, createTempRepo } from "../helpers/integration.js";
import { restrictedGitPath } from "../helpers/restricted-git-path.js";

const hook = resolve(import.meta.dirname, "../../arc/system/.internal/githooks/pre-commit");
const linkCheck = resolve(import.meta.dirname, "../../arc/system/.internal/scripts/validate-links.sh");
// joined here so this file holds no planning reference itself
const planned = ["Task", "1.2"].join(" ");
const roots: string[] = [];

afterEach(async () => { await Promise.all(roots.splice(0).map(cleanupTempDir)); });

async function stage(root: string, files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  await execa("git", ["add", "-A"], { cwd: root });
}

async function repository(): Promise<{ root: string; path: string }> {
  const root = await createTempRepo("arc-staged-batches-");
  roots.push(root);
  await stage(root, { ".arc/system/arc-config.yml": "hooks.pre_commit: enabled\nbranch.protection: partial\n", "README.md": "# Fixture\n" });
  await execa("git", ["commit", "-m", "initial"], { cwd: root });
  return { root, path: await restrictedGitPath(root) };
}

async function runHook(root: string, path: string, env: Record<string, string> = {}) {
  return execa("bash", [hook], { cwd: root, env: { PATH: path, NO_COLOR: "1", FORCE_COLOR: undefined, ...env }, reject: false });
}

/** stage text as a symlink, which is how Git keeps one it checked out as an ordinary file */
async function stageSymlink(root: string, path: string, text: string): Promise<void> {
  const { stdout } = await execa("git", ["hash-object", "-w", "--stdin"], { cwd: root, input: text });
  await execa("git", ["update-index", "--add", "--cacheinfo", `120000,${stdout},${path}`], { cwd: root });
}

/** put a recording wrapper in front of each program the hook can start */
async function countingPath(root: string, path: string): Promise<{ path: string; started: () => Promise<number> }> {
  const bin = join(root, ".git/counted");
  const log = join(root, ".git/started.log");
  await mkdir(bin);
  for (const name of await readdir(path)) {
    await writeFile(join(bin, name), `#!${join(path, "sh")}\necho ${name} >> '${log}'\nexec '${join(path, name)}' "$@"\n`);
    await chmod(join(bin, name), 0o755);
  }
  return { path: bin, started: async () => {
    const lines = (await readFile(log, "utf8")).trim().split("\n");
    await rm(log);
    return lines.length;
  } };
}

/** source and linked Markdown files, so every content check has work for each */
function sourceFiles(count: number): Record<string, string> {
  return Object.fromEntries(Array.from({ length: count }, (_, index) => [
    [`src/module-${index}.ts`, `export const value = ${index};\n`],
    [`guide/page-${index}.md`, `[home](../README.md), [settings](/.arc/system/arc-config.yml) and [again][home]\n\n[home]: ../README.md\n`],
  ]).flat());
}

describe("pre-commit over many staged files", () => {
  // a wrapper script cannot stand in for a Windows executable
  it.skipIf(process.platform === "win32")("reads the staged change once, and starts no more programs for forty files than for four", async () => {
    const { root, path } = await repository();
    const counted = await countingPath(root, path);
    await stage(root, sourceFiles(2));
    const trace = join(root, ".git/trace.log");
    const traced = await runHook(root, counted.path, { GIT_TRACE: trace });
    expect(traced.exitCode, traced.stdout).toBe(0);
    expect((await readFile(trace, "utf8")).match(/built-in: git diff --cached -U0/g)).toHaveLength(1);
    const few = await counted.started();
    await stage(root, sourceFiles(20));
    expect(await runHook(root, counted.path)).toMatchObject({ exitCode: 0 });
    expect(await counted.started()).toBe(few);
  });

  it.skipIf(process.platform === "win32")("starts no more programs to check the links of forty working files than of four", async () => {
    const { root, path } = await repository();
    const counted = await countingPath(root, path);
    await stage(root, { ...sourceFiles(40), "guide/a=b.md": "[gone](missing.md)\n", "guide/empty.md": "" });
    const check = (count: number) => execa("bash", [linkCheck, "guide/empty.md",
      ...Array.from({ length: count }, (_, index) => `guide/page-${index}.md`), "guide/a=b.md"],
    { cwd: root, env: { PATH: counted.path }, reject: false });
    expect(await check(4)).toMatchObject({ exitCode: 1, stderr: "guide/a=b.md: broken link -> missing.md" });
    const few = await counted.started();
    expect(await check(40)).toMatchObject({ exitCode: 1, stderr: "guide/a=b.md: broken link -> missing.md" });
    expect(await counted.started()).toBe(few);
  });

  it("names each offending file among the others", async () => {
    const { root, path } = await repository();
    await stage(root, {
      ...Object.fromEntries(Array.from({ length: 6 }, (_, index) => [`src/filler-${index}.ts`, "export {};\n"])),
      "assets/large file.txt": "x".repeat(1_100_000),
      "missing": "x".repeat(1_100_000),
      "zz/conflict.txt": "<<<<<<< ours\n",
      "zz/debug.ts": "console.log(1);\n",
      "zz/planned.ts": `export {};\n// ${planned}\n`,
      "zz/résumé.ts": `// ${planned} again\n`,
      "zz/broken.md": "[gone](missing.md)\n",
    });
    const result = await runHook(root, path);
    expect(result.exitCode, result.stdout).toBe(1);
    for (const finding of ["assets/large file.txt (", "   missing (", "   zz/conflict.txt", "zz/debug.ts: console.log", `zz/planned.ts:\n     3:+// ${planned}`,
      `zz/résumé.ts:\n     2:+// ${planned} again`, "zz/broken.md: broken link -> missing.md"]) {
      expect(result.stdout).toContain(finding);
    }
    expect(result.stdout).not.toContain("filler");
    expect(result.stdout).toContain("FAILED with 3 error(s)");
  });

  it("keeps a finding with its file when added and removed lines look like diff headers", async () => {
    const { root, path } = await repository();
    await stage(root, { "src/a.ts": "-- a/src/b.ts\n-- a/src/c.ts\nkeep\n", "src/b.test.ts": "export {};\n" });
    await execa("git", ["commit", "-m", "header lookalikes"], { cwd: root });
    await stage(root, { "src/a.ts": `++ b/src/b.test.ts\n@@ -1 +1 @@\n// ${planned}\nkeep\n`, "src/b.test.ts": `// ${planned}\n` });
    const result = await runHook(root, path);
    expect(result.exitCode, result.stdout).toBe(1);
    expect(result.stdout).toContain(`src/a.ts:\n     4:+// ${planned}\n`);
    expect(result.stdout, "a test file may hold the reference").not.toContain("src/b.test.ts:");
  });

  // each kind of file is covered by fewer of the later checks, and every one must stop the commit
  it.each(["src/lost.ts", "lost.txt", ".arc/lost.txt"])("stops when Git cannot read %s, and passes once it is staged again", async (lost) => {
    const { root, path } = await repository();
    await stage(root, { [lost]: "export const lost = true;\n" });
    const { stdout: object } = await execa("git", ["rev-parse", `:${lost}`], { cwd: root });
    await rm(join(root, ".git/objects", object.slice(0, 2), object.slice(2)), { force: true });
    // Git reads an unchanged working copy in place of the lost one
    await writeFile(join(root, lost), "export const lost = false;\n");
    const refused = await runHook(root, path);
    expect(refused.exitCode, refused.stdout).not.toBe(0);
    expect(refused.stdout).not.toContain("PASSED");
    expect(refused.stderr).toContain(`could not read staged file ${lost}; stage it again and retry`);
    await execa("git", ["add", lost], { cwd: root });
    expect(await runHook(root, path)).toMatchObject({ exitCode: 0 });
  });

  it("finds conflict markers in a symlink kept as a text file", async () => {
    const { root, path } = await repository();
    await stageSymlink(root, "link", "<<<<<<< ours\n");
    const result = await runHook(root, path);
    expect(result.exitCode, result.stdout).toBe(1);
    expect(result.stdout).toContain("Merge conflict markers found in:\n   link\n");
  });

  /** a repository whose .enc files show a planning reference only once converted */
  async function withConversion(): Promise<{ root: string; path: string }> {
    const made = await repository();
    await execa("git", ["config", "diff.shown.textconv", `sed s/HIDDEN/${planned.replace(" ", "\\ ")}/`], { cwd: made.root });
    await stage(made.root, { ".gitattributes": "*.enc diff=shown\n*.dat diff=missing\n", "src/source.enc": "// HIDDEN\n" });
    return made;
  }

  it("checks converted text", async () => {
    const { root, path } = await withConversion();
    const result = await runHook(root, path);
    expect(result.exitCode, result.stdout).toBe(1);
    expect(result.stdout).toContain(`src/source.enc:\n     2:+// ${planned}`);
  });

  // a commit made with Git's own path options hands them to the hook
  it.each<Record<string, string>>([{}, { GIT_LITERAL_PATHSPECS: "1" }])("still checks the other files when one conversion fails, with %o", async (env) => {
    const { root, path } = await withConversion();
    await execa("git", ["config", "diff.missing.textconv", "no-such-program"], { cwd: root });
    await stage(root, { "src/lost.dat": "plain\n", "src/[a].ts": `// ${planned}\n`, "src/a.ts": `// ${planned} once\n` });
    const result = await runHook(root, path, env);
    expect(result.exitCode, result.stdout).toBe(1);
    expect(result.stdout).toContain(`src/source.enc:\n     2:+// ${planned}`);
    expect(result.stdout).toContain(`src/[a].ts:\n     2:+// ${planned}\n`);
    expect(result.stdout.match(/ once$/gm), "a name's brackets are not a pattern").toHaveLength(1);
  });

  it("accepts a file whose name starts with a space", async () => {
    const { root, path } = await repository();
    await stage(root, { " notes.txt": "plain\n" });
    expect(await runHook(root, path)).toMatchObject({ exitCode: 0 });
  });

  it("names a file whose name starts with a space when it has a finding", async () => {
    const { root, path } = await repository();
    await stage(root, { " notes.txt": "<<<<<<< ours\n", " large.txt": "x".repeat(1_100_000) });
    const result = await runHook(root, path);
    expect(result.exitCode, result.stdout).toBe(1);
    expect(result.stdout).toContain("Merge conflict markers found in:\n    notes.txt\n");
    expect(result.stdout).toContain("\n    large.txt (");
  });

  // one file that the line searches cover, and one that they leave out
  it.each(["src/plain.ts", "plain.md"])("passes a clean %s when the shell exports pipefail", async (clean) => {
    const { root, path } = await repository();
    await stage(root, { [clean]: "plain\n" });
    expect(await runHook(root, path, { SHELLOPTS: "pipefail" })).toMatchObject({ exitCode: 0 });
  });

  it("checks a file that replaces an incoming symlink during a merge", async () => {
    const { root, path } = await repository();
    await execa("git", ["checkout", "-q", "-b", "incoming"], { cwd: root });
    await stageSymlink(root, "src/replaced.ts", "../README.md");
    await execa("git", ["commit", "-q", "-m", "add a symlink"], { cwd: root });
    const { stdout: incoming } = await execa("git", ["rev-parse", "HEAD"], { cwd: root });
    await execa("git", ["reset", "-q", "--hard"], { cwd: root });
    await execa("git", ["checkout", "-q", "main"], { cwd: root });
    await writeFile(join(root, ".git/MERGE_HEAD"), `${incoming}\n`);
    await stage(root, { "src/replaced.ts": `// ${planned}\n` });
    const result = await runHook(root, path);
    expect(result.exitCode, result.stdout).toBe(1);
    expect(result.stdout).toContain(`src/replaced.ts:\n     1:+// ${planned}`);
  });

  // the letter s and the old long s are one letter only where the C library folds case for Unicode
  it.skipIf(process.platform !== "linux")("matches a definition whose name folds to a basic letter", async () => {
    const { root, path } = await repository();
    await stage(root, { "guide.md": "[one][soon] and [two][\u017foon]\n\n[\u017foon]: README.md\n" });
    const result = await runHook(root, path, { LC_ALL: "C.UTF-8" });
    expect(result.exitCode, result.stdout).toBe(0);
  });

  it("matches a reference definition named outside ASCII", async () => {
    const { root, path } = await repository();
    await stage(root, { "guide.md": "[one][Über] and [two][unter]\n\n[Über]: README.md\n" });
    const result = await runHook(root, path);
    expect(result.exitCode, result.stdout).toBe(1);
    expect(result.stdout).toContain("guide.md: undefined reference -> [unter]");
    expect(result.stdout).not.toContain("[Über]");
  });

  it("checks the links of a file whose name starts with a dash", async () => {
    const { root, path } = await repository();
    await stage(root, { "-notes.md": "[gone](missing.md)\n" });
    const result = await runHook(root, path);
    expect(result.exitCode, result.stdout).toBe(1);
    expect(result.stdout).toContain("-notes.md: broken link -> missing.md");
  });
});
