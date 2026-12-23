/**
 * Integration tests for the init command.
 *
 * Runs `runInit` against a real temporary git repo with the real recipe and
 * template files. Verifies the full pipeline: file rendering, pristine copies,
 * manifest integrity, git integration, and post-init messaging.
 *
 * Includes existing-installation detection and join integration tests.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";

import {
  createTempRepo,
  cleanupTempDir,
  makeIOContext,
  DEFAULT_PROMPTS,
  listFiles,
  sha256,
  readFile,
  join,
  dirname,
  rm,
  fileExists,
  execFileAsync,
  readManifestFile,
  readPristineStore,
  manifestPath,
} from "../helpers/integration.js";
import { loadRecipe, getArcTemplatePath, getInternalTemplatePath, resolvePackagedInstall } from "../helpers/init-temp-repo.js";
import { runInit, buildPostInitMessage } from "../../src/commands/init.js";
import type { InitResult } from "../../src/commands/init.js";
import type { Recipe } from "../../src/lib/types.js";
import { needsRendering } from "../../src/lib/classification.js";
import { toForwardSlash } from "../../src/lib/fs.js";
import { deriveInstallConfigurations } from "../../src/lib/install-check/configurations.js";
import { renderInstallConfiguration } from "../../src/lib/install-check/closure.js";
import { loadRecipeFile } from "../../src/lib/template/recipe.js";
import { claimedSkillNames } from "../../src/lib/template/claims-resolution.js";
import { listPackageFiles } from "../../src/lib/template/package-listing.js";
import { UserFacingError } from "../../src/lib/errors.js";
import { getFrameworkVersion } from "../../src/lib/version.js";
import { openPersonalIdentityStore } from "../../src/lib/personal-identity-setup.js";
import { personalReference } from "../helpers/store/personal-fixture.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { timeLimit } from "../helpers/time-limit.js";

// Init and join seed each identity's working memory and inbox as store records.
const PERSONAL_SEEDS = [["personal/working-memory", "WORKING-MEMORY.md"], ["personal/inbox", "INBOX.USER.md"]] as const;
async function seededPersonal(cwd: string, io: ReturnType<typeof makeIOContext>, identity: string,
  kind: (typeof PERSONAL_SEEDS)[number][0]): Promise<string> {
  const store = openPersonalIdentityStore(cwd, io.exec, identity);
  return lifecycleSuccess(await store.read({ reference: personalReference(kind, undefined, identity) })).content;
}

// --- Test Setup ---

// each test copies what its hook made into a variable of its own: a test cut at its time limit runs on beside the
// next one, and by then the block's variable names the next test's folder
let createdTempDir: string;
let createdArcDir: string;
let createdResult: InitResult;
let createdRecipe: Recipe;

const templateDir = getArcTemplatePath();
const internalTemplateDir = getInternalTemplatePath();
const prompts = { ...DEFAULT_PROMPTS, project_name: "Integration Test Project" };
const externalSetup = "system/workflows/arc/initial-setup/03_configure-external-integration.md";

describe("init integration (fresh mode, pm.mode=none, tools=[claude])", () => {
  beforeEach(async () => {
    createdTempDir = await createTempRepo("arc-init-test-");
    createdArcDir = join(createdTempDir, ".arc");

    createdRecipe = await loadRecipe();
    const io = makeIOContext(createdTempDir);

    const initResult = await runInit({
      cwd: createdTempDir,
      io,
      templateDir,
      internalTemplateDir,
      recipe: createdRecipe,
      prompts,
      identityResult: "test-user",
    });

    expect(initResult).not.toBeNull();
    createdResult = initResult!;
  });

  afterEach(async () => {
    await cleanupTempDir(createdTempDir);
  });

  // --- Directory Structure ---

  it("does not create .arc/active/ at init — per-WU status files are created lazily at activation", async () => {
    const arcDir = createdArcDir;
    try {
      await stat(join(arcDir, "active"));
      expect.fail(".arc/active/ should not exist after a clean init — created lazily at first work unit activation");
    } catch (err: unknown) {
      expect((err as NodeJS.ErrnoException).code).toBe("ENOENT");
    }
  });

  it("creates .arc/ directory with expected subdirectories", async () => {
    const arcDir = createdArcDir;
    const arcStat = await stat(arcDir);
    expect(arcStat.isDirectory()).toBe(true);

    const expectedDirs = [
      "reference",
      "system/rules",
      "reference/strategies",
      "reference/strategies/arc",
      "reference/templates",
      "system",
      "reference/agent-briefs",
      "system/.internal/githooks",
      "system/.internal/scripts",
      "system/.internal/skills",
      "system/workflows",
      "system/workflows/arc",
    ];

    for (const dir of expectedDirs) {
      const dirStat = await stat(join(arcDir, dir));
      expect(dirStat.isDirectory(), `expected directory: .arc/${dir}`).toBe(
        true,
      );
    }
  });

  // --- File Contents ---

  it("renders init-time tokens in output files", async () => {
    const arcDir = createdArcDir;
    const briefing = await readFile(
      join(arcDir, "reference/agent-briefs/AGENT-BRIEF.PROJECT.md"),
      "utf-8",
    );
    expect(briefing).toContain("Integration Test Project");
  });

  it("installs literal transformed outputs beneath the supplied root, independent of ambient cwd", async () => {
    const arcDir = createdArcDir;
    const result = createdResult;
    const tempDir = createdTempDir;
    expect(tempDir).not.toBe(process.cwd());
    expect(result.filesWritten).toContain("reference/agent-briefs/AGENT-BRIEF.PROJECT.md");
    expect(result.filesWritten).toContain("system/rules/DEV-RULES.ARC.md");
    expect(result.filesWritten).not.toContain("reference/agent-briefs/AGENT-BRIEF.PROJECT.template.md");
    expect((await stat(join(arcDir, "reference/agent-briefs/AGENT-BRIEF.PROJECT.md"))).isFile()).toBe(true);
    expect((await stat(join(arcDir, "system/rules/DEV-RULES.ARC.md"))).isFile()).toBe(true);
    await expect(stat(join(arcDir, "reference/agent-briefs/AGENT-BRIEF.PROJECT.template.md")))
      .rejects.toMatchObject({ code: "ENOENT" });
  });

  it("leaves no init-time token residuals in rendered files", async () => {
    const arcDir = createdArcDir;
    const files = await listFiles(arcDir, { skipInternal: false });
    // Only check rendered files — non-template files may legitimately reference
    // token syntax in documentation examples (e.g., agent/README.md explains
    // `{{PROJECT_NAME}}`). Rendered files are those whose source had a .template
    // suffix, plus arc-config.yml (programmatic render path).
    const mdFiles = files.filter(
      (f) => f.endsWith(".md") && !f.startsWith("system/.internal/"),
    );
    // Identify which output files came from .template sources
    const { installed } = await resolvePackagedInstall(prompts);
    const templateOutputs = new Set<string>(installed.filter(({ templatePath }) => needsRendering(templatePath))
      .map(({ outputPath }) => outputPath));

    for (const file of mdFiles) {
      if (!templateOutputs.has(file)) continue;
      const content = await readFile(join(arcDir, file), "utf-8");
      expect(
        content,
        `{{PROJECT_NAME}} residual in .arc/${file}`,
      ).not.toContain("{{PROJECT_NAME}}");
    }
  });

  it("leaves no unresolved conditional markers in rendered files", async () => {
    const arcDir = createdArcDir;
    const files = await listFiles(arcDir, { skipInternal: false });
    const mdFiles = files.filter(
      (f) => f.endsWith(".md") && !f.startsWith("system/.internal/"),
    );

    const arcIfLine = /^\s*<!--\s*arc:if\b/m;
    const arcEndifLine = /^\s*<!--\s*arc:endif\s*-->\s*$/m;

    for (const file of mdFiles) {
      const content = await readFile(join(arcDir, file), "utf-8");
      expect(
        content,
        `arc:if residual in .arc/${file}`,
      ).not.toMatch(arcIfLine);
      expect(
        content,
        `arc:endif residual in .arc/${file}`,
      ).not.toMatch(arcEndifLine);
    }
  });

  // --- Git Integration ---

  it("configures .gitignore with internal storage and user entries", async () => {
    const tempDir = createdTempDir;
    const gitignore = await readFile(join(tempDir, ".gitignore"), "utf-8");
    expect(gitignore).toContain(".arc/system/.internal/pristine.json");
    expect(gitignore).toContain(".arc/user/*/");
  });

  it("sets git config for hooks path", async () => {
    const tempDir = createdTempDir;
    const { stdout } = await execFileAsync(
      "git",
      ["config", "core.hooksPath"],
      { cwd: tempDir },
    );
    expect(stdout.trim()).toBe(".arc/system/.internal/githooks");
  });

  it("stores identity in git config", async () => {
    const tempDir = createdTempDir;
    const { stdout } = await execFileAsync(
      "git",
      ["config", "arc.identity"],
      { cwd: tempDir },
    );
    expect(stdout.trim()).toBe("test-user");
  });

  // --- User Directory ---

  it("seeds the personal inbox and working memory from their templates", async () => {
    const tempDir = createdTempDir;
    const io = makeIOContext(tempDir);
    for (const [kind, filename] of PERSONAL_SEEDS) {
      const template = await readFile(join(internalTemplateDir, "user", filename));
      const seeded = await seededPersonal(tempDir, io, "test-user", kind);
      const content = seeded.replace(/^_Id:_ `[0-9a-f]+`\n/gmu, "");
      expect(Buffer.from(content, "utf-8").equals(template), `${filename} differs from its internal template`)
        .toBe(true);
    }
  });

  it("does not seed a project inbox in the identity directory", async () => {
    const arcDir = createdArcDir;
    await expect(stat(join(arcDir, "user/test-user/INBOX.PROJECT.md"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  // --- Manifest ---

  it("writes manifest with correct structure", async () => {
    const tempDir = createdTempDir;
    const manifest = await readManifestFile(tempDir);

    expect(manifest.framework_version).toBe(getFrameworkVersion());
    expect(manifest.install_config).toEqual({
      project_name: "Integration Test Project",
      pm_mode: "none",
      tools: ["claude"],
      team_mode: false,
    });
    expect(manifest.install_config).not.toHaveProperty("repo_root");
    expect(Object.keys(manifest.files).length).toBeGreaterThan(0);
  });

  it("manifest file inventory matches files on disk", async () => {
    const arcDir = createdArcDir;
    const tempDir = createdTempDir;
    const manifest = await readManifestFile(tempDir);

    const manifestPaths = Object.keys(manifest.files).sort();
    const diskFiles = await listFiles(arcDir);

    expect(diskFiles).toEqual(manifestPaths);
  });

  it("pristine hashes match rendered file content", async () => {
    const arcDir = createdArcDir;
    const tempDir = createdTempDir;
    const manifest = await readManifestFile(tempDir);

    for (const [filePath, entry] of Object.entries(manifest.files)) {
      const content = await readFile(join(arcDir, filePath), "utf-8");
      const actualHash = sha256(content);
      expect(
        actualHash,
        `hash mismatch for .arc/${filePath}`,
      ).toBe(entry.pristine_hash);
    }
  });

  // --- Specific File Presence ---

  it("resolves the pull-request method links in an installed core corpus", async () => {
    const arcDir = createdArcDir;
    const method = await readFile(join(arcDir, "system/methods/pull-request-format.md"), "utf8");
    const targets = [...method.matchAll(/^\[[^\]]+\]:\s+([^#\s]+)/gmu)].map((match) => match[1]!);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      const installed = join(arcDir, "system/methods", target);
      await expect(readFile(installed, "utf8")).resolves.not.toBe("");
    }
  });

  it(
    "registers all per-file methods in the manifest",
    async () => {
      const tempDir = createdTempDir;
      const manifest = await readManifestFile(tempDir);

      const methodNames = [
        "assess-boundary-fit", "assess-design-proportionality", "assess-draft-readiness",
        "assess-evidence-applicability", "adversarial-review",
        "route-discovered-work", "classify-review-risk", "classify-design-unit", "commit-footer", "commit-format", "pull-request-format",
        "code-review-standard", "implementation-audit", "review-chunking", "code-review-author",
        "design-audit", "disposition-report",
        "issue-triage", "resolve-plan-segmentation", "resolve-planning-depth",
        "review-model", "planning-review", "code-review", "verification-review", "review-response", "review-triage",
        "session-state", "read-load-set", "assess-start-readiness", "discover-next-work", "assess-parallel-fit", "source-grounding", "spec-review", "task-audit", "test-sequencing", "testing-standards",
        "validate-criteria",
      ];

      for (const name of methodNames) {
        const key = `system/methods/${name}.md`;
        const entry = manifest.files[key];
        expect(entry, `manifest missing ${key}`).toBeDefined();
        expect(entry!.classification, `${key} classification`).toBe("Configurable");
      }

      // READMEs fall through to Framework — not adopter-customizable
      const methodsReadme = manifest.files["system/methods/README.md"];
      expect(methodsReadme).toBeDefined();
      expect(methodsReadme!.classification).toBe("Framework");

    },
  );

  // Windows keeps no POSIX execute bit.
  it.skipIf(process.platform === "win32")("sets executable permissions on hooks and scripts", async () => {
    const arcDir = createdArcDir;
    const executableFiles = [
      "system/.internal/githooks/pre-commit",
      "system/.internal/githooks/commit-msg",
      "system/.internal/githooks/pre-push",
      "system/.internal/scripts/validate-config.sh",
      "system/.internal/scripts/verify-integrity.sh",
      "system/.internal/scripts/arc-lib.sh",
    ];
    for (const relPath of executableFiles) {
      const s = await stat(join(arcDir, relPath));
      // Check owner-execute bit (0o100)
      expect(s.mode & 0o100, `${relPath} should be executable`).toBeTruthy();
    }

    const hooksReadme = await stat(join(arcDir, "system/.internal/githooks/README.md"));
    expect(hooksReadme.mode & 0o100, "githooks README should not be executable").toBeFalsy();
  });

  it("installs a commit-msg hook accepted by the integrity verifier", async () => {
    const arcDir = createdArcDir;
    const tempDir = createdTempDir;
    const verifier = join(arcDir, "system/.internal/scripts/verify-integrity.sh");

    let exitCode = 0;
    const stdout = await execFileAsync("bash", [verifier], { cwd: tempDir })
      .then((result) => result.stdout)
      .catch((cause: unknown) => {
        const failure = cause as { stdout?: unknown; code?: unknown };
        if (typeof failure.stdout !== "string" || typeof failure.code !== "number") throw cause;
        exitCode = failure.code;
        return failure.stdout;
      });

    expect(exitCode).toBe(0);
    expect(stdout).not.toMatch(/^(?:ERROR|WARN) /m);
    expect(stdout).toContain("Integrity check: all clear");
    expect(stdout).toContain("commit-msg hook: exists and executable");
    const hookSection = stdout.match(/--- Hook Status ---([\s\S]*?)--- Strategy Index ---/)?.[1];
    expect(hookSection).toBeDefined();
    expect(hookSection).not.toMatch(/^(?:ERROR|WARN).*commit-msg/m);
  }, timeLimit("interim15s"));

  // --- Pristine Store ---

  it("pristine store includes Framework and Configurable files", async () => {
    const tempDir = createdTempDir;
    const store = await readPristineStore(tempDir);

    expect(store["README.md"]).toBeDefined();
    expect(store["system/arc-config.yml"]).toBeDefined();
  });

  it("pristine store excludes Scaffolded files", async () => {
    const tempDir = createdTempDir;
    const store = await readPristineStore(tempDir);

    expect(store["reference/PROJECT-PRD.md"]).toBeUndefined();
  });

  it("pristine store content matches .arc/ files exactly", async () => {
    const arcDir = createdArcDir;
    const tempDir = createdTempDir;
    const store = await readPristineStore(tempDir);
    const checkPaths = [
      "README.md",
      "system/arc-config.yml",
      "reference/agent-briefs/AGENT-BRIEF.ARC.md",
    ];

    for (const filePath of checkPaths) {
      const arcContent = await readFile(join(arcDir, filePath), "utf-8");
      expect(
        arcContent,
        `pristine mismatch for ${filePath}`,
      ).toBe(store[filePath]);
    }
  });

  // --- arc-config.yml ---

  it("writes arc-config.yml with selected pm.mode", async () => {
    const arcDir = createdArcDir;
    const config = await readFile(
      join(arcDir, "system/arc-config.yml"),
      "utf-8",
    );
    expect(config).toContain("pm.mode: none");
    expect(config).toContain("changeset.advisory_threshold_lines: 0");
    expect(config).toContain("changeset.advisory_threshold_files: 0");
    expect(config).not.toContain("review.chunking_threshold_lines");
    expect(config).not.toContain("review.chunking_threshold_files");
  });

  it("writes arc-config.yml with solo team mode defaults", async () => {
    const arcDir = createdArcDir;
    const config = await readFile(
      join(arcDir, "system/arc-config.yml"),
      "utf-8",
    );
    expect(config).toContain("team.mode: false");
    expect(config).toContain("session.remote_sync: enabled");
    expect(config).not.toContain("user.notes_push");
  });

  it("renders session.init_pull.* keys with defaults and inline comments", async () => {
    const arcDir = createdArcDir;
    const config = await readFile(
      join(arcDir, "system/arc-config.yml"),
      "utf-8",
    );
    expect(config).toContain("session.init_pull.worktree: prompt");
    expect(config).toContain("session.init_pull.base: prompt");
    // Comment block precedes the keys (each key has at least one introductory comment line).
    expect(config).toMatch(/# Worktree pull policy[\s\S]*?session\.init_pull\.worktree: prompt/);
    expect(config).toMatch(/# Base-branch pull policy[\s\S]*?session\.init_pull\.base: prompt/);
  });

  it("renders archive.cadence with default and inline comments", async () => {
    const arcDir = createdArcDir;
    const config = await readFile(
      join(arcDir, "system/arc-config.yml"),
      "utf-8",
    );
    expect(config).toContain("archive.cadence: with-integration");
    expect(config).toMatch(/# Design-unit archival cadence[\s\S]*?archive\.cadence: with-integration/);
  });

  // --- Conditional File Exclusion ---

  it("excludes the external integration workflow when pm.mode=none", async () => {
    const arcDir = createdArcDir;
    await expect(stat(join(arcDir, externalSetup))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("does not produce any completed-atomic files", async () => {
    const arcDir = createdArcDir;
    const allFiles = await listFiles(arcDir, { skipInternal: false });
    const completedAtomic = allFiles.filter((f) => f.includes("completed-atomic"));
    expect(completedAtomic).toEqual([]);
  });

  // --- Post-Init Message ---

  it("post-init message contains file count and next steps", () => {
    const result = createdResult;
    const message = buildPostInitMessage(result);
    expect(message).toContain(`(${result.filesWritten.length} files)`);
    expect(message).toContain("/arc-setup");
    expect(message).toContain("AGENT-BRIEF.ARC.md");
    expect(message).toContain("01_verify-and-configure.md");
  });
});

// --- arc-in-git mode ---

describe("init integration (fresh mode, pm.mode=arc-in-git)", () => {
  let createdTempDir: string;

  beforeEach(async () => {
    createdTempDir = await createTempRepo("arc-init-arcingit-");
  });

  afterEach(async () => {
    await cleanupTempDir(createdTempDir);
  });

  it("records pm.mode=arc-in-git in arc-config.yml", async () => {
    const tempDir = createdTempDir;
    const recipe = await loadRecipe();
    const io = makeIOContext(tempDir);

    await runInit({
      cwd: tempDir,
      io,
      templateDir,
      internalTemplateDir,
      recipe,
      prompts: { ...prompts, pm_mode: "arc-in-git" },
      identityResult: "test-user",
    });

    const config = await readFile(
      join(tempDir, ".arc/system/arc-config.yml"),
      "utf-8",
    );
    expect(config).toContain("pm.mode: arc-in-git");
  });
});

// --- team mode ---

describe("init integration (fresh mode, team_mode=true)", () => {
  let createdTempDir: string;

  beforeEach(async () => {
    createdTempDir = await createTempRepo("arc-init-team-");
  });

  afterEach(async () => {
    await cleanupTempDir(createdTempDir);
  });

  it("writes team mode config values and includes team guidance in post-init message", async () => {
    const tempDir = createdTempDir;
    const recipe = await loadRecipe();
    const io = makeIOContext(tempDir);

    const result = await runInit({
      cwd: tempDir,
      io,
      templateDir,
      internalTemplateDir,
      recipe,
      prompts: { ...prompts, team_mode: true },
      identityResult: "test-user",
    });

    expect(result).not.toBeNull();

    const config = await readFile(
      join(tempDir, ".arc/system/arc-config.yml"),
      "utf-8",
    );
    expect(config).toContain("team.mode: true");
    expect(config).toContain("session.remote_sync: enabled");
    expect(config).not.toContain("user.notes_push");

    const message = buildPostInitMessage(result!);
    expect(message).toContain("Team mode enabled");
  });
});

// --- existing installation detection ---

describe("init integration (existing installation)", () => {
  let createdTempDir: string;

  beforeEach(async () => {
    // Fresh init first to create .arc/ structure
    createdTempDir = await createTempRepo("arc-init-existing-");
    const recipe = await loadRecipe();
    const io = makeIOContext(createdTempDir);

    await runInit({
      cwd: createdTempDir,
      io,
      templateDir,
      internalTemplateDir,
      recipe,
      prompts: { ...prompts, pm_mode: "arc-in-git" },
      identityResult: "first-dev",
    });
  });

  afterEach(async () => {
    await cleanupTempDir(createdTempDir);
  });

  it("errors with ALREADY_INSTALLED when arc init is run on existing project", async () => {
    const tempDir = createdTempDir;
    const recipe = await loadRecipe();
    const io = makeIOContext(tempDir);

    try {
      await runInit({
        cwd: tempDir,
        io,
        templateDir,
        internalTemplateDir,
        recipe,
        prompts: { ...prompts, pm_mode: "arc-in-git" },
        identityResult: "second-dev",
      });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(UserFacingError);
      const ufErr = err as UserFacingError;
      expect(ufErr.code).toBe("ALREADY_INSTALLED");
      expect(ufErr.whatToDo).toContain("arc join");
      expect(ufErr.whatToDo).toContain("arc update");
    }
  });
});

describe("init integration — files already at install paths", () => {
  let createdTempDir: string;
  const INSTALLED_FILE = "system/rules/DEV-RULES.ARC.md";

  beforeEach(async () => {
    createdTempDir = await createTempRepo("arc-init-occupied-");
  });

  afterEach(async () => {
    await cleanupTempDir(createdTempDir);
  });

  const init = async (tempDir: string) => runInit({
    cwd: tempDir,
    io: makeIOContext(tempDir),
    templateDir,
    internalTemplateDir,
    recipe: await loadRecipe(),
    prompts,
    identityResult: "test-user",
  });

  it("a foreign file at an install path → refuses before writing, and installs once moved aside", async () => {
    const tempDir = createdTempDir;
    const foreign = join(tempDir, ".arc", INSTALLED_FILE);
    await mkdir(dirname(foreign), { recursive: true });
    await writeFile(foreign, "# Earlier rules\n");

    const refusal = await init(tempDir).catch((err: unknown) => err);

    expect(refusal).toBeInstanceOf(UserFacingError);
    expect(refusal).toMatchObject({ code: "manifest.install-paths-occupied" });
    expect((refusal as UserFacingError).why).toContain(`.arc/${INSTALLED_FILE}`);
    expect(await readFile(foreign, "utf-8")).toBe("# Earlier rules\n");
    expect(await fileExists(join(tempDir, ".arc", "system", "arc-config.yml"))).toBe(false);
    expect(await fileExists(manifestPath(tempDir))).toBe(false);

    await rm(foreign);
    expect(await init(tempDir)).not.toBeNull();
    expect(await readFile(foreign, "utf-8")).toBe(await readFile(join(templateDir, INSTALLED_FILE), "utf-8"));
  });

  it("a file at an install path that already holds what init writes → installs", async () => {
    const tempDir = createdTempDir;
    const installed = join(tempDir, ".arc", INSTALLED_FILE);
    await mkdir(dirname(installed), { recursive: true });
    await writeFile(installed, await readFile(join(templateDir, INSTALLED_FILE), "utf-8"));

    expect(await init(tempDir)).not.toBeNull();
    expect(await fileExists(manifestPath(tempDir))).toBe(true);
  });
});

describe("init integration — template path boundary", () => {
  let createdTempDir: string;

  beforeEach(async () => {
    createdTempDir = await createTempRepo("arc-init-invalid-template-");
  });

  afterEach(async () => {
    await cleanupTempDir(createdTempDir);
  });

  it("rejects a claim outside the package before creating installation files", async () => {
    const tempDir = createdTempDir;
    const boundedTemplateDir = join(tempDir, "templates");
    await mkdir(boundedTemplateDir, { recursive: true });
    await writeFile(join(tempDir, "outside.template.md"), "outside\n", "utf-8");
    const tablePath = join(boundedTemplateDir, "init-recipe.json");
    await writeFile(tablePath, JSON.stringify({
      prompts: [], claims: [{ target: "../outside.template.md", class: "Framework" }],
    }));

    await expect(loadRecipeFile(tablePath, (path) => readFile(path, "utf-8")).then((recipe) => runInit({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir: boundedTemplateDir,
      internalTemplateDir,
      recipe,
      prompts,
      identityResult: "test-user",
    }))).rejects.toMatchObject({
      code: "RECIPE_INVALID",
      why: expect.stringContaining("claims.0.target"),
    });

    await expect(stat(join(tempDir, ".arc"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(stat(join(tempDir, "outside.md"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(stat(join(tempDir, ".arc-init.lock"))).rejects.toMatchObject({ code: "ENOENT" });
  });
});

// --- join integration ---

describe("join integration", () => {
  let createdTempDir: string;
  let joinRecipe: Recipe;

  beforeEach(async () => {
    // Fresh init first to create .arc/ structure
    createdTempDir = await createTempRepo("arc-join-test-");
    joinRecipe = await loadRecipe();
    const io = makeIOContext(createdTempDir);

    await runInit({
      cwd: createdTempDir,
      io,
      templateDir,
      internalTemplateDir,
      recipe: joinRecipe,
      prompts: { ...prompts, pm_mode: "arc-in-git" },
      identityResult: "first-dev",
    });
  });

  afterEach(async () => {
    await cleanupTempDir(createdTempDir);
  });

  it("creates user directory without touching existing .arc/ files", async () => {
    const tempDir = createdTempDir;
    const io = makeIOContext(tempDir);

    // Record pre-join state
    const manifestBefore = await readFile(manifestPath(tempDir), "utf-8");

    const { runJoin } = await import("../../src/commands/join.js");
    const result = await runJoin({
      cwd: tempDir,
      io,
      templateDir,
      skillNames: claimedSkillNames(joinRecipe, await listPackageFiles(templateDir)),
      internalTemplateDir,
      prompts: { role: "maintainer", tools: ["cursor"] },
      identityResult: "second-dev",
    });

    expect(result.role).toBe("maintainer");
    expect(result.tools).toEqual(["cursor"]);

    // Manifest unchanged (join doesn't write manifest)
    const manifestAfter = await readFile(manifestPath(tempDir), "utf-8");
    expect(manifestAfter).toBe(manifestBefore);

    // Second developer's personal records seeded in the store
    for (const [kind] of PERSONAL_SEEDS) {
      expect(await seededPersonal(tempDir, io, "second-dev", kind)).toContain("#");
    }

    // First developer's working memory still intact
    expect(await seededPersonal(tempDir, io, "first-dev", "personal/working-memory")).toContain("#");

    // Identity stored for second developer
    const { stdout } = await execFileAsync(
      "git", ["config", "arc.identity"], { cwd: tempDir },
    );
    expect(stdout.trim()).toBe("second-dev");

    // Role stored
    const { stdout: role } = await execFileAsync(
      "git", ["config", "arc.role"], { cwd: tempDir },
    );
    expect(role.trim()).toBe("maintainer");

    // Hooks path configured
    const { stdout: hooksPath } = await execFileAsync(
      "git", ["config", "core.hooksPath"], { cwd: tempDir },
    );
    expect(hooksPath.trim()).toBe(".arc/system/.internal/githooks");
  });
});

describe("fresh membership across recipe arms", async () => {
  const [recipe, listing] = await Promise.all([loadRecipe(), listPackageFiles(templateDir)]);
  const readSource = (path: string) => readFileSync(join(templateDir, path), "utf-8");
  const { configurations, diagnostics } = deriveInstallConfigurations(listing, recipe, readSource);
  expect(diagnostics, "could not derive install configurations").toEqual([]);

  const varyingKeys = Object.keys(configurations[0] ?? {}).filter((key) =>
    new Set(configurations.map((answers) => JSON.stringify(answers[key]))).size > 1);
  const cases = configurations.map((answers) => ({
    answers,
    label: varyingKeys.map((key) => `${key}=${JSON.stringify(answers[key])}`).join(", ") || "defaults",
  }));
  it.each(cases)("matches the resolved tree and closure render for $label", async ({ answers }) => {
    const cwd = await createTempRepo("arc-init-membership-");
    const arcDir = join(cwd, ".arc");
    try {
      await runInit({
        cwd,
        io: makeIOContext(cwd),
        templateDir,
        internalTemplateDir,
        recipe,
        prompts: answers,
        identityResult: "test-user",
      });

      const { installed, outputs } = await renderInstallConfiguration(listing, recipe, answers, readSource);
      const resolvedPaths = installed.map(({ outputPath }) => outputPath).sort();
      const installedPaths = (await listFiles(arcDir, { skipInternal: false }))
        .map(toForwardSlash)
        .filter((path) => !/^user\/[^/]+\//.test(path)
          && path !== "system/.internal/manifest.json"
          && path !== "system/.internal/pristine.json"
          && !path.startsWith("system/.internal/schemas/"))
        .sort();
      expect(installedPaths, "installed tree differs from the resolved install set").toEqual(resolvedPaths);

      for (const outputPath of resolvedPaths.filter((path) => path.endsWith(".md"))) {
        const rendered = outputs.get(outputPath);
        const disk = await readFile(join(arcDir, outputPath));
        expect(
          rendered !== undefined && disk.equals(Buffer.from(rendered, "utf-8")),
          `installed Markdown differs from closure render at .arc/${outputPath}`,
        ).toBe(true);
      }

      for (const records of [(await readManifestFile(cwd)).files, await readPristineStore(cwd)]) {
        expect(Object.keys(records).some((path) => path.startsWith("system/extensions/"))).toBe(false);
      }
    } finally {
      await cleanupTempDir(cwd);
    }
  });
});
