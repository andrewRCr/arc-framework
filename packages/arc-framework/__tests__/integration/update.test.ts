/**
 * Integration tests for the update command.
 *
 * Tests run `runUpdate` against real temporary directories with controlled
 * initial state (manifest, pristine copies, .arc/ files) and template
 * directories. Merge tests exercise real `git merge-file` through the
 * `createContentMergeFn` temp file lifecycle bridge.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { chmod, mkdtemp, stat, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";

import {
  createTempRepo,
  cleanupTempDir,
  commitAll,
  makeIOContext,
  makeGitExec,
  sha256,
  ensureDir,
  fileExists,
  setupInitialState,
  createTemplateDir,
  readFile,
  writeFile,
  rm,
  join,
  dirname,
  DEFAULT_PROMPTS,
  readManifestFile,
  readPristineStore,
  writePristineStore,
  manifestPath,
} from "../helpers/integration.js";
import { loadRecipe, getArcTemplatePath, getInternalTemplatePath } from "../helpers/init-temp-repo.js";
import { runUpdate, buildUpdateSummary } from "../../src/commands/update.js";
import type { UpdateOptions, UpdateResult } from "../../src/commands/update.js";
import { runInit } from "../../src/commands/init.js";
import { UserFacingError } from "../../src/lib/errors.js";
import type { Recipe } from "../../src/lib/types.js";
import { makeClaimsTable } from "../helpers/claims-table.js";
import { loadRecipeFile } from "../../src/lib/template/recipe.js";

// --- Minimal recipe for synthetic tests ---

const FRAMEWORK_FILE = "README.md";
const CONFIGURABLE_FILE = "system/rules/DEV-RULES.PROJECT.md";
const SCAFFOLDED_FILE = "reference/PROJECT-PRD.template.md";
const SCAFFOLDED_OUTPUT = "reference/PROJECT-PRD.md";

function updateClaims(paths: string[]): Recipe {
  return makeClaimsTable(paths.map((target) => ({
    target,
    class: target === SCAFFOLDED_FILE ? "Scaffolded"
      : target === CONFIGURABLE_FILE || target === "system/arc-config.yml" ? "Configurable" : "Framework",
  })));
}

/** Update a project whose installed state and customizations are committed. */
async function updateCommitted(options: UpdateOptions): Promise<UpdateResult> {
  await commitAll(options.cwd);
  return runUpdate(options);
}

// ============================================================
// Tests
// ============================================================

describe("update integration — baseline (real recipe)", () => {
  let tempDir: string;
  const realTemplateDir = getArcTemplatePath();
  const prompts = { ...DEFAULT_PROMPTS, project_name: "Update Test Project" };

  beforeEach(async () => {
    tempDir = await createTempRepo("arc-update-test-");
    const recipe = await loadRecipe();

    await runInit({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir: realTemplateDir,
      internalTemplateDir: getInternalTemplatePath(),
      recipe,
      prompts,
      identityResult: "test-user",
    });
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
  });

  it("retains old Configurable residue without reading it on subsequent updates", async () => {
    const names = ["post-context-load", "pre-spec-finalization-review", "post-task-completion", "pre-activation",
      "post-work-unit-activate", "pre-commit-review", "pre-push-review", "pre-pr-open", "post-pr-open", "pre-merge",
      "post-work-unit-archive"];
    const manifest = await readManifestFile(tempDir);
    const pristine = await readPristineStore(tempDir);
    const retained = new Map<string, string>();
    for (const name of names) {
      const path = `system/extensions/${name}.md`;
      const baseline = `---\nname: ${name}\ndescription: Legacy lifecycle action\nactive: false\n---\n\n## ${name}.actions\n\n[No extension configured]\n`;
      const edited = baseline.replace("active: false", "active: true")
        .replace("[No extension configured]", "1. Preserve the project's authored action.");
      await ensureDir(dirname(join(tempDir, ".arc", path)));
      await writeFile(join(tempDir, ".arc", path), edited, "utf8");
      manifest.files[path] = { classification: "Configurable", pristine_hash: sha256(baseline) };
      pristine[path] = baseline;
      retained.set(path, edited);
    }
    const readme = "system/extensions/README.md";
    await writeFile(join(tempDir, ".arc", readme), "# Legacy lifecycle actions\n", "utf8");
    manifest.files[readme] = { classification: "Framework", pristine_hash: sha256("# Legacy lifecycle actions\n") };
    pristine[readme] = "# Legacy lifecycle actions\n";
    await writeFile(manifestPath(tempDir), JSON.stringify(manifest), "utf8");
    await writePristineStore(tempDir, pristine);
    const result = await updateCommitted({ cwd: tempDir, io: makeIOContext(tempDir), templateDir: realTemplateDir,
      recipe: await loadRecipe() });
    expect(result.keptForReview.sort()).toEqual([...retained.keys()].sort());
    expect(result.removed).toContain(readme);
    expect(await fileExists(join(tempDir, ".arc", readme))).toBe(false);
    for (const records of [(await readManifestFile(tempDir)).files, await readPristineStore(tempDir)]) {
      expect(Object.keys(records).some((path) => path.startsWith("system/extensions/"))).toBe(false);
    }
    const io = makeIOContext(tempDir);
    const guardedRead = io.readFile;
    io.readFile = (path) => {
      if ([...retained.keys()].some((key) => path.replaceAll("\\", "/").endsWith(`/${key}`))) {
        throw new Error("Inert residue was read");
      }
      return guardedRead(path);
    };
    const next = await updateCommitted({ cwd: tempDir, io, templateDir: realTemplateDir, recipe: await loadRecipe() });
    expect(next.keptForReview).toEqual([]);
    expect(next.removed).toEqual([]);
    expect(next.conflicts).toEqual([]);
    for (const [path, content] of retained) expect(await readFile(join(tempDir, ".arc", path), "utf8")).toBe(content);
  });

  it("immediate update with no changes → all files unchanged or skipped", async () => {
    const recipe = await loadRecipe();

    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir: realTemplateDir,
      recipe,
    });

    expect(result.conflicts).toEqual([]);
    expect(result.added).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.updated).toBe(0);
    expect(result.unchanged + result.skipped).toBeGreaterThan(0);

    const manifest = await readManifestFile(tempDir);
    expect(Object.keys(manifest.files).length).toBeGreaterThan(0);
    expect(manifest.files["system/.internal/skills/arc-design-audit/SKILL.md"]).toMatchObject({
      classification: "Framework",
    });
  });

  it("replaces the old Framework pull-request template with the configurable method", async () => {
    const old = "reference/templates/arc/work-unit/template-pull-request.md";
    const method = "system/methods/pull-request-format.md";
    const baseline = await readFile(join(import.meta.dirname, "../fixtures/legacy-pull-request-template.txt"), "utf8");
    const manifest = await readManifestFile(tempDir);
    const pristine = await readPristineStore(tempDir);
    await ensureDir(dirname(join(tempDir, ".arc", old)));
    await writeFile(join(tempDir, ".arc", old), baseline, "utf8");
    manifest.files[old] = { classification: "Framework", pristine_hash: sha256(baseline) };
    pristine[old] = baseline;
    Reflect.deleteProperty(manifest.files, method);
    Reflect.deleteProperty(pristine, method);
    await rm(join(tempDir, ".arc", method));
    await writeFile(manifestPath(tempDir), JSON.stringify(manifest), "utf8");
    await writePristineStore(tempDir, pristine);

    const result = await updateCommitted({ cwd: tempDir, io: makeIOContext(tempDir),
      templateDir: realTemplateDir, recipe: await loadRecipe() });
    expect(result.conflicts).toEqual([]);
    expect(result.removed).toContain(old);
    expect(await fileExists(join(tempDir, ".arc", old))).toBe(false);
    expect(await fileExists(join(tempDir, ".arc", method))).toBe(true);
    const updated = await readManifestFile(tempDir);
    const updatedPristine = await readPristineStore(tempDir);
    expect(updated.files[old]).toBeUndefined();
    expect(updatedPristine[old]).toBeUndefined();
    expect(updated.files[method]?.classification).toBe("Configurable");
    expect(updatedPristine[method]).toBe(await readFile(join(realTemplateDir, method), "utf8"));
  });

  it("preserves a populated pull-request-format override and packaged pristine hash", async () => {
    const methodPath = "system/methods/pull-request-format.md";
    const installedPath = join(tempDir, ".arc", methodPath);
    const customized = (await readFile(installedPath, "utf8"))
      .replace("override-active: false", "override-active: true")
      .replace("[No override configured]", "Keep the project disclosure and reviewer checklist.\nUse an imperative title.");
    await writeFile(installedPath, customized, "utf8");
    const result = await updateCommitted({ cwd: tempDir, io: makeIOContext(tempDir),
      templateDir: realTemplateDir, recipe: await loadRecipe() });
    expect(result.conflicts).toEqual([]);
    expect(await readFile(installedPath, "utf8")).toBe(customized);
    expect((await readManifestFile(tempDir)).files[methodPath]).toMatchObject({
      classification: "Configurable",
      pristine_hash: sha256(await readFile(join(realTemplateDir, methodPath), "utf8")),
    });
    expect((await readPristineStore(tempDir))[methodPath]).toBe(
      await readFile(join(realTemplateDir, methodPath), "utf8"),
    );
  });

  it("preserves assess-boundary-fit overrides as Configurable content", async () => {
    const methodPath = "system/methods/assess-boundary-fit.md";
    const installedPath = join(tempDir, ".arc", methodPath);
    const customized = (await readFile(installedPath, "utf-8"))
      .replace("override-active: false", "override-active: true")
      .replace("[No override configured]", "Use the project boundary policy.");
    await writeFile(installedPath, customized, "utf-8");

    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir: realTemplateDir,
      recipe: await loadRecipe(),
    });

    expect(result.conflicts).toEqual([]);
    expect(await readFile(installedPath, "utf-8")).toBe(customized);
    expect(await fileExists(join(tempDir, ".arc", "system/methods/assess-cohort-fit.md"))).toBe(false);
    const manifest = await readManifestFile(tempDir);
    expect(manifest.files[methodPath]?.classification).toBe("Configurable");
    expect(manifest.files[methodPath]?.pristine_hash).toBe(
      sha256(await readFile(join(realTemplateDir, methodPath), "utf-8")),
    );
  });

  it("restores executable permissions on installed hooks", async () => {
    const hook = join(tempDir, ".arc/system/.internal/githooks/commit-msg");
    const hooksReadme = join(tempDir, ".arc/system/.internal/githooks/README.md");
    await chmod(hook, 0o644);
    await chmod(hooksReadme, 0o644);
    const io = makeIOContext(tempDir);
    const setMode = vi.spyOn(io, "chmod");

    await updateCommitted({
      cwd: tempDir,
      io,
      templateDir: realTemplateDir,
      recipe: await loadRecipe(),
    });

    expect(setMode).toHaveBeenCalledWith(hook, 0o755);
    expect(setMode).not.toHaveBeenCalledWith(hooksReadme, expect.any(Number));
    if (process.platform !== "win32") {
      expect((await stat(hook)).mode & 0o100).toBeTruthy();
      expect((await stat(hooksReadme)).mode & 0o100).toBeFalsy();
    }
  });

  it("re-update is idempotent for per-file methods", async () => {
    const recipe = await loadRecipe();

    // First update — no-op baseline.
    await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir: realTemplateDir,
      recipe,
    });

    const manifestBefore = await readFile(manifestPath(tempDir), "utf-8");

    // Second update — should produce no diff.
    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir: realTemplateDir,
      recipe,
    });

    expect(result.updated).toBe(0);
    expect(result.conflicts).toEqual([]);
    expect(result.added).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.reclassified).toEqual([]);

    // Per-file methods specifically: no registered entry moved
    // through added/removed/updated/conflicts.
    const perFilePaths = [
      ...[
        "assess-boundary-fit", "assess-design-proportionality", "assess-draft-readiness", "adversarial-review",
        "route-discovered-work", "classify-design-unit", "commit-footer", "commit-format", "code-review-standard",
        "implementation-audit", "review-chunking", "code-review-author", "design-audit",
        "disposition-report",
        "issue-triage", "resolve-plan-segmentation", "resolve-planning-depth",
        "review-model", "planning-review", "code-review", "verification-review", "review-response", "review-triage",
        "session-state", "source-grounding", "spec-review", "task-audit", "test-sequencing", "testing-standards",
        "validate-criteria",
      ].map((n) => `system/methods/${n}.md`),
      "system/methods/README.md",
    ];
    for (const path of perFilePaths) {
      expect(result.added, `${path} should not be added`).not.toContain(path);
      expect(result.removed, `${path} should not be removed`).not.toContain(path);
      expect(result.conflicts, `${path} should not conflict`).not.toContain(path);
    }

    // Manifest byte-identical after the second update.
    const manifestAfter = await readFile(manifestPath(tempDir), "utf-8");
    expect(manifestAfter).toBe(manifestBefore);
  });

  it("legacy arc-methods.md / arc-extensions.md on disk are no-op on update — not deleted, not tracked", async () => {
    const recipe = await loadRecipe();

    // Simulate an adopter who once had the legacy aggregate files but upgraded
    // to the post-restructure layout. The aggregate files are no longer in the
    // recipe or manifest, but may linger on disk. The update contract excludes
    // migration code here — `arc update` must leave them untouched.
    const legacyMethodsPath = join(tempDir, ".arc/system/methods/arc-methods.md");
    const legacyExtensionsPath = join(
      tempDir, ".arc/system/extensions/arc-extensions.md",
    );
    const legacyMethodsContent = "# Legacy aggregate methods file\n";
    const legacyExtensionsContent = "# Legacy aggregate extensions file\n";

    await writeFile(legacyMethodsPath, legacyMethodsContent, "utf-8");
    await ensureDir(dirname(legacyExtensionsPath));
    await writeFile(legacyExtensionsPath, legacyExtensionsContent, "utf-8");

    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir: realTemplateDir,
      recipe,
    });

    // Update reports nothing about the legacy files.
    expect(result.added).not.toContain("system/methods/arc-methods.md");
    expect(result.added).not.toContain("system/extensions/arc-extensions.md");
    expect(result.removed).not.toContain("system/methods/arc-methods.md");
    expect(result.removed).not.toContain("system/extensions/arc-extensions.md");
    expect(result.keptForReview).not.toContain("system/methods/arc-methods.md");
    expect(result.keptForReview).not.toContain(
      "system/extensions/arc-extensions.md",
    );

    // Files still on disk, content unchanged.
    expect(await readFile(legacyMethodsPath, "utf-8")).toBe(legacyMethodsContent);
    expect(await readFile(legacyExtensionsPath, "utf-8")).toBe(
      legacyExtensionsContent,
    );

    // Not registered in manifest.
    const manifest = await readManifestFile(tempDir);
    expect(manifest.files["system/methods/arc-methods.md"]).toBeUndefined();
    expect(manifest.files["system/extensions/arc-extensions.md"]).toBeUndefined();
  });
});

describe("update integration — downgrade prevention", () => {
  let tempDir: string;
  let templateDir: string;

  const baseRecipeFiles = [FRAMEWORK_FILE, CONFIGURABLE_FILE, SCAFFOLDED_FILE];
  const baseRecipe = updateClaims(baseRecipeFiles);

  beforeEach(async () => {
    tempDir = await createTempRepo("arc-update-test-");
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
    if (templateDir) {
      await rm(templateDir, { recursive: true, force: true });
    }
  });

  it("blocks downgrade with UserFacingError", async () => {
    const templateFiles = {
      [FRAMEWORK_FILE]: "# Framework file\n",
      [CONFIGURABLE_FILE]: "# Configurable\n",
      [SCAFFOLDED_FILE]: "# Scaffolded\n",
    };
    templateDir = await createTemplateDir(templateFiles);
    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: { content: "# Framework file\n", classification: "Framework" },
      [CONFIGURABLE_FILE]: { content: "# Configurable\n", classification: "Configurable" },
      [SCAFFOLDED_OUTPUT]: { content: "# Scaffolded\n", classification: "Scaffolded" },
    });

    // Overwrite manifest with a future version
    const manifest = await readManifestFile(tempDir);
    manifest.framework_version = "99.0.0";
    await writeFile(
      manifestPath(tempDir),
      JSON.stringify(manifest, null, 2) + "\n",
      "utf-8",
    );

    await expect(
      updateCommitted({
        cwd: tempDir,
        io: makeIOContext(tempDir),
        templateDir,
        recipe: baseRecipe,
      }),
    ).rejects.toThrow(UserFacingError);
  });

  it("allows same-version update (no downgrade)", async () => {
    const templateFiles = {
      [FRAMEWORK_FILE]: "# Framework file\n",
      [CONFIGURABLE_FILE]: "# Configurable\n",
      [SCAFFOLDED_FILE]: "# Scaffolded\n",
    };
    templateDir = await createTemplateDir(templateFiles);
    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: { content: "# Framework file\n", classification: "Framework" },
      [CONFIGURABLE_FILE]: { content: "# Configurable\n", classification: "Configurable" },
      [SCAFFOLDED_OUTPUT]: { content: "# Scaffolded\n", classification: "Scaffolded" },
    });

    // Should not throw — same version is allowed
    await expect(
      updateCommitted({
        cwd: tempDir,
        io: makeIOContext(tempDir),
        templateDir,
        recipe: baseRecipe,
      }),
    ).resolves.toBeDefined();
  });

  it("detects classification change and reports in result", async () => {
    const templateFiles = {
      [FRAMEWORK_FILE]: "# Framework file\n",
      [CONFIGURABLE_FILE]: "# Configurable\n",
      [SCAFFOLDED_FILE]: "# Scaffolded\n",
    };
    templateDir = await createTemplateDir(templateFiles);
    // Set up initial state with CONFIGURABLE_FILE classified as Framework (simulate change)
    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: { content: "# Framework file\n", classification: "Framework" },
      [CONFIGURABLE_FILE]: { content: "# Configurable\n", classification: "Framework" },
      [SCAFFOLDED_OUTPUT]: { content: "# Scaffolded\n", classification: "Scaffolded" },
    });

    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe: baseRecipe,
    });

    // CONFIGURABLE_FILE was Framework, now Configurable — should be in reclassified
    expect(result.reclassified).toHaveLength(1);
    expect(result.reclassified[0]).toContain("Framework → Configurable");
  });
});

describe("update integration — merge scenarios", () => {
  let tempDir: string;
  let templateDir: string;

  const V1_CONTENT = [
    "# Project",
    "",
    "Line A: original content",
    "",
    "Line B: original content",
    "",
    "Line C: shared footer",
    "",
  ].join("\n");

  const baseRecipeFiles = [FRAMEWORK_FILE, CONFIGURABLE_FILE, SCAFFOLDED_FILE];
  const baseRecipe = updateClaims(baseRecipeFiles);

  beforeEach(async () => {
    tempDir = await createTempRepo("arc-update-test-");
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
    if (templateDir) {
      await rm(templateDir, { recursive: true, force: true });
    }
  });

  it("no adopter changes → files take new version, pristine and manifest updated", async () => {
    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: { content: V1_CONTENT, classification: "Framework" },
      [CONFIGURABLE_FILE]: {
        content: V1_CONTENT,
        classification: "Configurable",
      },
      [SCAFFOLDED_OUTPUT]: {
        content: "Adopter's work status",
        classification: "Scaffolded",
      },
    });

    const v2Content = V1_CONTENT.replace(
      "Line A: original content",
      "Line A: updated in v2",
    );
    templateDir = await createTemplateDir({
      [FRAMEWORK_FILE]: v2Content,
      [CONFIGURABLE_FILE]: v2Content,
      [SCAFFOLDED_FILE]: "New scaffolded template",
    });

    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe: baseRecipe,
    });

    expect(result.updated).toBe(2);
    expect(result.skipped).toBe(1);
    expect(result.conflicts).toEqual([]);

    const fwContent = await readFile(
      join(tempDir, ".arc", FRAMEWORK_FILE),
      "utf-8",
    );
    expect(fwContent).toContain("Line A: updated in v2");

    const store = await readPristineStore(tempDir);
    expect(store[FRAMEWORK_FILE]).toBe(v2Content);

    const manifest = await readManifestFile(tempDir);
    expect(manifest.files[FRAMEWORK_FILE]?.pristine_hash).toBe(
      sha256(v2Content),
    );

    const scaffolded = await readFile(
      join(tempDir, ".arc", SCAFFOLDED_OUTPUT),
      "utf-8",
    );
    expect(scaffolded).toBe("Adopter's work status");
  });

  it("non-overlapping adopter changes → auto-merge preserves both", async () => {
    await setupInitialState(tempDir, {
      [CONFIGURABLE_FILE]: { content: V1_CONTENT, classification: "Configurable" },
    });

    const adopterContent = V1_CONTENT.replace(
      "Line B: original content",
      "Line B: adopter customization",
    );
    await writeFile(
      join(tempDir, ".arc", CONFIGURABLE_FILE),
      adopterContent,
      "utf-8",
    );

    const v2Content = V1_CONTENT.replace(
      "Line A: original content",
      "Line A: updated in v2",
    );
    templateDir = await createTemplateDir({
      [CONFIGURABLE_FILE]: v2Content,
    });

    const recipe = updateClaims([CONFIGURABLE_FILE]);
    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe,
    });

    expect(result.updated).toBe(1);
    expect(result.conflicts).toEqual([]);

    const merged = await readFile(
      join(tempDir, ".arc", CONFIGURABLE_FILE),
      "utf-8",
    );
    expect(merged).toContain("Line A: updated in v2");
    expect(merged).toContain("Line B: adopter customization");
  });

  it.each([
    "Configurable",
    "Framework",
  ] as const)("conflicting changes to a file recorded as %s move its class and base to the new version", async (recordedClass) => {
    await setupInitialState(tempDir, {
      [CONFIGURABLE_FILE]: { content: V1_CONTENT, classification: recordedClass },
    });

    const adopterContent = V1_CONTENT.replace(
      "Line A: original content",
      "Line A: adopter version",
    );
    await writeFile(
      join(tempDir, ".arc", CONFIGURABLE_FILE),
      adopterContent,
      "utf-8",
    );

    const v2Content = V1_CONTENT.replace(
      "Line A: original content",
      "Line A: framework v2 version",
    );
    templateDir = await createTemplateDir({
      [CONFIGURABLE_FILE]: v2Content,
    });

    const recipe = updateClaims([CONFIGURABLE_FILE]);
    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe,
    });

    expect(result.conflicts).toEqual([CONFIGURABLE_FILE]);
    expect(result.reclassified).toEqual(
      recordedClass === "Configurable" ? [] : [`${CONFIGURABLE_FILE}: ${recordedClass} → Configurable`],
    );

    const content = await readFile(
      join(tempDir, ".arc", CONFIGURABLE_FILE),
      "utf-8",
    );
    expect(content).toContain("<<<<<<<");
    expect(content).toContain("=======");
    expect(content).toContain(">>>>>>>");

    const store = await readPristineStore(tempDir);
    expect(store[CONFIGURABLE_FILE]).toBe(v2Content);

    const manifest = await readManifestFile(tempDir);
    expect(manifest.files[CONFIGURABLE_FILE]).toEqual({
      classification: "Configurable",
      pristine_hash: sha256(v2Content),
    });
  });

  it("Scaffolded files skipped entirely — content preserved regardless of template changes", async () => {
    const adopterContent = "# My custom work status\n\nAdopter content.\n";

    await setupInitialState(tempDir, {
      [SCAFFOLDED_OUTPUT]: {
        content: adopterContent,
        classification: "Scaffolded",
      },
    });

    templateDir = await createTemplateDir({
      [SCAFFOLDED_FILE]: "# New template\n\nCompletely different.\n",
    });

    const recipe = updateClaims([SCAFFOLDED_FILE]);
    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe,
    });

    expect(result.skipped).toBe(1);
    expect(result.updated).toBe(0);
    expect(result.conflicts).toEqual([]);

    const content = await readFile(
      join(tempDir, ".arc", SCAFFOLDED_OUTPUT),
      "utf-8",
    );
    expect(content).toBe(adopterContent);
  });
});

describe("update integration — changeset advisory thresholds", () => {
  let tempDir: string;
  let templateDir: string;

  const configPath = "system/arc-config.yml";
  const installConfig = {
    project_name: "Test Project",
    pm_mode: "none",
    team_mode: false,
    tools: [],
  };

  async function runArcConfigUpdate(
    currentConfig: string,
    templateConfig: string,
    pristineConfig: string,
  ): Promise<UpdateResult> {
    await setupInitialState(
      tempDir,
      {
        [configPath]: { content: pristineConfig, classification: "Configurable" },
      },
      installConfig,
    );
    await writeFile(join(tempDir, ".arc", configPath), currentConfig);
    templateDir = await createTemplateDir({ [configPath]: templateConfig });

    return updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe: updateClaims([configPath]),
    });
  }

  beforeEach(async () => {
    tempDir = await createTempRepo("arc-update-test-");
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
    if (templateDir) {
      await rm(templateDir, { recursive: true, force: true });
    }
  });

  it("inserts changeset advisory thresholds after the standard sources", async () => {
    const source = "review.standard_sources: [delegated-agent]";
    const following = [
      "review.standard_max_passes: 3",
      "review.hosted_await_timeout_seconds: 120",
      "review.hosted_await_initial_poll_interval_seconds: 15",
      "review.hosted_await_attention_after_minutes: 15",
      "review.checks_await_timeout_seconds: 300",
      "review.checks_await_initial_poll_interval_seconds: 5",
      "pm.mode: none",
      "team.mode: false",
      "",
    ];
    const pristine = [source, ...following].join("\n");
    const withThresholds = [
      source,
      "",
      "# Exact-target changeset-size advisory thresholds for considering contract-cohesive review chunks.",
      "# These are not chunk-size caps or review-provider limits. Either dimension can be",
      "# enabled independently; 0 disables that dimension (both 0 preserves whole-target review).",
      "changeset.advisory_threshold_lines: 0",
      "changeset.advisory_threshold_files: 0",
      ...following,
    ].join("\n");
    const current = withThresholds.replace("changeset.advisory_threshold_lines: 0", "changeset.advisory_threshold_lines: 5000");
    await makeGitExec(tempDir)("git", ["config", "core.autocrlf", "false"], { cwd: tempDir });
    const template = withThresholds.replace("# Exact-target changeset-size advisory thresholds for considering contract-cohesive review chunks.",
      "# Changeset-size advisory thresholds for considering review chunks.");

    const result = await runArcConfigUpdate(current, template, pristine);

    const content = await readFile(join(tempDir, ".arc", configPath), "utf-8");
    expect(result.conflicts, content).toEqual([]);
    expect(content).toEqual(template.replace("changeset.advisory_threshold_lines: 0", "changeset.advisory_threshold_lines: 5000"));

    // Git leaves the store alone where a project ignores it, as an install does
    const store = await readPristineStore(tempDir);
    await makeGitExec(tempDir)("git", ["checkout", "--", ".arc"], { cwd: tempDir });
    await writePristineStore(tempDir, store);
    expect(await runUpdate({ cwd: tempDir, io: makeIOContext(tempDir), templateDir: templateDir!, recipe: updateClaims([configPath]) }))
      .toMatchObject({ updated: 1, conflicts: [] });
    expect(await readFile(join(tempDir, ".arc", configPath), "utf-8")).toBe(content);
  });

  it("preserves changeset advisory threshold overrides", async () => {
    const pristineConfig = [
      "review.standard_sources: []",
      "changeset.advisory_threshold_lines: 0",
      "changeset.advisory_threshold_files: 0",
      "",
    ].join("\n");
    const result = await runArcConfigUpdate(
      [
        "review.standard_sources: [delegated-agent]",
        "changeset.advisory_threshold_lines: 5000",
        "changeset.advisory_threshold_files: 150",
        "",
      ].join("\n"),
      [
        "review.standard_sources: []",
        "changeset.advisory_threshold_lines: 0",
        "changeset.advisory_threshold_files: 0",
        "",
      ].join("\n"),
      pristineConfig,
    );

    const content = await readFile(join(tempDir, ".arc", configPath), "utf-8");
    expect(result.conflicts, content).toEqual([]);
    expect(content).toContain("review.standard_sources: [delegated-agent]");
    expect(content).toContain("changeset.advisory_threshold_lines: 5000");
    expect(content).toContain("changeset.advisory_threshold_files: 150");
  });

  it("does not silently migrate former review-owned threshold values", async () => {
    const formerConfig = [
      "review.chunking_threshold_lines: 5000",
      "review.chunking_threshold_files: 150",
      "",
    ].join("\n");
    const templateConfig = [
      "changeset.advisory_threshold_lines: 0",
      "changeset.advisory_threshold_files: 0",
      "",
    ].join("\n");

    const result = await runArcConfigUpdate(formerConfig, templateConfig, formerConfig);

    expect(result.conflicts).toEqual([configPath]);
    const content = await readFile(join(tempDir, ".arc", configPath), "utf-8");
    expect(content).toContain("review.chunking_threshold_lines: 5000");
    expect(content).toContain("review.chunking_threshold_files: 150");
    expect(content).toContain("changeset.advisory_threshold_lines: 0");
    expect(content).toContain("changeset.advisory_threshold_files: 0");
  });

});

describe("update integration — file add/remove", () => {
  let tempDir: string;
  let templateDir: string;

  const INITIAL_CONTENT = "# Initial content\n";
  const NEW_FILE = "reference/strategies/arc/strategy-new-feature.md";
  const NEW_FILE_CONTENT = "# New Strategy\n\nNew framework content.\n";

  beforeEach(async () => {
    tempDir = await createTempRepo("arc-update-test-");
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
    if (templateDir) {
      await rm(templateDir, { recursive: true, force: true });
    }
  });

  it("normalizes CRLF when replacing a packaged hook and adding a shell script", async () => {
    const hook = "system/.internal/githooks/commit-msg";
    const script = "system/example.sh";
    const readme = "system/.internal/githooks/README.md";
    const crlf = "#!/bin/sh\r\nexit 0\r\n";
    const lf = "#!/bin/sh\nexit 0\n";
    const document = "# Hooks\r\n";
    await setupInitialState(tempDir, {
      [hook]: { content: crlf, classification: "Framework" },
      [readme]: { content: document, classification: "Framework" },
    });
    templateDir = await createTemplateDir({ [hook]: crlf, [script]: crlf, [readme]: document });

    await updateCommitted({ cwd: tempDir, io: makeIOContext(tempDir), templateDir, recipe: updateClaims([hook, script, readme]) });

    const manifest = await readManifestFile(tempDir);
    const pristine = await readPristineStore(tempDir);
    for (const path of [hook, script, readme]) {
      const expected = path === readme ? document : lf;
      expect(await readFile(join(tempDir, ".arc", path), "utf8")).toBe(expected);
      expect(pristine[path]).toBe(expected);
      expect(manifest.files[path]?.pristine_hash).toBe(sha256(expected));
    }
  });

  it("new Framework file added → installed, pristine created, tracked in manifest", async () => {
    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: {
        content: INITIAL_CONTENT,
        classification: "Framework",
      },
    });

    templateDir = await createTemplateDir({
      [FRAMEWORK_FILE]: INITIAL_CONTENT,
      [NEW_FILE]: NEW_FILE_CONTENT,
    });

    const recipe = updateClaims([FRAMEWORK_FILE, NEW_FILE]);
    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe,
    });

    expect(result.added).toEqual([NEW_FILE]);
    // FRAMEWORK_FILE content is unchanged (same in template and on disk)
    expect(result.unchanged).toBe(1);

    const content = await readFile(
      join(tempDir, ".arc", NEW_FILE),
      "utf-8",
    );
    expect(content).toBe(NEW_FILE_CONTENT);

    const store = await readPristineStore(tempDir);
    expect(store[NEW_FILE]).toBe(NEW_FILE_CONTENT);

    const manifest = await readManifestFile(tempDir);
    expect(manifest.files[NEW_FILE]).toBeDefined();
    expect(manifest.files[NEW_FILE]?.classification).toBe("Framework");
    expect(manifest.files[NEW_FILE]?.pristine_hash).toBe(
      sha256(NEW_FILE_CONTENT),
    );
  });

  it("Framework file removed → deleted from .arc/ and pristine store, removed from manifest", async () => {
    const EXTRA_FILE = "reference/adr/README.md";

    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: {
        content: INITIAL_CONTENT,
        classification: "Framework",
      },
      [EXTRA_FILE]: {
        content: "# ADR Readme\n",
        classification: "Framework",
      },
    });

    templateDir = await createTemplateDir({
      [FRAMEWORK_FILE]: INITIAL_CONTENT,
    });

    const recipe = updateClaims([FRAMEWORK_FILE]);
    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe,
    });

    expect(result.removed).toEqual([EXTRA_FILE]);

    expect(await fileExists(join(tempDir, ".arc", EXTRA_FILE))).toBe(false);

    const store = await readPristineStore(tempDir);
    expect(store[EXTRA_FILE]).toBeUndefined();

    const manifest = await readManifestFile(tempDir);
    expect(manifest.files[EXTRA_FILE]).toBeUndefined();
    expect(manifest.files[FRAMEWORK_FILE]).toBeDefined();
  });

  it("cleans retired generated skill copies and preserves project-owned files", async () => {
    const retiredName = "arc-retired";
    const source = `system/.internal/skills/${retiredName}/SKILL.md`;
    const skill = "---\nname: arc-retired\ndescription: Old skill\n---\n# Old skill\n";
    const yaml = 'interface:\n  display_name: "ARC Retired"\n  short_description: "Old skill"\n'
      + '  default_prompt: "Use /arc-retired — Old skill"\n';
    await setupInitialState(tempDir, {
      [source]: { content: skill, classification: "Framework" },
    }, { project_name: "Skill retirement", pm_mode: "none", tools: ["claude", "codex", "cursor", "gemini"] });
    templateDir = await createTemplateDir({ [FRAMEWORK_FILE]: "# Framework\n" });
    const claudeCopy = join(tempDir, ".claude", "skills", retiredName);
    const codexCopy = join(tempDir, ".codex", "skills", retiredName);
    const localSkill = join(tempDir, ".claude", "skills", "project-skill", "SKILL.md");
    const editedSkill = join(tempDir, ".gemini", "skills", retiredName, "SKILL.md");
    const unrecorded = join(tempDir, ".claude", "skills", "arc-local", "SKILL.md");
    const notes = join(claudeCopy, "notes.md");
    const protectedDir = join(tempDir, "project-skills", retiredName);
    const fallbackCopy = join(tempDir, ".agents", "skills", retiredName, "SKILL.md");
    for (const [path, contents] of [
      [join(claudeCopy, "SKILL.md"), skill],
      [join(codexCopy, "SKILL.md"), skill],
      [join(codexCopy, "agents", "openai.yaml"), yaml],
      [fallbackCopy, skill],
      [join(dirname(fallbackCopy), "agents", "openai.yaml"), "interface: {}\n"],
      [notes, "Local notes\n"],
      [localSkill, "Project skill\n"],
      [editedSkill, "Modified retired skill\n"],
      [unrecorded, "Local namespaced skill\n"],
      [join(protectedDir, "SKILL.md"), skill],
    ] as const) {
      await ensureDir(dirname(path));
      await writeFile(path, contents, "utf8");
    }
    await ensureDir(join(tempDir, ".cursor", "skills"));
    await symlink(protectedDir, join(tempDir, ".cursor", "skills", retiredName), "junction");

    const options = { cwd: tempDir, io: makeIOContext(tempDir), templateDir, recipe: updateClaims([FRAMEWORK_FILE]) };
    const result = await updateCommitted(options);

    expect(await fileExists(join(claudeCopy, "SKILL.md"))).toBe(false);
    expect(await fileExists(fallbackCopy)).toBe(false);
    await expect(stat(codexCopy)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(notes, "utf8")).resolves.toBe("Local notes\n");
    await expect(readFile(localSkill, "utf8")).resolves.toBe("Project skill\n");
    await expect(readFile(editedSkill, "utf8")).resolves.toBe("Modified retired skill\n");
    expect([...result.skillWarnings].sort()).toEqual([
      expect.stringContaining(".agents/skills/arc-retired"), expect.stringContaining(".gemini/skills/arc-retired"),
    ]);
    await expect(readFile(unrecorded, "utf8")).resolves.toBe("Local namespaced skill\n");
    await expect(readFile(join(protectedDir, "SKILL.md"), "utf8")).resolves.toBe(skill);
    expect((await readManifestFile(tempDir)).files[source]).toBeUndefined();
    expect((await updateCommitted(options)).removed).toEqual([]);
  });

  it("Configurable file removed → file kept on disk, pristine deleted, reported in keptForReview", async () => {
    const adopterCustomized = "# My DEV-RULES\n\nCustom rules here.\n";

    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: {
        content: INITIAL_CONTENT,
        classification: "Framework",
      },
      [CONFIGURABLE_FILE]: {
        content: adopterCustomized,
        classification: "Configurable",
      },
    });

    templateDir = await createTemplateDir({
      [FRAMEWORK_FILE]: INITIAL_CONTENT,
    });

    const recipe = updateClaims([FRAMEWORK_FILE]);
    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe,
    });

    expect(result.keptForReview).toEqual([CONFIGURABLE_FILE]);

    const content = await readFile(
      join(tempDir, ".arc", CONFIGURABLE_FILE),
      "utf-8",
    );
    expect(content).toBe(adopterCustomized);

    const store = await readPristineStore(tempDir);
    expect(store[CONFIGURABLE_FILE]).toBeUndefined();

    const manifest = await readManifestFile(tempDir);
    expect(manifest.files[CONFIGURABLE_FILE]).toBeUndefined();
  });
});

describe("update integration — missing merge baseline", () => {
  let tempDir: string;
  let templateDir: string;

  const CONTENT = "# Project\n\nOriginal content\n";
  const V2_CONTENT = "# Project\n\nUpdated content\n";

  beforeEach(async () => {
    tempDir = await createTempRepo("arc-update-test-");
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
    if (templateDir) {
      await rm(templateDir, { recursive: true, force: true });
    }
  });

  async function dropBaseline(path: string): Promise<Record<string, string>> {
    const fullStore = await readPristineStore(tempDir);
    await writePristineStore(tempDir, Object.fromEntries(Object.entries(fullStore).filter(([key]) => key !== path)));
    return fullStore;
  }

  it.each(["stored", "missing"] as const)("refuses an unreadable Configurable file with a %s baseline and retries", async (baseline) => {
    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: { content: CONTENT, classification: "Framework" },
      [CONFIGURABLE_FILE]: { content: CONTENT, classification: "Configurable" },
    });
    if (baseline === "missing") await dropBaseline(CONFIGURABLE_FILE);
    templateDir = await createTemplateDir({ [FRAMEWORK_FILE]: V2_CONTENT, [CONFIGURABLE_FILE]: V2_CONTENT });
    const path = join(tempDir, ".arc", CONFIGURABLE_FILE);
    const manifestBefore = await readFile(manifestPath(tempDir), "utf8");
    const io = makeIOContext(tempDir);
    const readInstalled = io.readFile;
    let readable = false;
    io.readFile = async (requested) => {
      if (requested === path && !readable) throw Object.assign(new Error("permission denied"), { code: "EACCES" });
      return readInstalled(requested);
    };
    const writeInstalled = vi.spyOn(io, "writeFile");
    const options = { cwd: tempDir, io, templateDir, recipe: updateClaims([FRAMEWORK_FILE, CONFIGURABLE_FILE]) };
    await commitAll(tempDir);

    await expect(runUpdate(options)).rejects.toMatchObject({
      code: "manifest.configurable-copy-unreadable",
      whatHappened: expect.stringContaining(CONFIGURABLE_FILE),
      why: expect.stringContaining("EACCES"),
      whatToDo: expect.stringMatching(/restore read access.*retry/iu),
    });
    expect(writeInstalled).not.toHaveBeenCalled();
    expect(await readFile(path, "utf8")).toBe(CONTENT);
    expect(await readFile(manifestPath(tempDir), "utf8")).toBe(manifestBefore);

    readable = true;
    expect(await runUpdate(options)).toMatchObject({ updated: 2, conflicts: [] });
    expect(await readFile(path, "utf8")).toBe(V2_CONTENT);
  });

  it("missing pristine store, file unedited since install → takes the new version and restores its baseline", async () => {
    await setupInitialState(tempDir, {
      [CONFIGURABLE_FILE]: { content: CONTENT, classification: "Configurable" },
    });
    // A fresh clone or another machine: the gitignored store is absent, the tracked manifest is present
    await rm(join(tempDir, ".arc", "system", ".internal", "pristine.json"));
    templateDir = await createTemplateDir({ [CONFIGURABLE_FILE]: V2_CONTENT });

    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe: updateClaims([CONFIGURABLE_FILE]),
    });

    expect(result.updated).toBe(1);
    expect(result.pristineRebuilt).toEqual([]);
    expect(await readFile(join(tempDir, ".arc", CONFIGURABLE_FILE), "utf-8")).toBe(V2_CONTENT);
    expect((await readPristineStore(tempDir))[CONFIGURABLE_FILE]).toBe(V2_CONTENT);
  });

  it("customized file whose upstream is unchanged since install → updates without refusal and keeps the edit", async () => {
    await setupInitialState(tempDir, {
      [CONFIGURABLE_FILE]: { content: CONTENT, classification: "Configurable" },
    });
    const edited = `${CONTENT}\nLocal rule\n`;
    await writeFile(join(tempDir, ".arc", CONFIGURABLE_FILE), edited, "utf-8");
    await dropBaseline(CONFIGURABLE_FILE);
    templateDir = await createTemplateDir({ [CONFIGURABLE_FILE]: CONTENT });

    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe: updateClaims([CONFIGURABLE_FILE]),
    });

    expect(result.pristineRebuilt).toEqual([]);
    expect(result.conflicts).toEqual([]);
    expect(await readFile(join(tempDir, ".arc", CONFIGURABLE_FILE), "utf-8")).toBe(edited);
    expect((await readPristineStore(tempDir))[CONFIGURABLE_FILE]).toBe(CONTENT);
  });

  it("customized file with no baseline → refuses before writing anything", async () => {
    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: { content: CONTENT, classification: "Framework" },
      [CONFIGURABLE_FILE]: { content: CONTENT, classification: "Configurable" },
    });
    const edited = `${CONTENT}\nLocal rule\n`;
    await writeFile(join(tempDir, ".arc", CONFIGURABLE_FILE), edited, "utf-8");
    await dropBaseline(CONFIGURABLE_FILE);
    const manifestBefore = await readFile(manifestPath(tempDir), "utf-8");
    templateDir = await createTemplateDir({ [FRAMEWORK_FILE]: V2_CONTENT, [CONFIGURABLE_FILE]: V2_CONTENT });

    await expect(
      updateCommitted({
        cwd: tempDir,
        io: makeIOContext(tempDir),
        templateDir,
        recipe: updateClaims([FRAMEWORK_FILE, CONFIGURABLE_FILE]),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: "manifest.baseline-missing", name: "UserFacingError" }));

    expect(await readFile(join(tempDir, ".arc", CONFIGURABLE_FILE), "utf-8")).toBe(edited);
    expect(await readFile(join(tempDir, ".arc", FRAMEWORK_FILE), "utf-8")).toBe(CONTENT);
    expect(await readFile(manifestPath(tempDir), "utf-8")).toBe(manifestBefore);
  });

  it("refused update merges once the baseline is restored", async () => {
    const base = "# Project\n\nIntro\n\nShared middle\n\nOriginal content\n";
    await setupInitialState(tempDir, {
      [CONFIGURABLE_FILE]: { content: base, classification: "Configurable" },
    });
    await writeFile(join(tempDir, ".arc", CONFIGURABLE_FILE), base.replace("Intro", "Intro, customized"), "utf-8");
    const savedStore = await dropBaseline(CONFIGURABLE_FILE);
    templateDir = await createTemplateDir({
      [CONFIGURABLE_FILE]: base.replace("Original content", "Updated content"),
    });
    const options = {
      cwd: tempDir, io: makeIOContext(tempDir), templateDir, recipe: updateClaims([CONFIGURABLE_FILE]),
    };

    await expect(updateCommitted(options)).rejects.toThrow(expect.objectContaining({ code: "manifest.baseline-missing" }));
    await writePristineStore(tempDir, savedStore);
    const result = await updateCommitted(options);

    expect(result.updated).toBe(1);
    expect(result.conflicts).toEqual([]);
    const merged = await readFile(join(tempDir, ".arc", CONFIGURABLE_FILE), "utf-8");
    expect(merged).toContain("Intro, customized");
    expect(merged).toContain("Updated content");
  });

  it("keep-local opt-in keeps the customized file, records the new baseline, and names the file", async () => {
    await setupInitialState(tempDir, {
      [CONFIGURABLE_FILE]: { content: CONTENT, classification: "Configurable" },
    });
    const edited = `${CONTENT}\nLocal rule\n`;
    await writeFile(join(tempDir, ".arc", CONFIGURABLE_FILE), edited, "utf-8");
    await dropBaseline(CONFIGURABLE_FILE);
    templateDir = await createTemplateDir({ [CONFIGURABLE_FILE]: V2_CONTENT });

    const result = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe: updateClaims([CONFIGURABLE_FILE]),
      keepLocalWithoutBaseline: true,
    });

    expect(result.pristineRebuilt).toEqual([CONFIGURABLE_FILE]);
    expect(await readFile(join(tempDir, ".arc", CONFIGURABLE_FILE), "utf-8")).toBe(edited);
    expect((await readPristineStore(tempDir))[CONFIGURABLE_FILE]).toBe(V2_CONTENT);
    const summary = buildUpdateSummary(result);
    expect(summary).toContain(`.arc/${CONFIGURABLE_FILE}`);
    expect(summary).toContain("any upstream changes to them were skipped");
  });

  it("a recovered baseline carries into the next version's update", async () => {
    const V3_CONTENT = "# Project\n\nVersion 3 content\n";

    // File on disk matches what was installed (no adopter modifications)
    await setupInitialState(tempDir, {
      [CONFIGURABLE_FILE]: { content: V2_CONTENT, classification: "Configurable" },
    });

    // Remove from pristine store to simulate corruption
    const fullStore2 = await readPristineStore(tempDir);
    const store = Object.fromEntries(
      Object.entries(fullStore2).filter(([key]) => key !== CONFIGURABLE_FILE),
    );
    await writePristineStore(tempDir, store);

    templateDir = await createTemplateDir({
      [CONFIGURABLE_FILE]: V2_CONTENT,
    });

    const recipe = updateClaims([CONFIGURABLE_FILE]);

    // First update: the unedited file recovers its baseline from the manifest hash
    await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe,
    });

    // Simulate a new framework version (V3) arriving
    await rm(templateDir, { recursive: true, force: true });
    templateDir = await createTemplateDir({
      [CONFIGURABLE_FILE]: V3_CONTENT,
    });

    // Second update: pristine=V2, current=V2 (no adopter changes), updated=V3
    // base===current → takes V3 cleanly
    const result2 = await updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe,
    });

    expect(result2.pristineRebuilt).toEqual([]);
    expect(result2.updated).toBe(1);

    const content = await readFile(join(tempDir, ".arc", CONFIGURABLE_FILE), "utf-8");
    expect(content).toBe(V3_CONTENT);
  });
});

describe("update integration — uncommitted changes", () => {
  let tempDir: string;
  let templateDir: string;

  const CONTENT = "# Project\n\nOriginal content\n\n## Notes\n\nNone yet.\n";
  const V2_CONTENT = "# Project\n\nUpdated content\n\n## Notes\n\nNone yet.\n";
  const ADDED_FILE = "system/workflows/README.md";

  beforeEach(async () => {
    tempDir = await createTempRepo("arc-update-test-");
    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: { content: CONTENT, classification: "Framework" },
      [CONFIGURABLE_FILE]: { content: CONTENT, classification: "Configurable" },
    });
    await commitAll(tempDir);
    templateDir = await createTemplateDir({
      [FRAMEWORK_FILE]: V2_CONTENT, [CONFIGURABLE_FILE]: V2_CONTENT, [ADDED_FILE]: "# Workflows\n",
    });
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
    await rm(templateDir, { recursive: true, force: true });
  });

  const update = () => runUpdate({
    cwd: tempDir,
    io: makeIOContext(tempDir),
    templateDir,
    recipe: updateClaims([FRAMEWORK_FILE, CONFIGURABLE_FILE, ADDED_FILE]),
  });

  it("an uncommitted edit to a file it rewrites → refuses before writing, and applies once committed", async () => {
    const edited = CONTENT.replace("None yet.", "Local rule.");
    await writeFile(join(tempDir, ".arc", CONFIGURABLE_FILE), edited, "utf-8");
    const manifestBefore = await readFile(manifestPath(tempDir), "utf-8");

    const refusal = await update().catch((err: unknown) => err);

    expect(refusal).toBeInstanceOf(UserFacingError);
    expect(refusal).toMatchObject({ code: "manifest.uncommitted-changes" });
    expect((refusal as UserFacingError).why).toContain(`.arc/${CONFIGURABLE_FILE}`);
    expect((refusal as UserFacingError).why).not.toContain(`.arc/${FRAMEWORK_FILE}`);
    expect(await readFile(join(tempDir, ".arc", FRAMEWORK_FILE), "utf-8")).toBe(CONTENT);
    expect(await fileExists(join(tempDir, ".arc", ADDED_FILE))).toBe(false);
    expect(await readFile(manifestPath(tempDir), "utf-8")).toBe(manifestBefore);

    await commitAll(tempDir);
    const result = await update();

    expect(result.conflicts).toEqual([]);
    expect(await readFile(join(tempDir, ".arc", FRAMEWORK_FILE), "utf-8")).toBe(V2_CONTENT);
    const merged = await readFile(join(tempDir, ".arc", CONFIGURABLE_FILE), "utf-8");
    expect(merged).toContain("Updated content");
    expect(merged).toContain("Local rule.");
  });

  it("a staged change and an untracked file at a path it adds both count as uncommitted", async () => {
    await writeFile(join(tempDir, ".arc", FRAMEWORK_FILE), `${CONTENT}\nStaged\n`, "utf-8");
    await makeGitExec(tempDir)("git", ["add", join(".arc", FRAMEWORK_FILE)]);
    await ensureDir(dirname(join(tempDir, ".arc", ADDED_FILE)));
    await writeFile(join(tempDir, ".arc", ADDED_FILE), "# Local workflows\n", "utf-8");

    const refusal = await update().catch((err: unknown) => err);

    expect(refusal).toMatchObject({ code: "manifest.uncommitted-changes" });
    expect((refusal as UserFacingError).why).toContain(`.arc/${FRAMEWORK_FILE}`);
    expect((refusal as UserFacingError).why).toContain(`.arc/${ADDED_FILE}`);
    expect(await readFile(join(tempDir, ".arc", ADDED_FILE), "utf-8")).toBe("# Local workflows\n");
  });

  it("a committed file at a path it adds → refuses before writing, and applies once moved aside", async () => {
    await ensureDir(dirname(join(tempDir, ".arc", ADDED_FILE)));
    await writeFile(join(tempDir, ".arc", ADDED_FILE), "# Local workflows\n", "utf-8");
    await commitAll(tempDir);
    const manifestBefore = await readFile(manifestPath(tempDir), "utf-8");

    const refusal = await update().catch((err: unknown) => err);

    expect(refusal).toBeInstanceOf(UserFacingError);
    expect(refusal).toMatchObject({ code: "manifest.install-paths-occupied" });
    expect((refusal as UserFacingError).why).toContain(`.arc/${ADDED_FILE}`);
    expect(await readFile(join(tempDir, ".arc", ADDED_FILE), "utf-8")).toBe("# Local workflows\n");
    expect(await readFile(join(tempDir, ".arc", FRAMEWORK_FILE), "utf-8")).toBe(CONTENT);
    expect(await readFile(manifestPath(tempDir), "utf-8")).toBe(manifestBefore);

    await rm(join(tempDir, ".arc", ADDED_FILE));
    await commitAll(tempDir);
    const result = await update();

    expect(result.added).toEqual([ADDED_FILE]);
    expect(await readFile(join(tempDir, ".arc", ADDED_FILE), "utf-8")).toBe("# Workflows\n");
  });

  it("an ignored file at a path it adds → refuses, leaving the file in place", async () => {
    await writeFile(join(tempDir, ".gitignore"), `.arc/${ADDED_FILE}\n`, "utf-8");
    await commitAll(tempDir);
    await ensureDir(dirname(join(tempDir, ".arc", ADDED_FILE)));
    await writeFile(join(tempDir, ".arc", ADDED_FILE), "# Ignored notes\n", "utf-8");

    const refusal = await update().catch((err: unknown) => err);

    expect(refusal).toMatchObject({ code: "manifest.install-paths-occupied" });
    expect((refusal as UserFacingError).why).toContain(`.arc/${ADDED_FILE}`);
    expect(await readFile(join(tempDir, ".arc", ADDED_FILE), "utf-8")).toBe("# Ignored notes\n");
  });

  it("a file at a path it adds that already holds the new content → updates", async () => {
    await ensureDir(dirname(join(tempDir, ".arc", ADDED_FILE)));
    await writeFile(join(tempDir, ".arc", ADDED_FILE), "# Workflows\n", "utf-8");
    await commitAll(tempDir);

    const result = await update();

    expect(result.added).toEqual([ADDED_FILE]);
    expect(await readFile(join(tempDir, ".arc", FRAMEWORK_FILE), "utf-8")).toBe(V2_CONTENT);
  });

  it("uncommitted changes outside the files it writes → updates", async () => {
    await writeFile(join(tempDir, "app.ts"), "export const app = 1;\n", "utf-8");
    await commitAll(tempDir);
    await writeFile(join(tempDir, "app.ts"), "export const app = 2;\n", "utf-8");
    await ensureDir(join(tempDir, ".arc", "active"));
    await writeFile(join(tempDir, ".arc", "active", "draft-local.md"), "# Draft\n", "utf-8");

    const result = await update();

    expect(result.added).toEqual([ADDED_FILE]);
    expect(await readFile(join(tempDir, ".arc", FRAMEWORK_FILE), "utf-8")).toBe(V2_CONTENT);
  });
});

describe("update integration — error cases", () => {
  let tempDir: string;
  let templateDir: string;

  beforeEach(async () => {
    tempDir = await createTempRepo("arc-update-test-");
    templateDir = await mkdtemp(join(tmpdir(), "arc-templates-"));
    await ensureDir(dirname(join(templateDir, FRAMEWORK_FILE)));
    await writeFile(join(templateDir, FRAMEWORK_FILE), "# Content\n", "utf-8");
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
    await rm(templateDir, { recursive: true, force: true });
  });

  it("manifest missing → UserFacingError with MANIFEST_MISSING", async () => {
    const recipe = updateClaims([FRAMEWORK_FILE]);

    await expect(
      updateCommitted({
        cwd: tempDir,
        io: makeIOContext(tempDir),
        templateDir,
        recipe,
      }),
    ).rejects.toThrow(
      expect.objectContaining({
        code: "MANIFEST_MISSING",
        name: "UserFacingError",
      }),
    );
  });

  it("manifest invalid JSON → UserFacingError with MANIFEST_INVALID", async () => {
    await ensureDir(dirname(manifestPath(tempDir)));
    await writeFile(
      manifestPath(tempDir),
      "{ not valid json",
      "utf-8",
    );

    const recipe = updateClaims([FRAMEWORK_FILE]);

    await expect(
      updateCommitted({
        cwd: tempDir,
        io: makeIOContext(tempDir),
        templateDir,
        recipe,
      }),
    ).rejects.toThrow(
      expect.objectContaining({
        code: "MANIFEST_INVALID",
        name: "UserFacingError",
      }),
    );
  });

  it("manifest invalid schema → UserFacingError with MANIFEST_INVALID", async () => {
    await ensureDir(dirname(manifestPath(tempDir)));
    await writeFile(
      manifestPath(tempDir),
      JSON.stringify({ framework_version: 123 }),
      "utf-8",
    );

    const recipe = updateClaims([FRAMEWORK_FILE]);

    await expect(
      updateCommitted({
        cwd: tempDir,
        io: makeIOContext(tempDir),
        templateDir,
        recipe,
      }),
    ).rejects.toThrow(
      expect.objectContaining({
        code: "MANIFEST_INVALID",
        name: "UserFacingError",
      }),
    );
  });

  it("rejects a claim outside the package before mutating installed files", async () => {
    await setupInitialState(tempDir, {
      [FRAMEWORK_FILE]: { content: "# Existing\n", classification: "Framework" },
    });
    const manifestBefore = await readFile(manifestPath(tempDir), "utf-8");
    const boundedTemplateDir = join(templateDir, "templates");
    await ensureDir(boundedTemplateDir);
    await writeFile(join(boundedTemplateDir, FRAMEWORK_FILE), "# Content\n", "utf-8");
    await writeFile(join(templateDir, "outside.template.md"), "outside\n", "utf-8");

    const tablePath = join(boundedTemplateDir, "init-recipe.json");
    await writeFile(tablePath, JSON.stringify({
      prompts: [], claims: [{ target: "../outside.template.md", class: "Framework" }],
    }));
    await expect(loadRecipeFile(tablePath, (path) => readFile(path, "utf-8")).then((recipe) => updateCommitted({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir: boundedTemplateDir,
      recipe,
    }))).rejects.toMatchObject({
      code: "RECIPE_INVALID",
      why: expect.stringContaining("claims.0.target"),
    });

    expect(await readFile(join(tempDir, ".arc", FRAMEWORK_FILE), "utf-8")).toBe("# Existing\n");
    expect(await readFile(manifestPath(tempDir), "utf-8")).toBe(manifestBefore);
    expect(await fileExists(join(tempDir, "outside.md"))).toBe(false);
  });
});

// --- Update summary messaging ---

describe("buildUpdateSummary", () => {
  const baseResult: UpdateResult = {
    checkBootstrap: null,
    updated: 0,
    conflicts: [],
    pristineRebuilt: [],
    added: [],
    removed: [],
    keptForReview: [],
    unchanged: 0,
    skipped: 0,
    reclassified: [],
    held: [],
    previousVersion: "0.1.0",
    currentVersion: "0.1.0",
    skillWarnings: [],
    pristineStoreError: null,
    hookUpgrade: { files: [], warnings: [], instructions: [] },
  };

  it("shows the kept-local count in the summary line", () => {
    const result: UpdateResult = {
      ...baseResult,
      pristineRebuilt: ["README.md"],
      unchanged: 1,
    };
    const output = buildUpdateSummary(result);
    expect(output).toContain("1 kept local");
    expect(output).not.toContain("rebuilt");
  });

  it("names the whole-store cause and each kept file when pristineStoreError is not-found", () => {
    const result: UpdateResult = {
      ...baseResult,
      pristineRebuilt: ["README.md", "system/arc-config.yml"],
      pristineStoreError: "not-found",
      unchanged: 2,
    };
    const output = buildUpdateSummary(result);
    expect(output).toContain("pristine.json not found");
    expect(output).toContain(".arc/README.md");
    expect(output).toContain(".arc/system/arc-config.yml");
    expect(output).toContain("any upstream changes to them were skipped");
    expect(output).not.toContain("customizations are preserved");
  });

  it("shows whole-store cause when pristineStoreError is invalid-json", () => {
    const result: UpdateResult = {
      ...baseResult,
      pristineRebuilt: ["README.md"],
      pristineStoreError: "invalid-json",
      unchanged: 1,
    };
    const output = buildUpdateSummary(result);
    expect(output).toContain("invalid JSON");
  });

  it("lists individual files for partial pristine misses", () => {
    const result: UpdateResult = {
      ...baseResult,
      pristineRebuilt: ["README.md"],
      pristineStoreError: null,
      unchanged: 1,
    };
    const output = buildUpdateSummary(result);
    expect(output).toContain(".arc/README.md");
    expect(output).toContain("any upstream changes to them were skipped");
  });

  it("omits rebuild section when no files were rebuilt", () => {
    const result: UpdateResult = {
      ...baseResult,
      updated: 3,
    };
    const output = buildUpdateSummary(result);
    expect(output).not.toContain("kept local");
    expect(output).not.toContain("merge baseline");
  });

  it("shows skill warnings when present", () => {
    const result: UpdateResult = {
      ...baseResult,
      unchanged: 1,
      skillWarnings: ["Modified skill overwritten: .agents/skills/arc-session/SKILL.md"],
    };
    const output = buildUpdateSummary(result);
    expect(output).toContain("Skill warnings:");
    expect(output).toContain("Modified skill overwritten");
  });

  it("omits skill warnings section when no warnings", () => {
    const result: UpdateResult = {
      ...baseResult,
      updated: 1,
    };
    const output = buildUpdateSummary(result);
    expect(output).not.toContain("Skill warnings");
  });

  it("shows version change when versions differ", () => {
    const result: UpdateResult = {
      ...baseResult,
      previousVersion: "0.1.0",
      currentVersion: "0.2.0",
      updated: 1,
    };
    const output = buildUpdateSummary(result);
    expect(output).toContain("v0.1.0 → v0.2.0");
  });

  it("shows no version change when versions match", () => {
    const result: UpdateResult = {
      ...baseResult,
      previousVersion: "0.1.0",
      currentVersion: "0.1.0",
      unchanged: 1,
    };
    const output = buildUpdateSummary(result);
    expect(output).toContain("v0.1.0 (no version change)");
  });
});
