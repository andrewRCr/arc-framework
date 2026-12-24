/** The pre-commit hook reads staged files together: many files cost no more programs, and no finding is lost. */

import { chmod, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import { execa } from "execa";
import { afterEach, describe, expect, it } from "vitest";

import { cleanupTempDir, createTempRepo } from "../helpers/integration.js";
import { restrictedGitPath } from "../helpers/restricted-git-path.js";

const hook = resolve(import.meta.dirname, "../../arc/system/.internal/githooks/pre-commit");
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

async function runHook(root: string, path: string) {
  return execa("bash", [hook], { cwd: root, env: { PATH: path, NO_COLOR: "1", FORCE_COLOR: undefined }, reject: false });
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
  it.skipIf(process.platform === "win32")("starts no more programs for forty files than for four", async () => {
    const { root, path } = await repository();
    const counted = await countingPath(root, path);
    await stage(root, sourceFiles(2));
    expect(await runHook(root, counted.path)).toMatchObject({ exitCode: 0 });
    const few = await counted.started();
    await stage(root, sourceFiles(20));
    expect(await runHook(root, counted.path)).toMatchObject({ exitCode: 0 });
    expect(await counted.started()).toBe(few);
  });

  it("names each offending file among more files than one search takes", async () => {
    const { root, path } = await repository();
    await stage(root, {
      ...Object.fromEntries(Array.from({ length: 120 }, (_, index) => [`src/filler-${index}.ts`, "export {};\n"])),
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

  it("stops when Git cannot read a staged file, and passes once it is staged again", async () => {
    const { root, path } = await repository();
    await stage(root, { "src/lost.ts": "export const lost = true;\n" });
    const { stdout: object } = await execa("git", ["rev-parse", ":src/lost.ts"], { cwd: root });
    await rm(join(root, ".git/objects", object.slice(0, 2), object.slice(2)), { force: true });
    // Git reads an unchanged working copy in place of the lost one
    await writeFile(join(root, "src/lost.ts"), "export const lost = false;\n");
    const refused = await runHook(root, path);
    expect(refused.exitCode, refused.stdout).not.toBe(0);
    expect(refused.stderr).toContain(object);
    expect(refused.stderr).toContain("stage the files again and retry");
    await execa("git", ["add", "src/lost.ts"], { cwd: root });
    expect(await runHook(root, path)).toMatchObject({ exitCode: 0 });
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
