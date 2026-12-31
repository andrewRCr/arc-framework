import { execFile } from "node:child_process";
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import { execa } from "execa";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeGitExec } from "../helpers/integration.js";
import { createRawGitExec, gitExec } from "../../src/lib/io-context.js";
import { selectMarkdownlintPaths } from "../../src/lib/markdown/lint-selection.js";
import { MARKDOWN_SELECTION } from "../../src/lib/markdown/selection.js";
import { runExplicitMarkdownlint, runWorktreeMarkdownlint } from "../../src/lib/markdown/worktree-lint.js";
import {
  enforceStagedMarkdownWorktreeAlignment,
  runMarkdownLintComposition,
} from "../../src/scripts/lint-markdown.js";

const execFileAsync = promisify(execFile);
const repository = resolve(import.meta.dirname, "../../../..");

let root: string;

async function write(path: string, content: string): Promise<void> {
  const target = join(root, ...path.split("/"));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

function rootConfig(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({ config: { default: true }, ...MARKDOWN_SELECTION, ...overrides });
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "arc-markdown-worktree-lint-"));
  await execFileAsync("git", ["init", "-q"], { cwd: root });
  await write(".markdownlint-cli2.jsonc", rootConfig());
  await write("docs/.markdownlint-cli2.jsonc", "{ // nested\n \"config\": { \"MD046\": false }\n}\n");
  await write("README.md", "# Fixture\n");
  await write("docs/guide.md", "# Guide\n");
  await execFileAsync("git", ["add", "--all"], { cwd: root });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

describe("worktree Markdown lint", () => {
  it("uses Git exclusion semantics across dot directories and letter case", async () => {
    const included = [".arc/active/current/.venv-probe.md", ".arc/Completed/page.md",
      ".arc/user/andrew/nested/working-memory.md", ".arc/active/current/NODE_MODULES/page.md"];
    const excluded = [".arc/.hidden/temp-probe.md", ".arc/user/andrew/.hidden/WORKING-MEMORY.md",
      ".arc/active/.venv-test/page.md", ".arc/user/andrew/USER-INBOX.md", ".arc/user/andrew/INBOX.USER.md",
      ".arc/user/andrew/nested/USER-INBOX.md", ".arc/user/andrew/nested/INBOX.USER.md",
      ".arc/user/andrew/DIRECTION.USER.md", ".arc/user/andrew/nested/DIRECTION.USER.md"];
    const paths = await selectMarkdownlintPaths(root, [...included, ...excluded], createRawGitExec(root));
    expect([...paths].sort()).toEqual(included.sort());
  });

  it("uses the root markdownlint configuration to ignore a person's inbox under both names, and their direction document", async () => {
    await write(".markdownlint-cli2.jsonc", await readFile(join(repository, ".markdownlint-cli2.jsonc"), "utf8"));
    const inboxes = [".arc/user/alice/USER-INBOX.md", ".arc/user/alice/INBOX.USER.md", ".arc/user/alice/DIRECTION.USER.md"];
    const notes = ".arc/user/alice/design/SESSION-NOTES.md";
    for (const path of [...inboxes, notes]) await write(path, "# Probe\n\nTrailing whitespace. \n");
    const result = await execa(process.execPath, [join(repository, "node_modules/markdownlint-cli2/markdownlint-cli2-bin.mjs"), "**/*.md"], {
      cwd: root, reject: false, env: { FORCE_COLOR: "0" },
    });
    expect(result.exitCode, result.stdout + result.stderr).toBe(1);
    expect(result.stderr).toContain(`${notes}:3:21 error MD009`);
    for (const path of inboxes) expect(result.stderr).not.toContain(path);
  });

  it("checks one named projected record and refuses other ignored operands", async () => {
    const path = ".arc/active/current/spec-example.md";
    const other = ".arc/active/current/ignored.md";
    const cli = join(repository, "node_modules/markdownlint-cli2/markdownlint-cli2-bin.mjs");
    await write(".markdownlint-cli2.jsonc", await readFile(join(repository, ".markdownlint-cli2.jsonc"), "utf8"));
    await write(".gitignore", ".arc/active/\n");
    await write(path, "# Spec\n");
    await write(other, "# Unselected\n\nTrailing whitespace. \n");
    const execute = (cwd: string, args: readonly string[]) =>
      execa(process.execPath, [cli, ...args], { cwd, reject: false, env: { FORCE_COLOR: "0" } });
    const direct = await execute(root, [path]);
    expect(direct.exitCode, direct.stdout + direct.stderr).toBe(0);
    expect(direct.stdout).toContain("Linting: 1 file\n");
    const executeLinter = vi.fn(async (cwd: string, args: readonly string[]) => (await execute(cwd, args)).exitCode ?? 1);
    const options = {
      root, paths: [path], exec: makeGitExec(root), readText: (file: string) => readFile(file, "utf8"),
      rawGit: createRawGitExec(root), lstat, realpath, executeLinter,
      readProjectedSelection: async () => ({ status: "ok" as const, paths: [path] }),
    };

    await expect(runExplicitMarkdownlint(options)).resolves.toEqual({ exitCode: 0, paths: [path] });
    await write(path, "# Spec\n\nTrailing whitespace. \n");
    await expect(runExplicitMarkdownlint(options)).resolves.toEqual({ exitCode: 1, paths: [path] });
    await expect(runExplicitMarkdownlint({ ...options, paths: [other] })).rejects.toThrow(
      "Update its Git ignore rule or choose an included file",
    );
    expect(executeLinter).toHaveBeenCalledTimes(2);
  });

  it("validates configs and passes shared-selector paths explicitly", async () => {
    const inbox = ".arc/backlog/INBOX.PROJECT.md";
    const sibling = ".arc/backlog/notes.md";
    const order = ".arc/backlog/DIRECTION.PROJECT.md";
    await write(inbox, "# Project inbox\n");
    await write(order, "# Direction\n");
    await write(sibling, "# Backlog notes\n");
    await execFileAsync("git", ["add", "--", inbox, order, sibling], { cwd: root });
    const executeLinter = vi.fn(async () => 0);
    const result = await runWorktreeMarkdownlint({
      root,
      exec: makeGitExec(root),
      readText: (path) => readFile(path, "utf8"),
      executeLinter,
    });

    expect(result).toEqual({ exitCode: 0, paths: [sibling, "README.md", "docs/guide.md"] });
    expect(executeLinter).toHaveBeenCalledWith(root, [
      "--no-globs",
      "--",
      sibling,
      "README.md",
      "docs/guide.md",
    ]);
  });

  it("includes untracked non-ignored Markdown in the worktree selection", async () => {
    await write("docs/new-page.md", "# New page\n");
    const executeLinter = vi.fn<(root: string, args: readonly string[]) => Promise<number>>()
      .mockResolvedValue(1);
    const result = await runWorktreeMarkdownlint({
      root,
      exec: makeGitExec(root),
      readText: (path) => readFile(path, "utf8"),
      executeLinter,
    });

    expect(result.exitCode).toBe(1);
    expect([...result.paths].sort()).toEqual(["README.md", "docs/guide.md", "docs/new-page.md"].sort());
    expect(executeLinter).toHaveBeenCalledTimes(1);
    const linterArgs = executeLinter.mock.calls[0]?.[1] ?? [];
    expect(linterArgs[0]).toBe("--no-globs");
    expect(linterArgs[1]).toBe("--");
    expect([...linterArgs.slice(2)].sort()).toEqual(["README.md", "docs/guide.md", "docs/new-page.md"].sort());
  });

  it("fails before linting when root or nested selection options drift", async () => {
    const executeLinter = vi.fn(async () => 0);
    await write(".markdownlint-cli2.jsonc", rootConfig({ globs: ["docs/**/*.md"] }));
    await expect(runWorktreeMarkdownlint({
      root,
      exec: makeGitExec(root),
      readText: (path) => readFile(path, "utf8"),
      executeLinter,
    })).rejects.toThrow("Root configuration must not define globs");
    expect(executeLinter).not.toHaveBeenCalled();

    await write(".markdownlint-cli2.jsonc", rootConfig());
    await write("docs/.markdownlint-cli2.jsonc", JSON.stringify({ ignores: ["generated/**"] }));
    await expect(runWorktreeMarkdownlint({
      root,
      exec: makeGitExec(root),
      readText: (path) => readFile(path, "utf8"),
      executeLinter,
    })).rejects.toThrow("Nested configuration must not define ignores");
    expect(executeLinter).not.toHaveBeenCalled();
  });
});

describe("Markdown lint composition", () => {
  it("runs markdownlint before descriptors and short-circuits failures", async () => {
    const calls: string[] = [];
    const success = await runMarkdownLintComposition(async (stage) => {
      calls.push(stage);
      return 0;
    });
    expect(success).toBe(0);
    expect(calls).toEqual(["lint:md:markdownlint", "lint:md:descriptors"]);

    calls.length = 0;
    const failure = await runMarkdownLintComposition(async (stage) => {
      calls.push(stage);
      return 1;
    });
    expect(failure).toBe(1);
    expect(calls).toEqual(["lint:md:markdownlint"]);
  });
});

describe("staged Markdown worktree alignment", () => {
  it.each([true, false])("compares the worktree with the inherited index (drift=%s)", async drift => {
    await gitExec("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "fixture"], { cwd: root });
    const indexFile = join(root, ".git", "checked-index");
    const options = { cwd: root, indexFile };
    await gitExec("git", ["read-tree", "HEAD"], options);
    const worktree = "# Guide\n\nWorktree content.\n";
    const other = "# Guide\n\nDifferent indexed content.\n";
    await write("docs/guide.md", drift ? worktree : other);
    await gitExec("git", ["add", "docs/guide.md"], { cwd: root });
    await write("docs/guide.md", drift ? other : worktree);
    await gitExec("git", ["add", "docs/guide.md"], options);
    await write("docs/guide.md", worktree);
    vi.stubEnv("GIT_INDEX_FILE", indexFile);
    const messages: string[] = [];

    const result = await enforceStagedMarkdownWorktreeAlignment(root, message => { messages.push(message); });
    expect(result).toBe(drift ? 1 : 0);
    if (drift) expect(messages.join("\n")).toContain("docs/guide.md");
    else expect(messages).toEqual([]);
  });

  it("fails closed when a staged Markdown path still differs in the worktree", async () => {
    await execFileAsync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "init"], {
      cwd: root,
    });
    await write("docs/guide.md", "# Guide\n\nStaged body.\n");
    await execFileAsync("git", ["add", "docs/guide.md"], { cwd: root });
    await write("docs/guide.md", "# Guide\n\nWorktree-only fix.\n");

    const lines: string[] = [];
    const previous = process.cwd();
    process.chdir(root);
    try {
      const exitCode = await enforceStagedMarkdownWorktreeAlignment(root, (message) => {
        lines.push(message);
      });
      expect(exitCode).toBe(1);
    } finally {
      process.chdir(previous);
    }
    expect(lines.join("\n")).toContain("docs/guide.md");
    expect(lines.join("\n")).toContain("lint:md:staged");
  });

  it("passes when staged Markdown paths match the worktree", async () => {
    await execFileAsync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "init"], {
      cwd: root,
    });
    await write("docs/guide.md", "# Guide\n\nAligned.\n");
    await execFileAsync("git", ["add", "docs/guide.md"], { cwd: root });

    const previous = process.cwd();
    process.chdir(root);
    try {
      await expect(enforceStagedMarkdownWorktreeAlignment(root)).resolves.toBe(0);
    } finally {
      process.chdir(previous);
    }
  });
});
