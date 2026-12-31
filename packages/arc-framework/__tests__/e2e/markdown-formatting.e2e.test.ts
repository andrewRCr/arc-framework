import { literalClaims } from "../helpers/claims-table.js";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const tsxLoader = import.meta.resolve("tsx");
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const formatTables = join(repositoryRoot, "packages/arc-framework/src/scripts/format-tables.ts");

let fixtureParent: string | undefined;

async function git(cwd: string, args: string[]): Promise<void> {
  await execFileAsync("git", args, { cwd });
}

async function writeFixtureFile(root: string, path: string, content: string): Promise<void> {
  const target = join(root, ...path.split("/"));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

async function writeAuthorityFixture(root: string): Promise<void> {
  await writeFixtureFile(root, "packages/arc-framework/arc/unclaimed.txt", "");
  await writeFixtureFile(root, "packages/arc-framework/init-recipe.json", JSON.stringify(literalClaims([])));
  await writeFixtureFile(root, ".arc/system/.internal/manifest.json", JSON.stringify({
    schema_version: 1,
    framework_version: "test",
    installed_at: "2026-07-20",
    install_config: { project_name: "Demo", pm_mode: "arc-in-git", tools: [] },
    files: {},
  }));
}

afterEach(async () => {
  if (fixtureParent !== undefined) await rm(fixtureParent, { recursive: true, force: true });
  fixtureParent = undefined;
});

describe("format:tables entry point", () => {
  it("formats an explicitly selected project inbox and its sibling", async () => {
    fixtureParent = await mkdtemp(join(tmpdir(), "arc-format-tables-inbox-e2e-"));
    await git(fixtureParent, ["init", "-q"]);
    await writeAuthorityFixture(fixtureParent);
    const inbox = ".arc/backlog/INBOX.PROJECT.md";
    const sibling = ".arc/backlog/notes.md";
    const original = "| A |\n| - |\n| 表 |\n";
    await writeFixtureFile(fixtureParent, inbox, original);
    await writeFixtureFile(fixtureParent, sibling, original);
    await git(fixtureParent, ["add", "--", inbox, sibling]);

    await execFileAsync(process.execPath, ["--import", tsxLoader, formatTables, inbox, sibling], {
      cwd: fixtureParent,
    });
    const formatted = "| A  |\n| -- |\n| 表 |\n";
    expect(await readFile(join(fixtureParent, inbox), "utf8")).toBe(formatted);
    expect(await readFile(join(fixtureParent, sibling), "utf8")).toBe(formatted);
  });

  it.each([
    { mode: "standard", innerWorktree: false },
    { mode: "separate", innerWorktree: false },
    { mode: "ancestor", innerWorktree: false },
    { mode: "standard", innerWorktree: true },
    { mode: "separate", innerWorktree: true },
    { mode: "ancestor", innerWorktree: true },
  ])("formats explicit embedded-repository files ($mode, inner=$innerWorktree)", async ({ mode, innerWorktree }) => {
    fixtureParent = await mkdtemp(join(tmpdir(), "arc-format-tables-nested-e2e-"));
    await git(fixtureParent, ["init", "-q"]);
    await writeAuthorityFixture(fixtureParent);
    await writeFixtureFile(fixtureParent, ".gitignore", "vendor/\n");
    const nestedPath = mode === "ancestor" ? "vendor/admin/tool" : "vendor/tool";
    const nested = join(fixtureParent, nestedPath);
    const adminPath = mode === "standard" ? `${nestedPath}/.git`
      : mode === "separate" ? `${nestedPath}/git-admin` : "vendor/admin";
    await mkdir(nested, { recursive: true });
    await git(fixtureParent, ["init", "-q", ...(mode === "standard" ? []
      : ["--separate-git-dir", join(fixtureParent, adminPath)]), nested]);
    if (innerWorktree) {
      await git(fixtureParent, ["init", "-q", "--separate-git-dir", join(fixtureParent, "inner-git"),
        join(fixtureParent, adminPath, "info")]);
    }
    const original = "| A |\n| - |\n| 表 |\n";
    const metadataFile = `${adminPath}/info/notes.md`;
    const worktreeFile = `${nestedPath}/table.md`;
    await writeFixtureFile(fixtureParent, metadataFile, original);
    await writeFixtureFile(fixtureParent, worktreeFile, original);
    await git(fixtureParent, ["check-ignore", worktreeFile]);

    const first = await execFileAsync(process.execPath, ["--import", tsxLoader, formatTables, worktreeFile, metadataFile], {
      cwd: fixtureParent, encoding: "utf8",
    });
    expect(first.stdout).toContain(`formatted ${worktreeFile} `);
    expect(first.stdout).toContain(`formatted ${metadataFile} `);
    expect(await readFile(join(fixtureParent, worktreeFile), "utf8")).toBe("| A  |\n| -- |\n| 表 |\n");
    expect(await readFile(join(fixtureParent, metadataFile), "utf8")).toBe("| A  |\n| -- |\n| 表 |\n");

    const retry = await execFileAsync(process.execPath, ["--import", tsxLoader, formatTables, worktreeFile, metadataFile], {
      cwd: fixtureParent, encoding: "utf8",
    });
    expect(retry.stdout).toBe(`unchanged ${worktreeFile}\nunchanged ${metadataFile}\n`);
  });

  it.each(["tracked", "ignored"])("formats a worktree beneath its Git directory (%s)", async mode => {
    fixtureParent = await mkdtemp(join(tmpdir(), "arc-format-tables-ancestor-e2e-"));
    const root = join(fixtureParent, "admin", "repo");
    await mkdir(root, { recursive: true });
    await git(fixtureParent, ["init", "-q", "--separate-git-dir", join(fixtureParent, "admin"), root]);
    await writeAuthorityFixture(root);
    await writeFixtureFile(root, "docs/table.md", "| A |\n| - |\n| 表 |\n");
    if (mode === "tracked") {
      await git(root, ["add", "--", "docs/table.md"]);
    } else {
      await writeFixtureFile(root, ".gitignore", "docs/table.md\n");
      await git(root, ["check-ignore", "docs/table.md"]);
    }

    const first = await execFileAsync(process.execPath, ["--import", tsxLoader, formatTables, "docs/table.md"], {
      cwd: root, encoding: "utf8",
    });
    expect(first.stdout).toMatch(/^formatted docs\/table\.md /u);
    expect(await readFile(join(root, "docs/table.md"), "utf8")).toBe("| A  |\n| -- |\n| 表 |\n");
    const retry = await execFileAsync(process.execPath, ["--import", tsxLoader, formatTables, "docs/table.md"], {
      cwd: root, encoding: "utf8",
    });
    expect(retry.stdout).toBe("unchanged docs/table.md\n");
  });

  it.each([
    { gitDirectory: ".git", innerWorktree: false },
    { gitDirectory: "git-admin", innerWorktree: false },
    { gitDirectory: ".git", innerWorktree: true },
    { gitDirectory: "git-admin", innerWorktree: true },
  ])("refuses Git administration files before any write ($gitDirectory, inner=$innerWorktree)", async ({ gitDirectory, innerWorktree }) => {
    fixtureParent = await mkdtemp(join(tmpdir(), "arc-format-tables-admin-e2e-"));
    await git(fixtureParent, ["init", "-q", ...(gitDirectory === ".git" ? [] : ["--separate-git-dir", gitDirectory])]);
    await writeAuthorityFixture(fixtureParent);
    const original = "| A |\n| - |\n| 表 |\n";
    const adminPath = `${gitDirectory}/info/notes.md`;
    if (innerWorktree) {
      await git(fixtureParent, ["init", "-q", "--separate-git-dir", join(fixtureParent, "inner-git"),
        join(fixtureParent, gitDirectory, "info")]);
    }
    await writeFixtureFile(fixtureParent, adminPath, original);
    await writeFixtureFile(fixtureParent, "docs/table.md", original);
    await writeFixtureFile(fixtureParent, ".gitignore", "docs/table.md\n");
    await git(fixtureParent, ["check-ignore", "docs/table.md"]);

    await expect(execFileAsync(process.execPath, ["--import", tsxLoader, formatTables, "docs/table.md", adminPath], {
      cwd: fixtureParent, encoding: "utf8",
    })).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("markdown.git-administration") });
    expect(await readFile(join(fixtureParent, adminPath), "utf8")).toBe(original);
    expect(await readFile(join(fixtureParent, "docs/table.md"), "utf8")).toBe(original);

    const retry = await execFileAsync(process.execPath, ["--import", tsxLoader, formatTables, "docs/table.md"], {
      cwd: fixtureParent, encoding: "utf8",
    });
    expect(retry.stdout).toMatch(/^formatted docs\/table\.md /u);
    expect(await readFile(join(fixtureParent, "docs/table.md"), "utf8")).toBe("| A  |\n| -- |\n| 表 |\n");
    expect(await readFile(join(fixtureParent, adminPath), "utf8")).toBe(original);
  });

  it.each(["tracked", "untracked", "ignored"])("atomically formats an explicit Markdown path and reports an idempotent retry (%s)", async mode => {
    fixtureParent = await mkdtemp(join(tmpdir(), "arc-format-tables-e2e-"));
    const primary = join(fixtureParent, "primary");
    const linked = join(fixtureParent, "linked");
    await mkdir(primary);
    await git(primary, ["init", "-q", "-b", "main"]);
    await git(primary, ["config", "user.email", "test@example.com"]);
    await git(primary, ["config", "user.name", "Test User"]);
    await writeAuthorityFixture(primary);
    await writeFixtureFile(primary, "docs/table.md", "| A |\n| - |\n| 表 |\n");
    await git(primary, ["add", "--all"]);
    await git(primary, ["commit", "-q", "-m", "fixture"]);
    await git(primary, ["worktree", "add", "-q", "-b", "linked-e2e", linked]);
    const nested = join(linked, "nested");
    await mkdir(nested);
    if (mode !== "tracked") await git(linked, ["rm", "--cached", "docs/table.md"]);
    if (mode === "ignored") {
      await writeFixtureFile(linked, ".gitignore", "docs/table.md\n");
      await git(linked, ["check-ignore", "docs/table.md"]);
    }

    const first = await execFileAsync(process.execPath, ["--import", tsxLoader, formatTables, "docs/table.md"], {
      cwd: nested,
      encoding: "utf8",
    });
    expect(first.stdout).toMatch(/^formatted docs\/table\.md \[\d+,\d+\)\n$/u);
    expect(await readFile(join(linked, "docs/table.md"), "utf8"))
      .toBe("| A  |\n| -- |\n| 表 |\n");

    const second = await execFileAsync(process.execPath, ["--import", tsxLoader, formatTables, "docs/table.md"], {
      cwd: nested,
      encoding: "utf8",
    });
    expect(second.stdout).toBe("unchanged docs/table.md\n");
  });
});
