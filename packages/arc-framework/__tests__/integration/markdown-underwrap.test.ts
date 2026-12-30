import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { load } from "js-yaml";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveIndexedMarkdownCheckerPaths } from "../../src/lib/markdown/checker-alignment.js";
import { main } from "../../src/scripts/lint-markdown-underwrap.js";
import { timeLimit } from "../helpers/time-limit.js";

const git = promisify(execFile);
const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const entryPaths = ["packages/arc-framework/src/scripts/lint-markdown-underwrap.ts"];
const unrelatedImplementation = "packages/arc-framework/src/lib/store/read.ts";
const good = `${"This well-wrapped prose explains the behavior in enough detail to reach the minimum width."}\nShort ending.\n`;
const bad = "Short first line.\nThe next word would fit.\n";
const repeatedIndexChecksTimeoutMs = timeLimit("derived65685ms");
let sourcePaths: readonly string[];
let root: string;
let messages: string[];

async function write(path: string, content: string | Uint8Array): Promise<void> {
  const target = join(root, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

beforeAll(async () => {
  sourcePaths = await resolveIndexedMarkdownCheckerPaths({ root: repositoryRoot, entryPaths,
    readBlob: async (cwd, path) => readFile(join(cwd, path)) });
});

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "arc-underwrap-"));
  await git("git", ["init", "-q", "--initial-branch=main"], { cwd: root });
  await Promise.all([...new Set([...sourcePaths, unrelatedImplementation, "package.json",
    "packages/arc-framework/package.json", "package-lock.json", ".arc/system/arc-checks.yml"])]
    .map(async path => write(path, await readFile(join(repositoryRoot, path)))));
  await write("guide.md", good);
  await write("untouched.md", bad);
  await git("git", ["add", "--all"], { cwd: root });
  await git("git", ["-c", "user.name=Test", "-c", "user.email=t@example.com", "commit", "-qm", "baseline"], { cwd: root });
  messages = [];
  vi.spyOn(process.stderr, "write").mockImplementation(chunk => { messages.push(String(chunk)); return true; });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
});

describe("changed indexed Markdown under-wrap check", () => {
  it("checks indexed docs amid unrelated implementation edits and preserves checker-byte refusal and recovery", async () => {
    const implementation = `${await readFile(join(root, unrelatedImplementation), "utf8")}\n// Unstaged implementation.\n`;
    await write(unrelatedImplementation, implementation);
    await write("guide.md", `${good}\nA documentation capture.\n`);
    await git("git", ["add", "guide.md"], { cwd: root });
    const before = (await git("git", ["write-tree"], { cwd: root })).stdout;

    expect(await main(root, [])).toBe(0);
    expect(messages).toEqual([]);
    expect((await git("git", ["write-tree"], { cwd: root })).stdout).toBe(before);

    const checker = "packages/arc-framework/src/lib/kernel/canonical/unicode.ts";
    await write(checker, `${await readFile(join(root, checker), "utf8")}\n// Unstaged checker.\n`);
    expect(await main(root, [])).toBe(1);
    expect(messages.join("")).toContain(`Indexed Markdown checker differs from executing worktree bytes: ${checker}`);
    expect((await git("git", ["write-tree"], { cwd: root })).stdout).toBe(before);

    await git("git", ["add", "--", checker], { cwd: root });
    messages = [];
    expect(await main(root, [])).toBe(0);
    expect(messages).toEqual([]);
    expect(await readFile(join(root, unrelatedImplementation), "utf8")).toBe(implementation);
    expect((await git("git", ["diff", "--name-only"], { cwd: root })).stdout.trim()).toBe(unrelatedImplementation);
  }, repeatedIndexChecksTimeoutMs);

  it.each(["assume-unchanged", "skip-worktree"])("refuses explicit indexed paths hidden by %s and offers recovery", async flag => {
    await git("git", ["update-index", `--${flag}`, "--", "untouched.md"], { cwd: root });
    await git("git", ["update-index", `--${flag}`, "--", "guide.md"], { cwd: root });
    const before = (await git("git", ["write-tree"], { cwd: root })).stdout;
    const flags = (await git("git", ["ls-files", "-v", "-z"], { cwd: root })).stdout;

    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown index flags hide worktree changes: guide.md");
    expect(messages.join("")).toContain(flag);
    expect(messages.join("")).toContain("--worktree");
    await write("guide.md", bad);
    messages = [];
    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown index flags hide worktree changes: guide.md");
    expect(messages.join("")).not.toContain("ARC001");
    expect((await git("git", ["write-tree"], { cwd: root })).stdout).toBe(before);
    expect((await git("git", ["ls-files", "-v", "-z"], { cwd: root })).stdout).toBe(flags);
    expect(await readFile(join(root, "guide.md"), "utf8")).toBe(bad);

    messages = [];
    expect(await main(root, ["--worktree", "guide.md"])).toBe(1);
    expect(messages.join("")).toContain("guide.md:1 ARC001");
    expect((await git("git", ["ls-files", "-v", "-z"], { cwd: root })).stdout).toBe(flags);
    await git("git", ["update-index", `--no-${flag}`, "--", "guide.md"], { cwd: root });
    messages = [];
    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown worktree/index drift: guide.md");
    await git("git", ["add", "guide.md"], { cwd: root });
    messages = [];
    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("guide.md:1 ARC001");
    await write("guide.md", good);
    await git("git", ["add", "guide.md"], { cwd: root });
    messages = [];
    expect(await main(root, ["guide.md"])).toBe(0);
    expect(messages).toEqual([]);
  }, repeatedIndexChecksTimeoutMs);

  it.each([true, false])("refuses explicit index feedback when worktree content disagrees (badIndex=%s)", async badIndex => {
    await write("guide.md", badIndex ? bad : good);
    await git("git", ["add", "guide.md"], { cwd: root });
    await write("guide.md", badIndex ? good : bad);
    const before = (await git("git", ["write-tree"], { cwd: root })).stdout;
    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown worktree/index drift: guide.md");
    expect(messages.join("")).toContain("--worktree");
    expect(messages.join("")).toContain("Re-stage");
    expect(messages.join("")).not.toContain("ARC001");
    expect((await git("git", ["write-tree"], { cwd: root })).stdout).toBe(before);
    expect(await readFile(join(root, "guide.md"), "utf8")).toBe(badIndex ? good : bad);

    await git("git", ["add", "guide.md"], { cwd: root });
    messages = [];
    expect(await main(root, ["guide.md"])).toBe(badIndex ? 0 : 1);
    expect(messages.join("").includes("guide.md:1 ARC001")).toBe(!badIndex);
  });

  it.each(["attributes", "autocrlf"])("accepts a clean CRLF checkout and refuses real edits (%s)", async mode => {
    await git("git", ["config", "core.autocrlf", mode === "autocrlf" ? "true" : "false"], { cwd: root });
    if (mode === "attributes") {
      await write(".gitattributes", "guide.md text eol=crlf\n");
      await git("git", ["add", ".gitattributes"], { cwd: root });
      await git("git", ["-c", "user.name=Test", "-c", "user.email=t@example.com", "commit", "-qm", "CRLF checkout"], { cwd: root });
    }
    await rm(join(root, "guide.md"));
    await git("git", ["checkout-index", "--index", "--", "guide.md"], { cwd: root });
    const cleanWorktree = good.replaceAll("\n", "\r\n");
    expect(await readFile(join(root, "guide.md"), "utf8")).toBe(cleanWorktree);
    expect((await git("git", ["show", ":guide.md"], { cwd: root })).stdout).toBe(good);
    expect((await git("git", ["status", "--porcelain"], { cwd: root })).stdout).toBe("");
    const before = (await git("git", ["write-tree"], { cwd: root })).stdout;

    expect(await main(root, ["guide.md"])).toBe(0);
    expect(messages).toEqual([]);
    expect(await readFile(join(root, "guide.md"), "utf8")).toBe(cleanWorktree);
    expect((await git("git", ["write-tree"], { cwd: root })).stdout).toBe(before);

    await write("guide.md", bad.replaceAll("\n", "\r\n"));
    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown worktree/index drift: guide.md");
    expect((await git("git", ["write-tree"], { cwd: root })).stdout).toBe(before);

    await git("git", ["add", "guide.md"], { cwd: root });
    messages = [];
    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("guide.md:1 ARC001");
    expect(messages.join("")).not.toContain("worktree/index drift");
  }, repeatedIndexChecksTimeoutMs);

  it("refuses a tracked Markdown file replaced by a symlink", async () => {
    const before = (await git("git", ["write-tree"], { cwd: root })).stdout;
    await rm(join(root, "guide.md"));
    await symlink("untouched.md", join(root, "guide.md"));
    expect((await git("git", ["diff", "--name-status"], { cwd: root })).stdout).toBe("T\tguide.md\n");

    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown worktree/index drift: guide.md");
    expect((await git("git", ["write-tree"], { cwd: root })).stdout).toBe(before);
    expect(await readlink(join(root, "guide.md"))).toBe("untouched.md");

    await rm(join(root, "guide.md"));
    await write("guide.md", good);
    messages = [];
    expect(await main(root, ["guide.md"])).toBe(0);
    expect(messages).toEqual([]);
  });

  it.each([true, false])("checks an untracked planning artifact from disk (underwrapped=%s)", async underwrapped => {
    const path = ".arc/active/tasks-example.md";
    await write(path, underwrapped ? bad : good);
    const before = (await git("git", ["write-tree"], { cwd: root })).stdout;

    expect(await main(root, ["--worktree", path])).toBe(underwrapped ? 1 : 0);
    expect(messages.join("")).toContain("Working-tree feedback only; does not certify the Git index.");
    expect(messages.join("").includes(`${path}:1 ARC001`)).toBe(underwrapped);
    expect((await git("git", ["write-tree"], { cwd: root })).stdout).toBe(before);
    expect(await readFile(join(root, path), "utf8")).toBe(underwrapped ? bad : good);
  });

  it.each([true, false])("reads working-tree bytes when the index disagrees (badIndex=%s)", async badIndex => {
    await write("guide.md", badIndex ? bad : good);
    await git("git", ["add", "guide.md"], { cwd: root });
    await write("guide.md", badIndex ? good : bad);
    const before = (await git("git", ["write-tree"], { cwd: root })).stdout;

    expect(await main(root, ["--worktree", "guide.md"])).toBe(badIndex ? 0 : 1);
    expect(messages.join("").includes("guide.md:1 ARC001")).toBe(!badIndex);
    expect((await git("git", ["write-tree"], { cwd: root })).stdout).toBe(before);
  });

  it("requires explicit paths for working-tree feedback", async () => {
    expect(await main(root, ["--worktree"])).toBe(1);
    expect(messages.join("")).toContain("--worktree requires at least one Markdown path");
  });

  it("checks a named editable projected record in the worktree without flags", async () => {
    const path = ".arc/active/current/spec-example.md";
    const other = ".arc/active/current/ignored.md";
    const selection = { readProjectedSelection: async () => ({ status: "ok" as const, paths: [path] }) };
    await write(".gitignore", ".arc/active/\n");
    await write(path, good);
    await write(other, bad);
    expect(await main(root, [path], selection)).toBe(0);
    expect(messages.join("")).toContain("Working-tree feedback only");
    await write(path, bad);
    messages = [];
    expect(await main(root, [path], selection)).toBe(1);
    expect(messages.join("")).toContain(`${path}:1 ARC001`);
    messages = [];
    expect(await main(root, [other], selection)).toBe(1);
    expect(messages.join("")).toContain("Stage an included file");
    expect(messages.join("")).not.toContain("ARC001");
  });

  it("reads ignored worktree operands only on explicit request", async () => {
    const path = ".arc/active/current/notes-unit.md";
    await write(".gitignore", ".arc/active/\n");
    await write(path, bad);
    expect(await main(root, ["--worktree", path])).toBe(1);
    expect(messages.join("")).toContain("ignored or excluded");
    messages = [];
    expect(await main(root, ["--worktree", "--allow-ignored", path])).toBe(1);
    expect(messages.join("")).toContain(`${path}:1 ARC001`);
    await write(path, good);
    messages = [];
    expect(await main(root, ["--worktree", "--allow-ignored", path])).toBe(0);
    expect(messages.join("")).not.toContain("ARC001");
  });

  it("keeps ignored admission restricted to explicit worktree reads", async () => {
    expect(await main(root, ["--allow-ignored", "guide.md"])).toBe(1);
    expect(messages.join("")).toContain("--allow-ignored requires --worktree");
    messages = [];
    await write(".arc/completed/excluded.md", bad);
    expect(await main(root, ["--worktree", "--allow-ignored", ".arc/completed/excluded.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown path is excluded");
  });

  it("keeps working-tree feedback available while checker and dependency inputs are being edited", async () => {
    const checker = entryPaths[0]!;
    await write(checker, `${await readFile(join(root, checker), "utf8")}\n// Local edit.\n`);
    const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    manifest.devDependencies["markdown-it"] = "99.0.0";
    await write("package.json", JSON.stringify(manifest));
    await git("git", ["add", "package.json"], { cwd: root });

    expect(await main(root, ["--worktree", "guide.md"])).toBe(0);
    expect(messages.join("")).toContain("Working-tree feedback only");
  });

  it("refuses excluded working-tree paths", async () => {
    await write(".arc/completed/excluded.md", bad);
    expect(await main(root, ["--worktree", ".arc/completed/excluded.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown path is excluded");
  });

  it("refuses a missing working-tree path and succeeds after it is written", async () => {
    const path = "guide.md";
    await rm(join(root, path));
    expect(await main(root, ["--worktree", path])).toBe(1);
    expect(messages.join("")).toContain("Markdown path is missing or unreadable");
    await write(path, good);
    messages = [];
    expect(await main(root, ["--worktree", path])).toBe(0);
  });

  it("refuses a working-tree symlink outside the repository", async () => {
    await symlink(join(repositoryRoot, "README.md"), join(root, "outside.md"));
    expect(await main(root, ["--worktree", "outside.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown path escapes the repository");
  });

  it("defaults to changed staged paths and leaves untouched under-wrap debt outside the check", async () => {
    await write("guide.md", `${good}\nA single-line added paragraph.\n`);
    await git("git", ["add", "guide.md"], { cwd: root });
    expect(await main(root, [])).toBe(0);
    expect(messages).toEqual([]);
  });

  it("does not report a clean result when there is no changed Markdown evidence", async () => {
    expect(await main(root, [])).toBe(5);
    expect(messages.join("")).toContain("No changed indexed Markdown files");
  });

  it("honors an inherited index without substituting the repository's main index", async () => {
    await write("guide.md", bad);
    await git("git", ["add", "guide.md"], { cwd: root });
    const indexFile = join(root, ".git", "checked-index");
    await writeFile(indexFile, await readFile(join(root, ".git", "index")));
    await git("git", ["reset", "--quiet", "HEAD", "--", "guide.md"], { cwd: root });
    vi.stubEnv("GIT_INDEX_FILE", indexFile);
    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("guide.md:1 ARC001");
  });

  it("refuses a staged parser version the executing installation does not provide", async () => {
    const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    manifest.devDependencies["markdown-it"] = "99.0.0";
    await write("package.json", JSON.stringify(manifest));
    await git("git", ["add", "package.json"], { cwd: root });
    expect(await main(root, ["guide.md"])).toBe(1);
    expect(messages.join("")).toContain("Indexed markdown-it differs from the loaded parser");
  });

  it("refuses explicit excluded Markdown paths instead of reporting clean", async () => {
    await write(".arc/completed/excluded.md", bad);
    await git("git", ["add", ".arc/completed/excluded.md"], { cwd: root });
    expect(await main(root, [".arc/completed/excluded.md"])).toBe(1);
    expect(messages.join("")).toContain("Markdown path is excluded");
  });

  it.each(["pull_request", "push"])("runs the authored CI step on changed files for %s", async event => {
    await cp(join(repositoryRoot, "packages/arc-framework/src"), join(root, "packages/arc-framework/src"), { recursive: true });
    await write("scripts/run-ci-checks.mjs", await readFile(join(repositoryRoot, "scripts/run-ci-checks.mjs")));
    await write(".github/check-plumbing.yml", await readFile(join(repositoryRoot, ".github/check-plumbing.yml")));
    await write(".gitignore", "node_modules\n.arc-check-forecast.json\n");
    await symlink(join(repositoryRoot, "node_modules"), join(root, "node_modules"), "junction");
    await symlink(join(repositoryRoot, "packages/arc-framework/node_modules"),
      join(root, "packages/arc-framework/node_modules"), "junction");
    await git("git", ["add", "--all"], { cwd: root });
    await git("git", ["-c", "user.name=Test", "-c", "user.email=t@example.com", "commit", "-qm", "CI source fixture"], { cwd: root });
    const before = (await git("git", ["rev-parse", "HEAD"], { cwd: root })).stdout.trim();
    await write("guide.md", `${good}\nAn added paragraph.\n`);
    await git("git", ["add", "guide.md"], { cwd: root });
    if (event === "push") await git("git", ["-c", "user.name=Test", "-c", "user.email=t@example.com",
      "commit", "-qm", "pushed guide change"], { cwd: root });
    const forecast = await git(process.execPath, [join(repositoryRoot, "packages/arc-framework/dist/cli.js"),
      "check", "gate", "merge", "--ci", "--dry-run", "--json"], { cwd: root });
    await write(".arc-check-forecast.json", forecast.stdout);
    const workflow = load(await readFile(join(repositoryRoot, ".github/workflows/ci.yml"), "utf8")) as {
      jobs: Record<string, { steps: Array<{ id?: string; run?: string; env?: Record<string, string> }> }>;
    };
    const step = workflow.jobs["lint-typecheck"]?.steps.find(step => step.id === "markdown-underwrap");
    expect(step?.run).toBeTypeOf("string");
    const expressions: Record<string, string> = {
      "${{ github.event_name }}": event, "${{ github.event.before }}": before,
      "${{ github.event.pull_request.head.repo.full_name }}": event === "pull_request" ? "owner/repository" : "",
    };
    const stepEnv = Object.fromEntries(Object.entries(step?.env ?? {}).map(([key, expression]) => {
      if (!(expression in expressions)) throw new Error(`Unrecognized workflow expression: ${expression}`);
      return [key, expressions[expression]];
    }));
    const result = await git("bash", ["-e", "-o", "pipefail", "-c", step!.run!], {
      cwd: root, env: { ...process.env, ...stepEnv, FORCE_COLOR: undefined },
    }).catch(error => { throw new Error(`${error.stdout}\n${error.stderr}`); });
    expect(result.stdout).toContain("Checks: 1 passed.");
    expect(result.stdout + result.stderr).not.toContain("untouched.md");
    if (event === "push") {
      for (const invalidBase of ["", "0".repeat(40)]) {
        await expect(git("bash", ["-e", "-o", "pipefail", "-c", step!.run!], {
          cwd: root, env: { ...process.env, ...stepEnv, PUSH_BEFORE: invalidBase, FORCE_COLOR: undefined },
        })).rejects.toThrow();
      }
    }
  }, timeLimit("derived98527ms"));

  it("selects only changed Markdown inputs even when a global package input changes", async () => {
    await write("guide.md", `${good}\nAn added paragraph.\n`);
    await write("package.json", `${await readFile(join(root, "package.json"), "utf8")}\n`);
    await git("git", ["add", "guide.md", "package.json"], { cwd: root });
    const result = await git(process.execPath, [join(repositoryRoot, "packages/arc-framework/dist/cli.js"),
      "check", "gate", "commit", "--staged", "--dry-run", "--json"], { cwd: root })
      .catch(error => { throw new Error(`${error.stdout}\n${error.stderr}`); });
    const checks = JSON.parse(result.stdout).result.checks.filter((check: { id: string }) => check.id === "lint:md:underwrap");
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ outcome: "would run" });
    expect(checks[0].batches.flat().filter((argument: string) => argument.endsWith(".md"))).toEqual(["guide.md"]);
  });
});
