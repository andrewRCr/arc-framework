/**
 * Init and join command E2E tests.
 *
 * Exercises `arc init` (fresh install, existing installation detection) and
 * `arc join` (role selection, tool selection, non-interactive mode), verifying
 * file output, manifest integrity, pristine copies, PM mode conditionals,
 * team mode, markdown linting, and error paths.
 */

import { execFile } from "node:child_process";
import { execFileWithTimeLimit } from "../helpers/exec-file-with-time-limit.js";
import { execaWithTimeLimit } from "../helpers/execa-with-time-limit.js";
import { expectedRejection, rethrowTestTimeLimit } from "../helpers/expected-rejection.js";
import { readFile, access, writeFile, mkdir, symlink } from "node:fs/promises";
import { join, resolve, dirname, delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { assertEditorDocumentsProvisioned } from "./editor-document-helpers.js";
import { runArc, createTempRepo, cleanupTempDir, git } from "./helpers.js";
import { CLI_PATH } from "../helpers/cli-spawn.js";
import { timeLimit } from "../helpers/time-limit.js";
import { expectPersonalFileSet } from "./personal-file-set.js";

const execFileAsync = promisify(execFile);

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Repo root — two levels up from __tests__/e2e/. */
const REPO_ROOT = resolve(__dirname, "../../../..");

/** Local markdownlint-cli2 binary. */
const MARKDOWNLINT_BIN = join(REPO_ROOT, "node_modules/.bin/markdownlint-cli2");

/**
 * Build a markdownlint config for linting installed .arc/ files.
 * Uses the same rules as the repo's config (templates are authored to pass it),
 * scoped to .arc/ and excluding .pristine/ and user/.
 */
function buildLintConfig(): string {
  return JSON.stringify({
    config: {
      default: true,
      MD007: { indent: 4 },
      MD013: { line_length: 120, code_blocks: false, tables: false },
      MD024: { siblings_only: true },
      MD025: false, MD029: false, MD033: false,
      MD036: false, MD040: false, MD041: false,
    },
    globs: [".arc/**/*.md"],
    ignores: [".arc/system/.internal/**", ".arc/user/**"],
  });
}

/** Check whether a path exists. */
async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

describe("init", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await createTempRepo();
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("fresh init with defaults creates .arc/ directory, valid manifest, and pristine store", async () => {
    const result = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);

    expect(result.exitCode).toBe(0);

    await assertEditorDocumentsProvisioned(tmpDir);

    // .arc/ directory exists
    expect(await pathExists(join(tmpDir, ".arc"))).toBe(true);

    // Manifest exists and is valid JSON
    const internalDir = join(tmpDir, ".arc", "system", ".internal");
    const manifestRaw = await readFile(join(internalDir, "manifest.json"), "utf-8");
    const manifest = JSON.parse(manifestRaw) as {
      framework_version: string;
      installed_at: string;
      install_config: {
        project_name: string;
        pm_mode: string;
        tools: string[];
        team_mode: boolean;
      };
      files: Record<string, unknown>;
    };

    expect(manifest.framework_version).toBeTruthy();
    expect(manifest.installed_at).toBeTruthy();
    expect(manifest.install_config.project_name).toBe("test-project");
    expect(manifest.install_config.pm_mode).toBe("none");
    expect(manifest.install_config.tools).toEqual([]);
    expect(manifest.install_config.team_mode).toBe(false);
    expect(manifest.install_config).not.toHaveProperty("repo_root");
    expect(Object.keys(manifest.files).length).toBeGreaterThan(0);

    // pristine.json exists and has entries
    const pristineRaw = await readFile(join(internalDir, "pristine.json"), "utf-8");
    const pristineStore = JSON.parse(pristineRaw) as Record<string, string>;
    expect(Object.keys(pristineStore).length).toBeGreaterThan(0);

    expect(await pathExists(join(tmpDir, ".arc/reference/templates/arc/design-unit/template-pull-request.md"))).toBe(false);
    const formatMethod = "system/methods/pull-request-format.md";
    expect(await pathExists(join(tmpDir, ".arc", formatMethod))).toBe(true);
    expect(manifest.files[formatMethod]).toMatchObject({ classification: "Configurable" });
    expect(pristineStore[formatMethod]).toBe(await readFile(join(tmpDir, ".arc", formatMethod), "utf8"));

    // Key files exist
    expect(await pathExists(join(tmpDir, ".arc", "system", "arc-config.yml"))).toBe(true);
    expect(await pathExists(join(tmpDir, ".arc", "system", "arc-checks.yml"))).toBe(false);
    expect(await pathExists(join(tmpDir, ".arc", "system", "rules", "DEV-RULES.ARC.md"))).toBe(true);
    expect(await pathExists(join(tmpDir, ".arc", "reference", "templates", "arc", "design-unit", "template-draft.md"))).toBe(true);

    const taskTemplatePath = join(
      tmpDir,
      ".arc",
      "reference",
      "templates",
      "arc",
      "design-unit",
      "template-tasks.md",
    );
    expect(await pathExists(taskTemplatePath)).toBe(true);

    const taskTemplate = await readFile(taskTemplatePath, "utf-8");
    const linkedTargets = [...taskTemplate.matchAll(/^\[(?:generate-tasks|task-list-formatting)\]:\s+(.+)$/gm)]
      .map((match) => resolve(dirname(taskTemplatePath), match[1]!));
    expect(linkedTargets).toHaveLength(2);
    for (const target of linkedTargets) {
      expect(await pathExists(target), target).toBe(true);
    }

    const decomposeWorkflow = await readFile(
      join(tmpDir, ".arc", "system", "workflows", "arc", "design-unit-lifecycle", "decompose-design-unit.md"),
      "utf-8",
    );
    const authoringIndex = decomposeWorkflow.indexOf("## 4. Author every reported destination");
    const interlockIndexes = [...decomposeWorkflow.matchAll(/`workflow-interlock`/g)]
      .map((match) => match.index);
    const finishPreviewIndex = decomposeWorkflow.indexOf("arc decompose <origin> --finish\n");
    const discardPreviewIndex = decomposeWorkflow.indexOf("arc decompose <origin> --discard` previews");
    const revisionPreviewIndex = decomposeWorkflow.indexOf("`arc decompose <origin> --revise <revised-map>`");
    const discardApplyIndex = decomposeWorkflow.indexOf("arc decompose <origin> --discard --apply <applyAuthority>");
    const revisionApplyIndex = decomposeWorkflow.indexOf("arc decompose <origin> --revise <revised-map> --apply <applyAuthority>");
    const finishApplyIndex = decomposeWorkflow.indexOf("arc decompose <origin> --finish --apply <applyAuthority>");
    expect(interlockIndexes).toHaveLength(2);
    expect(authoringIndex).toBeGreaterThanOrEqual(0);
    expect(finishPreviewIndex).toBeGreaterThan(authoringIndex);
    expect(interlockIndexes[0]).toBeGreaterThan(finishPreviewIndex);
    expect(discardPreviewIndex).toBeGreaterThan(interlockIndexes[0]!);
    expect(revisionPreviewIndex).toBeGreaterThan(interlockIndexes[0]!);
    expect(interlockIndexes[1]).toBeGreaterThan(discardPreviewIndex);
    expect(interlockIndexes[1]).toBeGreaterThan(revisionPreviewIndex);
    expect(discardApplyIndex).toBeGreaterThan(interlockIndexes[1]!);
    expect(revisionApplyIndex).toBeGreaterThan(interlockIndexes[1]!);
    expect(finishApplyIndex).toBeGreaterThan(discardApplyIndex);
    expect(finishApplyIndex).toBeGreaterThan(revisionApplyIndex);
    expect(decomposeWorkflow).not.toContain("--advance-base");
    expect(decomposeWorkflow).not.toMatch(/## \d+\. Release through/u);
    expect(decomposeWorkflow).not.toMatch(/\b(?:planning-lane|arc-cleared)\b/);
  });

  it.each(["valid", "broken"])("fresh init gates a staged Markdown commit with a %s link", async link => {
    const initialized = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(initialized.exitCode, initialized.stdout + initialized.stderr).toBe(0);

    const binDir = join(tmpDir, "node_modules/.bin");
    await mkdir(binDir, { recursive: true });
    await symlink(CLI_PATH, join(binDir, "arc"));
    await writeFile(join(tmpDir, "target.txt"), "present\n");
    const target = link === "valid" ? "target.txt" : "missing.txt";
    await writeFile(join(tmpDir, "README.md"), `# Project\n\n[Target](${target})\n`);
    await git(tmpDir, ["add", "README.md", "target.txt"]);
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: [binDir, process.env.PATH].join(delimiter), NO_COLOR: "1" };
    delete env.FORCE_COLOR;
    const committed = execFileWithTimeLimit("git", ["commit", "-m", "docs(readme): add project link", "-m",
      "Context: standalone (documentation)"], { cwd: tmpDir, env, timeout: timeLimit("derived43790ms") });

    if (link === "broken") {
      expect(await expectedRejection(committed)).toMatchObject({
        code: 1, stderr: expect.stringContaining("broken link -> missing.txt"),
      });
      expect(await git(tmpDir, ["diff", "--cached", "--name-only"])).toBe("README.md\ntarget.txt");
    } else {
      await committed;
      expect(await git(tmpDir, ["show", "HEAD:README.md"])).toBe("# Project\n\n[Target](target.txt)");
      expect(await git(tmpDir, ["diff", "--cached", "--name-only"])).toBe("");
    }
  }, timeLimit("derived65685ms"));

  it("init with --pm-mode arc-in-git records the mode", async () => {
    const result = await runArc(
      ["init", "--yes", "--name", "test-project", "--pm-mode", "arc-in-git"],
      tmpDir,
    );

    expect(result.exitCode).toBe(0);

    for (const root of ["active", "backlog", "completed"]) {
      expect(await pathExists(join(tmpDir, ".arc", root)), root).toBe(false);
    }

    await expectPersonalFileSet(tmpDir, "test-user");
    expect(await pathExists(join(tmpDir, ".arc", "user", "test-user", "INBOX.PROJECT.md"))).toBe(false);

    // Config reflects pm.mode
    const configContent = await readFile(join(tmpDir, ".arc", "system", "arc-config.yml"), "utf-8");
    expect(configContent).toContain("pm.mode: arc-in-git");
  });

  it("init --yes installs per-file methods directories", async () => {
    const result = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(result.exitCode).toBe(0);

    const methodNames = [
      "assess-boundary-fit", "assess-design-proportionality", "assess-draft-readiness",
      "assess-evidence-applicability", "adversarial-review",
      "route-discovered-work", "classify-review-risk", "classify-design-unit", "commit-footer", "commit-format",
      "code-review-standard",
      "implementation-audit", "review-chunking", "code-review-author", "design-audit",
      "disposition-report",
      "issue-triage", "resolve-plan-segmentation", "resolve-planning-depth",
      "review-model", "planning-review", "code-review", "verification-review", "review-response", "review-triage",
      "session-state", "source-grounding", "spec-review", "task-audit", "test-sequencing", "testing-standards", "validate-criteria",
    ];

    for (const name of methodNames) {
      expect(
        await pathExists(join(tmpDir, ".arc/system/methods", `${name}.md`)),
        `system/methods/${name}.md`,
      ).toBe(true);
    }

    expect(
      await pathExists(join(tmpDir, ".arc/system/methods/README.md")),
    ).toBe(true);
    expect(
      await pathExists(join(tmpDir, ".arc/system/extensions")),
    ).toBe(false);

    // Legacy aggregates must not ship from a fresh install.
    expect(
      await pathExists(join(tmpDir, ".arc/system/methods/arc-methods.md")),
    ).toBe(false);
    expect(
      await pathExists(join(tmpDir, ".arc/system/extensions/arc-extensions.md")),
    ).toBe(false);

    // Every installed method is registered with its expected classification.
    const manifestRaw = await readFile(
      join(tmpDir, ".arc/system/.internal/manifest.json"),
      "utf-8",
    );
    const manifest = JSON.parse(manifestRaw) as {
      files: Record<string, { classification: string }>;
    };
    for (const name of methodNames) {
      const key = `system/methods/${name}.md`;
      expect(manifest.files[key], `manifest[${key}]`).toBeDefined();
      expect(manifest.files[key]!.classification).toBe("Configurable");
    }
    expect(manifest.files["system/methods/README.md"]!.classification).toBe(
      "Framework",
    );
    expect(Object.keys(manifest.files).some((path) => path.startsWith("system/extensions/"))).toBe(false);
  });

  it("init with --team sets team mode in arc-config.yml", async () => {
    const result = await runArc(
      ["init", "--yes", "--name", "test-project", "--team"],
      tmpDir,
    );

    expect(result.exitCode).toBe(0);

    const configContent = await readFile(join(tmpDir, ".arc", "system", "arc-config.yml"), "utf-8");
    expect(configContent).toContain("team.mode: true");
  });

  it("installed markdown passes linting", async () => {
    const initResult = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(initResult.exitCode).toBe(0);

    // Write a markdownlint config in the temp dir with the same rules as the repo
    // (templates are authored to pass this config), scoped to .arc/ only.
    await writeFile(join(tmpDir, ".markdownlint-cli2.jsonc"), buildLintConfig());

    try {
      await execaWithTimeLimit(MARKDOWNLINT_BIN, [], { cwd: tmpDir, timeout: timeLimit("derived43790ms") });
    } catch (err: unknown) {
      rethrowTestTimeLimit(err);
      const e = err as { stdout?: string; stderr?: string; exitCode?: number; code?: string };
      const output = (e.stdout ?? "") + (e.stderr ?? "");
      expect.fail(`Markdown linting failed (exit ${e.exitCode ?? e.code ?? "?"}) on installed .arc/ files:\n${output}`);
    }
  });

  it("second init in same directory errors with guidance", async () => {
    // First init — fresh mode
    const first = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(first.exitCode).toBe(0);

    // Second init — should detect existing installation and error
    const second = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(second.exitCode).toBe(1);

    // Error message suggests alternatives
    const output = second.stdout + second.stderr;
    expect(output).toContain("already installed");
    expect(output).toContain("arc join");
    expect(output).toContain("arc update");
  });

  it("concurrent init invocations converge on one valid installation", async () => {
    const args = ["init", "--yes", "--name", "test-project"];
    const results = await Promise.all([runArc(args, tmpDir), runArc(args, tmpDir)]);

    expect(results.filter((result) => result.exitCode === 0)).toHaveLength(1);
    for (const result of results.filter((candidate) => candidate.exitCode !== 0)) {
      const output = result.stdout + result.stderr;
      expect(output.includes("already installed") || output.includes("in progress")).toBe(true);
    }

    const internalDir = join(tmpDir, ".arc", "system", ".internal");
    const manifest = JSON.parse(
      await readFile(join(internalDir, "manifest.json"), "utf8"),
    ) as { install_config: { project_name: string }; files: Record<string, unknown> };
    const pristine = JSON.parse(
      await readFile(join(internalDir, "pristine.json"), "utf8"),
    ) as Record<string, string>;
    expect(manifest.install_config.project_name).toBe("test-project");
    expect(Object.keys(manifest.files).length).toBeGreaterThan(0);
    expect(Object.keys(pristine).length).toBeGreaterThan(0);
  });

  it("arc update before init exits non-zero with user-facing message", async () => {
    const result = await runArc(["update"], tmpDir);

    expect(result.exitCode).not.toBe(0);
    const output = result.stdout + result.stderr;
    expect(output).toContain("Not inside an ARC project");
  });

  it("arc health before init exits non-zero with user-facing message", async () => {
    const result = await runArc(["health"], tmpDir);

    expect(result.exitCode).not.toBe(0);
    const output = result.stdout + result.stderr;
    expect(output).toContain("Not inside an ARC project");
  });
});

// --- arc join ---

describe("arc join", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await createTempRepo("arc-join-e2e-");
    // Fresh init first
    const init = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(init.exitCode).toBe(0);
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("restores editor documents when joining a fresh clone", async () => {
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "-m", "initialized project"]);
    const clone = `${tmpDir}-join-clone`;
    try {
      await git(tmpDir, ["clone", "--local", tmpDir, clone]);
      // Joining writes the person's records to the store as commits, which take the clone's author identity.
      await git(clone, ["config", "user.name", "Test User"]);
      await git(clone, ["config", "user.email", "test@test.com"]);
      const result = await runArc(["join", "--yes", "--identity", "test-user"], clone);
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      await assertEditorDocumentsProvisioned(clone);
    } finally { await cleanupTempDir(clone); }
  });

  it("arc join --contributor --yes sets role=contributor", async () => {
    const result = await runArc(["join", "--contributor", "--yes"], tmpDir);
    expect(result.exitCode).toBe(0);

    const { stdout } = await execFileAsync("git", ["config", "arc.role"], { cwd: tmpDir });
    expect(stdout.trim()).toBe("contributor");
  });

  it("arc join --yes --tools claude,cursor sets role=maintainer with tools", async () => {
    const result = await runArc(["join", "--yes", "--tools", "claude,cursor"], tmpDir);
    expect(result.exitCode).toBe(0);

    const { stdout } = await execFileAsync("git", ["config", "arc.role"], { cwd: tmpDir });
    expect(stdout.trim()).toBe("maintainer");

    // Skills installed for both tools
    const claudeSkillExists = await access(
      join(tmpDir, ".claude/skills/arc-session/SKILL.md"),
    ).then(() => true).catch(() => false);
    expect(claudeSkillExists).toBe(true);
  });

  it("arc join --contributor --yes --tools claude combines role and tools", async () => {
    const result = await runArc(["join", "--contributor", "--yes", "--tools", "claude"], tmpDir);
    expect(result.exitCode).toBe(0);

    const { stdout: role } = await execFileAsync("git", ["config", "arc.role"], { cwd: tmpDir });
    expect(role.trim()).toBe("contributor");

    const claudeSkillExists = await access(
      join(tmpDir, ".claude/skills/arc-session/SKILL.md"),
    ).then(() => true).catch(() => false);
    expect(claudeSkillExists).toBe(true);
  });

  it("arc join without existing installation fails with guidance", async () => {
    const emptyDir = await createTempRepo("arc-join-empty-");
    try {
      const result = await runArc(["join", "--yes"], emptyDir);
      expect(result.exitCode).toBe(1);

      const output = result.stdout + result.stderr;
      expect(output).toContain("Not inside an ARC project");
    } finally {
      await cleanupTempDir(emptyDir);
    }
  });
});

describe("arc init --yes identity error", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await createTempRepo("arc-init-no-identity-");
    // Unset user.name so identity resolution has nothing to fall back on
    await execFileAsync("git", ["config", "--unset", "user.name"], { cwd: tmpDir }).catch(() => {});
    await execFileAsync("git", ["config", "--unset", "arc.identity"], { cwd: tmpDir }).catch(() => {});
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("errors with clear message when --yes cannot resolve identity", async () => {
    // GIT_AUTHOR_NAME/GIT_COMMITTER_NAME could still provide user.name via
    // global config — override the entire git env to ensure no identity
    const result = await runArc(["init", "--yes"], tmpDir, {
      env: { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" },
    });
    expect(result.exitCode).toBe(1);

    const output = result.stdout + result.stderr;
    expect(output).toContain("IDENTITY_MISSING");
    expect(output).toContain("non-interactive");
  });
});
