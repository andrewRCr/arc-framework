/** which of a package's test files differ from a commit, and the rewrite's check and write, in a real Git repository */
import { execFileSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { sanitizeGitRepositoryEnvironment } from "../../src/lib/git/repository-environment.mjs";
import { gitSourceChanges } from "../../src/lib/time-limit-derivation/source-changes.js";
import { gitSourceTree, packageSourceFiles } from "../../src/lib/time-limit-derivation/source-tree.js";
import { checkSourceEdits, writeSourceEdits } from "../../src/lib/time-limit-derivation/source-writes.js";
import { cleanupTempDir, commitAll, createTempRepo } from "../helpers/integration.js";

const caseFile = "__tests__/unit/case.test.ts";
const helperFile = "__tests__/helpers/shared.ts";
const caseText = 'it("case", () => {}, timeLimit("interim5s"));\n';
let repo: string;
let packageRoot: string;
let commit: string;

async function put(root: string, path: string, text: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), text);
}

function headOf(root: string): string {
  return execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8",
    env: sanitizeGitRepositoryEnvironment(process.env) }).trim();
}

// the package sits below the repository's root, beside a file of its own outside its tests and one outside it
beforeEach(async () => {
  repo = await createTempRepo("arc-time-limit-tree-");
  packageRoot = join(repo, "packages", "pkg");
  await put(repo, ".gitignore", "node_modules\n");
  await put(repo, "README.md", "a repository\n");
  await put(packageRoot, "vitest.config.ts", "export default {};\n");
  await put(packageRoot, caseFile, caseText);
  await put(packageRoot, helperFile, "export const SHARED = 1;\n");
  await put(packageRoot, "src/lib.ts", "export const LIB = 1;\n");
  await commitAll(repo);
  commit = headOf(repo);
});

afterEach(() => cleanupTempDir(repo));

it("answers which package paths differ from a commit: an edited, a deleted and a new file, never an unchanged one", async () => {
  await put(packageRoot, caseFile, caseText.replace("interim5s", "interim10s"));
  await rm(join(packageRoot, helperFile));
  await put(packageRoot, "__tests__/unit/new.test.ts", "export {};\n");

  expect([...gitSourceChanges(packageRoot).changed(commit, [caseFile, helperFile, "__tests__/unit/new.test.ts",
    "vitest.config.ts", "src/lib.ts"])].sort()).toEqual([helperFile, caseFile, "__tests__/unit/new.test.ts"].sort());
});

it("refuses a commit the clone cannot read, unknown or malformed, rather than answer that nothing changed", () => {
  const changes = gitSourceChanges(packageRoot);

  expect(() => changes.changed("0".repeat(40), [caseFile])).toThrow(
    /Commit 0{40} cannot be read in this clone .*Fetch it with `git fetch origin 0{40}` and retry/u);
  expect(() => changes.changed(commit.slice(0, 12), [caseFile])).toThrow(/it is not a full commit ID/u);
});

it("finds the test tree as the commit holds it, then an edited test file, a new one, the config and a moved head", async () => {
  const tree = gitSourceTree(packageRoot);
  const input = { tree, files: packageSourceFiles(packageRoot), readAt: commit, edits: [] };

  expect(tree.head()).toBe(commit);
  // a file outside the tests and the config, outside the package, or one Git ignores never counts
  await put(packageRoot, "src/lib.ts", "export const LIB = 2;\n");
  await put(repo, "README.md", "a changed repository\n");
  await put(packageRoot, "__tests__/fixtures/node_modules/.vite/results.json", "{}\n");
  expect(checkSourceEdits(input)).toEqual([]);

  await put(packageRoot, caseFile, caseText.replace("interim5s", "interim10s"));
  await put(packageRoot, "__tests__/unit/new.test.ts", "export {};\n");
  await put(packageRoot, "vitest.config.ts", "export default { test: {} };\n");
  const changed = [caseFile, "__tests__/unit/new.test.ts", "vitest.config.ts"];
  expect(checkSourceEdits(input)).toEqual([{ kind: "tree", files: changed }]);

  await commitAll(repo, "chore: move the head");
  expect(checkSourceEdits(input)).toEqual([{ kind: "head", readAt: commit, head: headOf(repo) },
    { kind: "tree", files: changed }]);
  expect(() => tree.differences("0".repeat(40))).toThrow(/Commit 0{40} cannot be read in this clone/u);
});

it("writes an edit on disk while the tree stands as read, and withholds it once the written file differs", async () => {
  const start = caseText.indexOf("interim5s");
  const edits = [{ file: caseFile, start, end: start + "interim5s".length, oldText: "interim5s", newText: "interim10s" }];
  const input = { tree: gitSourceTree(packageRoot), files: packageSourceFiles(packageRoot), readAt: commit, edits };

  expect(writeSourceEdits(input)).toEqual({ outcome: "written", written: [caseFile] });
  expect(await readFile(join(packageRoot, caseFile), "utf8")).toBe(caseText.replace("interim5s", "interim10s"));
  expect(writeSourceEdits(input)).toMatchObject({ outcome: "withheld", differences: [{ kind: "tree", files: [caseFile] },
    { kind: "text", file: caseFile }] });
});

it("writes against the head the index read, though an older commit, as a locating run's head may be, differs", async () => {
  await put(packageRoot, helperFile, "export const SHARED = 2;\n");
  await commitAll(repo, "chore: change a helper after the locating run");
  const indexed = headOf(repo);
  const start = caseText.indexOf("interim5s");
  const edits = [{ file: caseFile, start, end: start + "interim5s".length, oldText: "interim5s", newText: "interim10s" }];
  const input = { tree: gitSourceTree(packageRoot), files: packageSourceFiles(packageRoot), edits };

  expect(checkSourceEdits({ ...input, readAt: commit })).toEqual([{ kind: "head", readAt: commit, head: indexed },
    { kind: "tree", files: [helperFile] }]);
  expect(writeSourceEdits({ ...input, readAt: indexed })).toEqual({ outcome: "written", written: [caseFile] });
});

it.each([
  "portability-known-failures.json",
  "src/lib/time-limit-derivation/raise.ts",
  "src/scripts/time-limit-derivation.ts",
])("withholds writes when %s differs and passes once the file is restored", async path => {
  const original = path.endsWith(".json") ? '{"entries":[]}\n' : "export {};\n";
  await put(packageRoot, path, original);
  await commitAll(repo, "chore: add a derivation input");
  const input = { tree: gitSourceTree(packageRoot), files: packageSourceFiles(packageRoot), readAt: headOf(repo), edits: [] };

  await put(packageRoot, path, original + "\n");
  expect(writeSourceEdits(input)).toEqual({ outcome: "withheld", differences: [{ kind: "tree", files: [path] }] });
  await put(packageRoot, path, original);
  expect(writeSourceEdits(input)).toEqual({ outcome: "written", written: [] });
});

it("withholds writes when a staged test edit differs even if its working file is restored", async () => {
  await put(packageRoot, caseFile, caseText + "\n");
  execFileSync("git", ["add", "--", caseFile], { cwd: packageRoot, env: sanitizeGitRepositoryEnvironment(process.env) });
  await put(packageRoot, caseFile, caseText);
  const input = { tree: gitSourceTree(packageRoot), files: packageSourceFiles(packageRoot), readAt: commit, edits: [] };

  expect(writeSourceEdits(input)).toEqual({ outcome: "withheld", differences: [{ kind: "tree", files: [caseFile] }] });
});
