/**
 * Unit tests for the reconfigure command orchestration.
 *
 * Tests the entry path validation (installed check, role gate, no-change
 * detection) and the config change flow. Integration tests cover full
 * filesystem behavior.
 */

import { readFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock atomicWriteJson — unit tests use virtual IO
const { atomicWriteJson } = vi.hoisted(() => ({
  atomicWriteJson: vi.fn(async () => {}),
}));
vi.mock("../../src/lib/fs.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/fs.js")>()),
  atomicWriteJson,
}));

import { runReconfigure } from "../../src/commands/reconfigure.js";
import type { DryRunResult, ReconfigureOptions, ReconfigureResult } from "../../src/commands/reconfigure.js";
import type { IOContext } from "../../src/commands/init.js";
import type { Manifest, InstallConfig } from "../../src/lib/types.js";
import type { PlannedRemoval } from "../../src/lib/manifest/plan.js";
import type { RemovalDecision } from "../../src/prompts/removal-prompts.js";
import { createTestPackage, literalClaims, makeClaimsTable } from "../helpers/claims-table.js";
import { ARC_IGNORE_BLOCK } from "../helpers/arc-ignore-block.js";
import { hashContent } from "../../src/lib/manifest/hash.js";
import { fixturePath } from "../helpers/fixture-path.js";

const PROJECT_ROOT = resolve("/project");

// --- Helpers ---

function makeManifest(overrides?: Partial<Manifest>): Manifest {
  return {
    schema_version: 1,
    framework_version: "0.0.0",
    installed_at: "2026-01-01T00:00:00Z",
    install_config: {
      project_name: "Test Project",
      pm_mode: "none",
      tools: ["claude"],
      team_mode: false,
    },
    files: {
      "reference/README.md": {
        classification: "Framework",
        pristine_hash: "abc",
      },
      "system/arc-config.yml": {
        classification: "Configurable",
        pristine_hash: "def",
      },
    },
    ...overrides,
  };
}

const minimalRecipe = makeClaimsTable([
  { target: "reference/README.md", class: "Framework" },
  { target: "system/arc-config.yml", class: "Configurable" },
]);
const modeCondition = "pm.mode == arc-in-git";
const overviewTemplate = "reference/TECHNICAL-OVERVIEW.template.md";
const planningTemplate = "reference/strategies/arc/strategy-planning-module.md";
const modeRecipe = makeClaimsTable([
  ...minimalRecipe.claims.map(({ target, class: classification }) => ({ target, class: classification })),
  { target: overviewTemplate, class: "Scaffolded", condition: modeCondition },
  { target: planningTemplate, class: "Framework", condition: modeCondition },
]);

type FixtureIO = IOContext & { templateDir: string };

/**
 * Build a mock IOContext for reconfigure tests.
 *
 * @param manifest - Manifest data (returned for manifest.json reads, recording the hash of each file's stored text)
 * @param pristineStore - Pristine store data (returned for pristine.json reads)
 * @param templateFiles - Template file contents keyed by template-relative path
 * @param currentFiles - Current .arc/ file contents keyed by output-relative path
 *   (for tests that need to distinguish template reads from on-disk reads, or that place a file the manifest does not
 *   list)
 */
async function mockIO(
  manifest: Manifest,
  pristineStore: Record<string, string> = {},
  templateFiles: Record<string, string> = {},
  currentFiles: Record<string, string> = {},
): Promise<FixtureIO> {
  const templateDir = await createTestPackage(templateFiles);
  const arcDir = join(PROJECT_ROOT, ".arc");
  const installed = new Set(Object.keys(manifest.files).map((key) => join(arcDir, key)));
  const files = Object.fromEntries(Object.entries(manifest.files).map(([path, entry]) => {
    const stored = pristineStore[path];
    return [path, entry.pristine_hash === undefined || stored === undefined
      ? entry : { ...entry, pristine_hash: hashContent(stored) }];
  }));
  const manifestJson = JSON.stringify({ ...manifest, files });
  const pristineJson = JSON.stringify(pristineStore);
  const absent = (): NodeJS.ErrnoException => Object.assign(new Error("ENOENT"), { code: "ENOENT" });

  return {
    templateDir,
    readFile: vi.fn(async (path: string) => {
      if (path.endsWith("manifest.json")) return manifestJson;
      if (path.endsWith("pristine.json")) return pristineJson;
      if (path.endsWith(".gitignore")) throw absent();
      for (const [key, val] of Object.entries(currentFiles)) {
        if (path === join(arcDir, key)) return val;
      }
      // an .arc file the manifest does not list is not installed yet
      if (path.startsWith(arcDir + sep) && !installed.has(path)) throw absent();
      if (path.startsWith(templateDir + sep)) return readFile(path, "utf-8");
      for (const [key, val] of Object.entries(templateFiles)) {
        if (path === join(arcDir, key)) return val;
      }
      // Default: return simple content for any .arc/ file read
      return "file content";
    }),
    writeFile: vi.fn(async () => {}),
    mkdir: vi.fn(async () => undefined),
    exec: vi.fn(async () => ({ stdout: "", stderr: "" })),
    access: vi.fn(async () => {}),
    chmod: vi.fn(async () => {}),
    exclusiveCreate: vi.fn(async () => {}),
    removeFile: vi.fn(async () => {}),
  };
}

/** Shared fixture: manifest with arc-in-git files installed. */
function makeArcInGitSetup() {
  const manifest = makeManifest({
    install_config: {
      project_name: "Test Project",
      pm_mode: "arc-in-git",
      tools: ["claude"],
      team_mode: false,
    },
    files: {
      "reference/README.md": {
        classification: "Framework", pristine_hash: "abc",
      },
      "system/arc-config.yml": {
        classification: "Configurable", pristine_hash: "def",
      },
      "reference/TECHNICAL-OVERVIEW.md": {
        classification: "Scaffolded",
      },
      "reference/strategies/arc/strategy-planning-module.md": {
        classification: "Framework", pristine_hash: "ghi",
      },
    },
  });
  const templateFiles = {
    "reference/README.md": "# Readme",
    "system/arc-config.yml": "pm.mode: arc-in-git",
    [overviewTemplate]: "# Technical overview for {{PROJECT_NAME}}",
    [planningTemplate]: "# Planning Module",
  };
  const pristineStore = {
    "reference/README.md": "# Readme",
    "system/arc-config.yml": "pm.mode: arc-in-git",
    "reference/strategies/arc/strategy-planning-module.md": "# Planning Module",
  };
  return { manifest, templateFiles, pristineStore, recipe: modeRecipe };
}

// --- Tests ---

describe("runReconfigure", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    atomicWriteJson.mockResolvedValue(undefined);
  });
  it("throws MANIFEST_MISSING when manifest does not exist", async () => {
    const baseIO = await mockIO(makeManifest());
    const io: FixtureIO = {
      ...baseIO,
      readFile: vi.fn(async (path: string) => {
        if (path.endsWith("manifest.json")) {
          const err = new Error("ENOENT") as NodeJS.ErrnoException;
          err.code = "ENOENT";
          throw err;
        }
        return "";
      }),
    };

    try {
      await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe: minimalRecipe,
        newInstallConfig: {
          project_name: "New Name",
          pm_mode: "none",
          tools: ["claude"],
          team_mode: false,
        },
      });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect((err as { code: string }).code).toBe("MANIFEST_MISSING");
    }
  });

  it.each([true, false])("refuses an installation newer than the package before previewing or writing (dry run %s)", async (dryRun) => {
    const manifest = makeManifest({ framework_version: "99.0.0" });
    const io = await mockIO(manifest, {}, { "reference/README.md": "# Readme", "system/arc-config.yml": "pm.mode: none" });
    const resolveRemovals = vi.fn(async (): Promise<RemovalDecision[]> => []);

    await expect(runReconfigure({
      cwd: PROJECT_ROOT, io, templateDir: io.templateDir, recipe: minimalRecipe,
      newInstallConfig: manifest.install_config, resolveRemovals, dryRun,
    })).rejects.toMatchObject({
      code: "MANIFEST_VERSION_UNSUPPORTED", why: expect.stringContaining("99.0.0"),
      whatToDo: expect.stringMatching(/99\.0\.0 or newer.*arc init --reconfigure/u),
    });
    expect(resolveRemovals).not.toHaveBeenCalled();
    expect(io.writeFile).not.toHaveBeenCalled();
    expect(atomicWriteJson).not.toHaveBeenCalled();
  });

  it("writes updated manifest with new install_config", async () => {
    const manifest = makeManifest();
    const templateFiles = {
      "reference/README.md": "# Framework readme",
      "system/arc-config.yml": "pm.mode: none\nteam.mode: false",
    };
    const pristineStore = {
      "reference/README.md": "# Framework readme",
      "system/arc-config.yml": "pm.mode: none\nteam.mode: false",
    };
    const io = await mockIO(manifest, pristineStore, templateFiles);

    await runReconfigure({
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      recipe: minimalRecipe,
      newInstallConfig: {
        project_name: "New Name",
        pm_mode: "none",
        tools: ["claude"],
        team_mode: true,
      },
    });

    // atomicWriteJson should be called with updated manifest
    const calls = (atomicWriteJson.mock.calls as unknown as [string, unknown][]);
    const manifestCall = calls.find(
      (c) => c[0].endsWith("manifest.json"),
    );
    expect(manifestCall).toBeDefined();
    const writtenManifest = manifestCall![1] as Manifest;
    expect(writtenManifest.install_config.team_mode).toBe(true);
    expect(writtenManifest.install_config.project_name).toBe("New Name");
  });

  it("writes ARC's managed .ignore block", async () => {
    const files = { "reference/README.md": "# Framework readme", "system/arc-config.yml": "pm.mode: none" };
    const io = await mockIO(makeManifest(), files, files);
    const written = new Map<string, string>();
    io.writeFile = async (path, content) => { written.set(path, content); };

    await runReconfigure({
      cwd: PROJECT_ROOT, io, templateDir: io.templateDir, recipe: minimalRecipe,
      newInstallConfig: { project_name: "Test Project", pm_mode: "none", tools: ["claude"], team_mode: false },
    });

    expect(written.get(join(PROJECT_ROOT, ".ignore")) ?? "").toContain(ARC_IGNORE_BLOCK);
  });

  it("produces correct file additions when switching to arc-in-git", async () => {
    const manifest = makeManifest();
    const templateFiles = {
      "reference/README.md": "# Readme",
      "system/arc-config.yml": "pm.mode: none",
      "reference/TECHNICAL-OVERVIEW.template.md": "# Technical overview for {{PROJECT_NAME}}",
      "reference/strategies/arc/strategy-planning-module.md": "# Planning Module",
    };
    const pristineStore = {
      "reference/README.md": "# Readme",
      "system/arc-config.yml": "pm.mode: none",
    };
    const io = await mockIO(manifest, pristineStore, templateFiles);

    const result = await runReconfigure({
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      recipe: modeRecipe,
      newInstallConfig: {
        project_name: "Test Project",
        pm_mode: "arc-in-git",
        tools: ["claude"],
        team_mode: false,
      },
    }) as ReconfigureResult;

    // All arc-in-git files should appear as additions
    expect(result.added).toContain("reference/TECHNICAL-OVERVIEW.md");
    expect(result.added).toContain(
      "reference/strategies/arc/strategy-planning-module.md",
    );
  });

  it("produces correct file removals when switching from arc-in-git to none", async () => {
    const { manifest, templateFiles, pristineStore, recipe } = makeArcInGitSetup();
    const io = await mockIO(manifest, pristineStore, templateFiles);

    const result = await runReconfigure({
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      recipe,
      newInstallConfig: {
        project_name: "Test Project",
        pm_mode: "none",
        tools: ["claude"],
        team_mode: false,
      },
    }) as ReconfigureResult;

    // Framework arc-in-git file should be auto-removed
    expect(result.removed).toContain(
      "reference/strategies/arc/strategy-planning-module.md",
    );
    // Scaffolded file should not be auto-removed (left untouched)
    expect(result.removed).not.toContain("reference/TECHNICAL-OVERVIEW.md");
  });

  it("resolveRemovals callback controls which files are kept vs removed", async () => {
    const { manifest, templateFiles, pristineStore, recipe } = makeArcInGitSetup();
    const io = await mockIO(manifest, pristineStore, templateFiles);

    // User chooses to keep the Framework file and remove the Scaffolded one
    const resolveRemovals = vi.fn(async () => [
      {
        outputPath: "reference/strategies/arc/strategy-planning-module.md",
        classification: "Framework" as const,
        action: "keep" as const,
      },
      {
        outputPath: "reference/TECHNICAL-OVERVIEW.md",
        classification: "Scaffolded" as const,
        action: "remove" as const,
      },
    ]);

    const result = await runReconfigure({
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      recipe,
      newInstallConfig: {
        project_name: "Test Project",
        pm_mode: "none",
        tools: ["claude"],
        team_mode: false,
      },
      resolveRemovals,
    }) as ReconfigureResult;

    expect(resolveRemovals).toHaveBeenCalledOnce();
    expect(result.removed).not.toContain(
      "reference/strategies/arc/strategy-planning-module.md",
    );
    expect(result.removed).toContain("reference/TECHNICAL-OVERVIEW.md");
    expect(result.keptByUser).toContain(
      "reference/strategies/arc/strategy-planning-module.md",
    );
  });

  it("--yes mode applies classification-driven defaults via resolveRemovals", async () => {
    const { manifest, templateFiles, pristineStore, recipe } = makeArcInGitSetup();
    const io = await mockIO(manifest, pristineStore, templateFiles);

    const { resolveRemovalsNonInteractive } = await import(
      "../../src/prompts/removal-prompts.js"
    );
    const resolveRemovals = vi.fn(
      async (removals: PlannedRemoval[]) => resolveRemovalsNonInteractive(removals),
    );

    const result = await runReconfigure({
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      recipe,
      newInstallConfig: {
        project_name: "Test Project",
        pm_mode: "none",
        tools: ["claude"],
        team_mode: false,
      },
      resolveRemovals,
    }) as ReconfigureResult;

    // Framework → remove, Scaffolded → keep
    expect(result.removed).toContain(
      "reference/strategies/arc/strategy-planning-module.md",
    );
    expect(result.removed).not.toContain("reference/TECHNICAL-OVERVIEW.md");
    expect(result.keptByUser).toContain("reference/TECHNICAL-OVERVIEW.md");
  });

  it("returns result with previous and new config", async () => {
    const manifest = makeManifest();
    const templateFiles = {
      "reference/README.md": "# Readme",
      "system/arc-config.yml": "pm.mode: none",
    };
    const pristineStore = {
      "reference/README.md": "# Readme",
      "system/arc-config.yml": "pm.mode: none",
    };
    const io = await mockIO(manifest, pristineStore, templateFiles);

    const result = await runReconfigure({
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      recipe: minimalRecipe,
      newInstallConfig: {
        project_name: "Test Project",
        pm_mode: "arc-in-git",
        tools: ["claude"],
        team_mode: false,
      },
    }) as ReconfigureResult;

    expect(result.previousConfig.pm_mode).toBe("none");
    expect(result.newConfig.pm_mode).toBe("arc-in-git");
  });

  describe("content re-rendering", () => {
    it("changed project_name produces correct three-way merge", async () => {
      const templateContent = "# {{PROJECT_NAME}} Reference\n\nWelcome to the project.\n";
      const oldRendered = "# Old Name Reference\n\nWelcome to the project.\n";
      const manifest = makeManifest({
        files: {
          "reference/QUICK-REFERENCE.md": {
            classification: "Configurable", pristine_hash: "abc",
          },
        },
      });

      // currentFiles distinguishes on-disk content from template content
      const io = await mockIO(
        manifest,
        { "reference/QUICK-REFERENCE.md": oldRendered },
        { "reference/QUICK-REFERENCE.template.md": templateContent },
        { "reference/QUICK-REFERENCE.md": oldRendered },
      );

      const result = await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe: literalClaims(["reference/QUICK-REFERENCE.template.md"], "Configurable"),
        newInstallConfig: {
          project_name: "New Name",
          pm_mode: "none",
          tools: [],
          team_mode: false,
        },
      }) as ReconfigureResult;

      expect(result.updated).toBeGreaterThanOrEqual(1);
      const pristineCalls1 = (atomicWriteJson.mock.calls as unknown as [string, unknown][]);
      const pristineCall = pristineCalls1.find(
        (c) => c[0].endsWith("pristine.json"),
      );
      expect(pristineCall).toBeDefined();
      const writtenPristine = pristineCall![1] as Record<string, string>;
      expect(writtenPristine["reference/QUICK-REFERENCE.md"]).toContain("New Name");
    });

    it.each([
      ["a reconfigure", false],
      ["a dry run", true],
    ])("%s refuses before writing when a customized file has no merge baseline", async (_mode, dryRun) => {
      const manifest = makeManifest({
        files: {
          "reference/QUICK-REFERENCE.md": {
            classification: "Configurable", pristine_hash: "hash-of-the-last-install",
          },
        },
      });
      const io = await mockIO(
        manifest,
        {},
        { "reference/QUICK-REFERENCE.template.md": "# {{PROJECT_NAME}} Reference\n" },
        { "reference/QUICK-REFERENCE.md": "# Old Name Reference\n\nLocal notes.\n" },
      );

      await expect(runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe: literalClaims(["reference/QUICK-REFERENCE.template.md"], "Configurable"),
        newInstallConfig: { project_name: "New Name", pm_mode: "none", tools: [], team_mode: false },
        dryRun,
      })).rejects.toThrow(expect.objectContaining({ code: "manifest.baseline-missing" }));

      expect(io.writeFile).not.toHaveBeenCalled();
      expect(atomicWriteJson).not.toHaveBeenCalled();
    });

    it("changed team.mode re-renders conditional blocks", async () => {
      const templateContent =
        "# Guide\n\n<!-- arc:if team.mode == true -->\nTeam coordination enabled.\n<!-- arc:endif -->\n\nDone.\n";
      const oldRendered = "# Guide\n\nDone.\n";
      const manifest = makeManifest({
        files: {
          "reference/README.md": {
            classification: "Framework", pristine_hash: "abc",
          },
        },
      });

      const io = await mockIO(
        manifest,
        { "reference/README.md": oldRendered },
        { "reference/README.template.md": templateContent },
        { "reference/README.md": oldRendered },
      );

      const result = await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe: literalClaims(["reference/README.template.md"]),
        newInstallConfig: {
          project_name: "Test Project",
          pm_mode: "none",
          tools: [],
          team_mode: true,
        },
      }) as ReconfigureResult;

      expect(result.updated).toBeGreaterThanOrEqual(1);
      const pristineCalls2 = (atomicWriteJson.mock.calls as unknown as [string, unknown][]);
      const pristineCall = pristineCalls2.find(
        (c) => c[0].endsWith("pristine.json"),
      );
      expect(pristineCall).toBeDefined();
      const writtenPristine = pristineCall![1] as Record<string, string>;
      expect(writtenPristine["reference/README.md"]).toContain(
        "Team coordination enabled.",
      );
    });

    it("unchanged config values produce no file changes", async () => {
      const renderedContent = "# Test Project Reference\n\nContent.\n";
      const manifest = makeManifest({
        files: {
          "reference/README.md": {
            classification: "Framework", pristine_hash: "abc",
          },
        },
      });

      // Same content for template and current file — no rendering needed
      const io = await mockIO(
        manifest,
        { "reference/README.md": renderedContent },
        { "reference/README.md": renderedContent },
      );

      const result = await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe: literalClaims(["reference/README.md"]),
        newInstallConfig: {
          project_name: "Test Project",
          pm_mode: "none",
          tools: ["claude"],
          team_mode: false,
        },
      }) as ReconfigureResult;

      expect(result.unchanged).toBeGreaterThanOrEqual(1);
      expect(result.updated).toBe(0);
    });
  });

  describe("dry-run mode", () => {
    it("reports only declared fields for a skipped legacy Scaffolded entry", async () => {
      const outputPath = "reference/PROJECT-PRD.md";
      const entry = { classification: "Scaffolded", layer: "core" } as const;
      const manifest = makeManifest({ files: { [outputPath]: entry } });
      const io = await mockIO(manifest, {}, { "reference/PROJECT-PRD.template.md": "# PRD\n" });
      const result = await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe: literalClaims(["reference/PROJECT-PRD.template.md"], "Scaffolded"),
        newInstallConfig: { ...manifest.install_config, project_name: "New Name" },
        dryRun: true,
      });

      expect("dryRun" in result && result.dryRun).toBe(true);
      const [skip] = (result as DryRunResult).wouldSkip;
      expect(skip?.outputPath).toBe(outputPath);
      expect(skip?.existingEntry).toStrictEqual({ classification: "Scaffolded" });
    });

    it("reports files that would be added", async () => {
      const manifest = makeManifest();
      const templateFiles = {
        "reference/README.md": "# Readme",
        "system/arc-config.yml": "pm.mode: none",
        "reference/TECHNICAL-OVERVIEW.template.md": "# Technical overview for {{PROJECT_NAME}}",
        "reference/strategies/arc/strategy-planning-module.md": "# Planning Module",
      };
      const pristineStore = {
        "reference/README.md": "# Readme",
        "system/arc-config.yml": "pm.mode: none",
      };
      const io = await mockIO(manifest, pristineStore, templateFiles);

      const result = await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe: modeRecipe,
        newInstallConfig: {
          project_name: "Test Project",
          pm_mode: "arc-in-git",
          tools: ["claude"],
          team_mode: false,
        },
        dryRun: true,
      });

      expect("dryRun" in result && result.dryRun).toBe(true);
      const dr = result as DryRunResult;
      const addedPaths = dr.wouldAdd.map((a) => a.outputPath);
      expect(addedPaths).toContain("reference/TECHNICAL-OVERVIEW.md");
      expect(addedPaths).toContain(
        "reference/strategies/arc/strategy-planning-module.md",
      );
    });

    it("reports files that would be removed with classification labels", async () => {
      const { manifest, templateFiles, pristineStore, recipe } = makeArcInGitSetup();
      const io = await mockIO(manifest, pristineStore, templateFiles);

      const result = await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe,
        newInstallConfig: {
          project_name: "Test Project",
          pm_mode: "none",
          tools: ["claude"],
          team_mode: false,
        },
        dryRun: true,
      });

      const dr = result as DryRunResult;
      expect(dr.dryRun).toBe(true);
      // Framework file should appear in removals with classification
      const frameworkRemoval = dr.wouldRemove.find(
        (r) => r.outputPath === "reference/strategies/arc/strategy-planning-module.md",
      );
      expect(frameworkRemoval).toBeDefined();
      expect(frameworkRemoval!.classification).toBe("Framework");
      // Scaffolded file should also appear (plan includes all removals before resolution)
      const scaffoldedRemoval = dr.wouldRemove.find(
        (r) => r.outputPath === "reference/TECHNICAL-OVERVIEW.md",
      );
      expect(scaffoldedRemoval).toBeDefined();
      expect(scaffoldedRemoval!.classification).toBe("Scaffolded");
    });

    it("reports files that would be re-rendered", async () => {
      const templateContent = "# {{PROJECT_NAME}} Reference\n\nWelcome.\n";
      const oldRendered = "# Old Name Reference\n\nWelcome.\n";
      const manifest = makeManifest({
        files: {
          "reference/QUICK-REFERENCE.md": {
            classification: "Configurable", pristine_hash: "abc",
          },
        },
      });

      const io = await mockIO(
        manifest,
        { "reference/QUICK-REFERENCE.md": oldRendered },
        { "reference/QUICK-REFERENCE.template.md": templateContent },
        { "reference/QUICK-REFERENCE.md": oldRendered },
      );

      const result = await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe: literalClaims(["reference/QUICK-REFERENCE.template.md"], "Configurable"),
        newInstallConfig: {
          project_name: "New Name",
          pm_mode: "none",
          tools: [],
          team_mode: false,
        },
        dryRun: true,
      });

      const dr = result as DryRunResult;
      expect(dr.dryRun).toBe(true);
      const mergePaths = dr.wouldMerge.map((m) => m.outputPath);
      expect(mergePaths).toContain("reference/QUICK-REFERENCE.md");
    });

    it("no disk writes occur", async () => {
      const { manifest, templateFiles, pristineStore, recipe } = makeArcInGitSetup();
      const io = await mockIO(manifest, pristineStore, templateFiles);

      await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe,
        newInstallConfig: {
          project_name: "New Name",
          pm_mode: "none",
          tools: ["claude"],
          team_mode: false,
        },
        dryRun: true,
      });

      // No file writes
      expect(io.writeFile).not.toHaveBeenCalled();
      // No manifest/pristine writes
      expect(atomicWriteJson).not.toHaveBeenCalled();
      // No directory creation (beyond reads)
      expect(io.mkdir).not.toHaveBeenCalled();
    });

    it("no-change case reports nothing would change", async () => {
      const manifest = makeManifest();
      const templateFiles = {
        "reference/README.md": "# Readme",
        "system/arc-config.yml": "pm.mode: none",
      };
      const pristineStore = {
        "reference/README.md": "# Readme",
        "system/arc-config.yml": "pm.mode: none",
      };
      const io = await mockIO(manifest, pristineStore, templateFiles);

      const result = await runReconfigure({
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        recipe: minimalRecipe,
        newInstallConfig: {
          project_name: "Test Project",
          pm_mode: "none",
          tools: ["claude"],
          team_mode: false,
        },
        dryRun: true,
      });

      const dr = result as DryRunResult;
      expect(dr.dryRun).toBe(true);
      expect(dr.wouldAdd).toHaveLength(0);
      expect(dr.wouldRemove).toHaveLength(0);
      // Merges may exist (keep-set files) but they represent existing files, not changes
      // The key indicator is: no additions and no removals
    });
  });
});

describe("runReconfigure refusals before writing", () => {
  const toArcInGit: InstallConfig = {
    project_name: "Test Project",
    pm_mode: "arc-in-git",
    tools: ["claude"],
    team_mode: false,
  };
  const templateFiles = {
    "reference/README.md": "# Readme",
    "system/arc-config.yml": "pm.mode: none",
    "reference/TECHNICAL-OVERVIEW.template.md": "# Technical overview for {{PROJECT_NAME}}",
  };
  const pristineStore = {
    "reference/README.md": "# Readme",
    "system/arc-config.yml": "pm.mode: none",
  };

  /** Report each porcelain status entry whose path a `git status` call names. */
  function withStatus(io: FixtureIO, entries: string[]): FixtureIO {
    return {
      ...io,
      exec: vi.fn(async (_command: string, args: readonly string[]) => ({
        stdout: args.includes("status")
          ? entries.filter((entry) => args.map(fixturePath).includes(entry.slice(3))).map((entry) => `${entry}\0`).join("")
          : "",
        stderr: "",
      })),
    };
  }

  function reconfigure(io: FixtureIO, dryRun = false): ReturnType<typeof runReconfigure> {
    return runReconfigure({
      cwd: PROJECT_ROOT, io, templateDir: io.templateDir, recipe: modeRecipe, newInstallConfig: toArcInGit, dryRun,
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    atomicWriteJson.mockResolvedValue(undefined);
  });

  it.each([
    ["a reconfigure", false],
    ["a dry run", true],
  ])("refuses %s over uncommitted changes to a file it rewrites, then runs once they are committed", async (
    _shape, dryRun,
  ) => {
    const dirty = withStatus(await mockIO(makeManifest(), pristineStore, templateFiles), [" M .arc/system/arc-config.yml"]);

    await expect(reconfigure(dirty, dryRun)).rejects.toMatchObject({
      code: "manifest.uncommitted-changes",
      whatHappened: "reconfigure would rewrite files that have uncommitted changes",
      whatToDo: "Commit or stash these changes, then retry `arc init --reconfigure`.",
    });
    const statusArgs = vi.mocked(dirty.exec).mock.calls[0]?.[1].map(fixturePath);
    expect(statusArgs).toEqual(expect.arrayContaining([
      ".arc/system/arc-config.yml", ".arc/reference/TECHNICAL-OVERVIEW.md", ".arc/system/.internal/manifest.json",
    ]));
    expect(dirty.writeFile).not.toHaveBeenCalled();
    expect(atomicWriteJson).not.toHaveBeenCalled();

    const committed = withStatus(await mockIO(makeManifest(), pristineStore, templateFiles), []);
    await expect(reconfigure(committed, dryRun)).resolves.toBeDefined();
  });

  it("refuses an addition over a file already at its path, then adds it once the file is moved aside", async () => {
    const occupied = await mockIO(makeManifest(), pristineStore, templateFiles, {
      "reference/TECHNICAL-OVERVIEW.md": "# The project's own overview",
    });

    await expect(reconfigure(occupied)).rejects.toMatchObject({
      code: "manifest.install-paths-occupied",
      why: expect.stringContaining(".arc/reference/TECHNICAL-OVERVIEW.md"),
      whatToDo: expect.stringContaining("retry `arc init --reconfigure`"),
    });
    expect(occupied.writeFile).not.toHaveBeenCalled();
    expect(atomicWriteJson).not.toHaveBeenCalled();

    const moved = await reconfigure(await mockIO(makeManifest(), pristineStore, templateFiles)) as ReconfigureResult;
    expect(moved.added).toContain("reference/TECHNICAL-OVERVIEW.md");
  });

  it("refuses to delete a file the user chose to remove over its uncommitted changes, then runs once committed", async () => {
    const setup = makeArcInGitSetup();
    const decide = (action: "remove" | "keep"): ReconfigureOptions["resolveRemovals"] => vi.fn(
      async (): Promise<RemovalDecision[]> => [
        { outputPath: "reference/strategies/arc/strategy-planning-module.md", classification: "Framework", action: "keep" },
        { outputPath: "reference/TECHNICAL-OVERVIEW.md", classification: "Scaffolded", action },
      ],
    );
    const toNone = (io: FixtureIO, action: "remove" | "keep"): ReturnType<typeof runReconfigure> => runReconfigure({
      cwd: PROJECT_ROOT, io, templateDir: io.templateDir, recipe: setup.recipe,
      newInstallConfig: { ...setup.manifest.install_config, pm_mode: "none" }, resolveRemovals: decide(action),
    });
    const editedOverview = async (): Promise<FixtureIO> => withStatus(
      await mockIO(setup.manifest, setup.pristineStore, setup.templateFiles), [" M .arc/reference/TECHNICAL-OVERVIEW.md"],
    );

    const dirty = await editedOverview();
    await expect(toNone(dirty, "remove")).rejects.toMatchObject({
      code: "manifest.uncommitted-changes",
      why: expect.stringContaining(".arc/reference/TECHNICAL-OVERVIEW.md"),
    });
    expect(dirty.writeFile).not.toHaveBeenCalled();
    expect(atomicWriteJson).not.toHaveBeenCalled();

    const kept = await toNone(await editedOverview(), "keep") as ReconfigureResult;
    expect(kept.keptByUser).toContain("reference/TECHNICAL-OVERVIEW.md");

    const committed = withStatus(await mockIO(setup.manifest, setup.pristineStore, setup.templateFiles), []);
    const removed = await toNone(committed, "remove") as ReconfigureResult;
    expect(removed.removed).toContain("reference/TECHNICAL-OVERVIEW.md");
  });
});
