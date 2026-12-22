import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { resolveIndexedMarkdownCheckerPaths } from "../../src/lib/markdown/checker-alignment.js";
import { main } from "../../src/scripts/audit-install.js";

const git = promisify(execFile);
const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const packagePath = "packages/arc-framework";
const checker = `${packagePath}/src/scripts/audit-install.ts`;
const recipe = `${packagePath}/init-recipe.json`;
const guide = `${packagePath}/arc/guide.md`;
const manifest = ".arc/system/.internal/manifest.json";
const goodGuide = "# Guide\n";
const brokenGuide = "[Missing](missing.md)\n";
const baselineClaims = [{ target: "guide.md", class: "Framework" }];

let sourcePaths: readonly string[];
let root: string;
let stderr: string;
let stdout: string;

async function write(path: string, content: string | Uint8Array): Promise<void> {
  const target = join(root, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

function manifestWith(files: Record<string, { classification: string; pristine_hash?: string }>): string {
  return JSON.stringify({ schema_version: 1, framework_version: "test", installed_at: "2026-07-20",
    install_config: { project_name: "Demo", pm_mode: "arc-in-git", tools: [] }, files });
}

function sha256(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

async function runGit(args: string[], indexFile?: string): Promise<void> {
  await git("git", ["-c", "core.autocrlf=false", ...args], {
    cwd: root, env: { ...process.env, GIT_INDEX_FILE: indexFile },
  });
}

beforeAll(async () => {
  sourcePaths = await resolveIndexedMarkdownCheckerPaths({ root: repositoryRoot, entryPaths: [checker],
    readBlob: async (cwd, path) => readFile(join(cwd, path)) });
});

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "arc-audit-install-"));
  await runGit(["init", "-q"]);
  await Promise.all(sourcePaths.map(async (path) => write(path, await readFile(join(repositoryRoot, path)))));
  await write(recipe, JSON.stringify({ prompts: [], claims: baselineClaims }));
  await write(guide, goodGuide);
  await write(manifest, manifestWith({}));
  await runGit(["add", "--all"]);
  vi.stubEnv("GIT_INDEX_FILE", undefined);
  vi.stubEnv("FORCE_COLOR", undefined);
  stderr = "";
  stdout = "";
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => { stderr += String(chunk); return true; });
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => { stdout += String(chunk); return true; });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
});

it("reports coverage and closure defects staged in the supplied index", async () => {
  const indexFile = join(root, ".git", "install-check-index");
  const unclaimed = `${packagePath}/arc/unclaimed.txt`;
  const unusedClaim = { target: "absent.md", class: "Framework" };
  await copyFile(join(root, ".git", "index"), indexFile);
  await write(unclaimed, "Only in the supplied index.\n");
  await write(guide, brokenGuide);
  await write(recipe, JSON.stringify({ prompts: [], claims: [...baselineClaims, unusedClaim] }));
  await runGit(["add", "--", unclaimed, guide, recipe], indexFile);
  await rm(join(root, unclaimed));
  await write(guide, goodGuide);
  await write(recipe, JSON.stringify({ prompts: [], claims: baselineClaims }));
  vi.stubEnv("GIT_INDEX_FILE", indexFile);

  await main(root);

  expect(stderr.trim(), "report supplied-index coverage and closure defects with remedies in order").toBe([
    'unclaimed.txt: No claim matches "unclaimed.txt".\n  Remedy: Add a claim, or move the file out of arc/.',
    'absent.md: Claim "absent.md" matches no listed source.\n  Remedy: Remove the claim, or point it at a source.',
    "guide.md: Configuration default: .arc/guide.md:1:1: broken link -> missing.md\n"
      + "  Remedy: Fix the link, or claim its target.",
  ].join("\n\n"));
});

it("ignores worktree-only changes to the package files and claims", async () => {
  await write(guide, brokenGuide);
  await write(recipe, JSON.stringify({ prompts: [], claims: [] }));
  await write(`${packagePath}/arc/unstaged.txt`, "Only in the worktree.\n");

  await main(root);

  expect(stderr, "ignore defects outside the selected index").toBe("");
});

it("refuses a partially staged checker dependency and recovers after staging", async () => {
  const dependency = `${packagePath}/src/lib/install-check/coverage.ts`;
  const staged = `${await readFile(join(root, dependency), "utf8")}\n// Staged checker edit.\n`;
  await write(dependency, staged);
  await write(recipe, "{\n");
  await runGit(["add", "--", dependency, recipe]);
  await write(dependency, `${staged}// Unstaged checker edit.\n`);

  const status = await main(root);

  expect(stderr, "name the partially staged checker source and how to align it")
    .toContain(`${dependency}; stage or revert the checker change`);
  expect(stderr).not.toContain("RECIPE_INVALID");
  expect(status).toBe(1);

  await write(recipe, JSON.stringify({ prompts: [], claims: baselineClaims }));
  await runGit(["add", "--", dependency, recipe]);
  stderr = "";
  expect(await main(root)).toBe(0);
  expect(stderr).toBe("");
});

it.each([
  { scenario: "the claims table", path: recipe, content: `\uFEFF${JSON.stringify({ prompts: [], claims: baselineClaims })}`,
    report: "RECIPE_INVALID" },
  { scenario: "a reference definition", path: guide, content: "\uFEFF[guide]: guide.md\n\nSee [the guide][guide].\n",
    report: "guide.md" },
])("refuses a byte-order mark before $scenario as the installer and hook read it", async ({ path, content, report }) => {
  await write(path, content);
  await runGit(["add", "--", path]);

  expect(await main(root), "read indexed bytes as written, without dropping a leading byte-order mark").toBe(1);
  expect(stderr).toContain(report);
});

it.each([
  { scenario: "a clean index", path: guide, content: goodGuide, status: 0, files: 1, diagnostics: 0 },
  {
    scenario: "a coverage defect", path: `${packagePath}/arc/extra.txt`, content: "Unclaimed.\n",
    status: 1, files: 2, diagnostics: 1,
  },
  { scenario: "a closure defect", path: guide, content: brokenGuide, status: 1, files: 1, diagnostics: 1 },
])("returns status $status for $scenario", async ({ scenario, path, content, status, files, diagnostics }) => {
  await write(path, content);
  await runGit(["add", "--", path]);

  expect(await main(root), `exit status for ${scenario}`).toBe(status);
  expect(stdout, `one-line summary for ${scenario}`)
    .toBe(`audit-install: ${files} indexed file(s) checked, ${diagnostics} diagnostic(s)\n`);
});

it("refuses a staged source whose recorded hash was left behind, and passes once the hash is staged", async () => {
  await write(manifest, manifestWith({ "guide.md": { classification: "Framework", pristine_hash: sha256(goodGuide) } }));
  await runGit(["add", "--", manifest]);
  expect(await main(root), stderr).toBe(0);

  const edited = "# Guide\n\nEdited.\n";
  await write(guide, edited);
  await runGit(["add", "--", guide]);
  await write(manifest, manifestWith({ "guide.md": { classification: "Framework", pristine_hash: sha256(edited) } }));

  expect(await main(root), "read the staged manifest, not the worktree's").toBe(1);
  expect(stderr).toContain(`${manifest}: `);
  expect(stderr).toContain("guide.md");
  expect(stderr).toContain("npm run -s manifest:hashes");

  await runGit(["add", "--", manifest]);
  stderr = "";
  expect(await main(root), stderr).toBe(0);
});

it("checks a customizable file's hash only while the staged copy is unedited", async () => {
  await write(recipe, JSON.stringify({ prompts: [], claims: [{ target: "guide.md", class: "Configurable" }] }));
  await write(manifest, manifestWith({ "guide.md": { classification: "Configurable", pristine_hash: sha256("older\n") } }));
  await write(".arc/guide.md", `${goodGuide}Project text.\n`);
  await runGit(["add", "--", recipe, manifest, ".arc/guide.md"]);
  expect(await main(root), stderr).toBe(0);

  await write(".arc/guide.md", goodGuide);
  await runGit(["add", "--", ".arc/guide.md"]);
  expect(await main(root)).toBe(1);
  expect(stderr).toContain("guide.md");
});

it("refuses an index without the manifest and names it", async () => {
  await runGit(["rm", "--cached", "-q", "--", manifest]);

  expect(await main(root)).toBe(1);
  expect(stderr).toContain(`Missing indexed install input: ${manifest}`);
});
