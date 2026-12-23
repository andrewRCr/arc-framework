import { virtualIgnoreSetup } from "../helpers/ignore-setup.js";
/**
 * Unit tests for init command orchestration.
 *
 * Tests the decomposed init functions: mode detection, config/token assembly,
 * file resolution, and rendering pipeline. Integration tests cover the
 * full init flow against real filesystems.
 */

import { scriptGitExec } from "../helpers/git-exec-fake.js";
import { readFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { createTestPackage, literalClaims, makeClaimsTable, skillSourceFixtures } from "../helpers/claims-table.js";
import { resolvePackagedInstall } from "../helpers/init-temp-repo.js";
import { resolveInstallSet } from "../../src/lib/template/claims-resolution.js";
import { loadRecipeFile } from "../../src/lib/template/recipe.js";
import { describe, it, expect, vi } from "vitest";
import { createLifecycleHarness } from "../helpers/store/lifecycle-harness.js";

// Init's install writes survive the flip; each run binds a checked store with no state remote to designate.
function boundStore() {
  return { store: createLifecycleHarness().store,
    designateStateRemote: async () => ({ status: "ok" as const, result: { state: "local" as const } }) };
}

// Mock atomicWriteJson — unit tests use virtual IO; the real function
// needs a real filesystem. Atomic write behavior is tested in fs.test.ts.
const { atomicWriteJson } = vi.hoisted(() => ({
  atomicWriteJson: vi.fn(async () => {}),
}));
vi.mock("../../src/lib/fs.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/fs.js")>()),
  atomicWriteJson,
}));

import {
  isArcInstalled,
  runInit,
  buildPostInitMessage,
} from "../../src/commands/init.js";
import type { IOContext, InitResult } from "../../src/commands/init.js";
import {
  buildConfigMap,
  buildConfigKeyOverrides,
  buildInstallConfig,
  buildTokenMap,
} from "../../src/lib/config/index.js";
import {
  buildManifestFiles, needsRendering,
} from "../../src/lib/classification.js";
import { getFrameworkVersion } from "../../src/lib/version.js";
import type { InitPromptResult } from "../../src/prompts/init-prompts.js";
import { DEFAULT_PROMPTS } from "../helpers/integration.js";
import { ARC_IGNORE_BLOCK } from "../helpers/arc-ignore-block.js";

const PROJECT_ROOT = resolve("/project");
const INTERNAL_TEMPLATE_ROOT = resolve("/internal-templates");

// --- Shared Fixtures ---

/** Default InitResult — override only what matters per test. */
function makeInitResult(overrides: Partial<InitResult> = {}): InitResult {
  return {
    filesWritten: ["README.md"],
    tools: ["claude"],
    team_mode: false,
    ...overrides,
  };
}

// --- isArcInstalled ---

describe("isArcInstalled", () => {
  it("returns false when .arc/system/arc-config.yml does not exist", async () => {
    const access = vi.fn().mockRejectedValue(new Error("ENOENT"));
    const result = await isArcInstalled(PROJECT_ROOT, access);
    expect(result).toBe(false);
    expect(access).toHaveBeenCalledWith(join(PROJECT_ROOT, ".arc/system/arc-config.yml"));
  });

  it("returns true when .arc/system/arc-config.yml exists", async () => {
    const access = vi.fn().mockResolvedValue(undefined);
    const result = await isArcInstalled(PROJECT_ROOT, access);
    expect(result).toBe(true);
  });
});

// --- buildConfigMap ---

describe("buildConfigMap", () => {
  const basePrompt: InitPromptResult = {
    project_name: "My App",
    tools: ["claude", "cursor"],
    pm_mode: "arc-in-git",
    team_mode: false,
  };

  it("maps pm_mode to pm.mode config key", () => {
    const config = buildConfigMap(basePrompt);
    expect(config["pm.mode"]).toBe("arc-in-git");
  });

  it("joins tools as comma-separated string", () => {
    const config = buildConfigMap(basePrompt);
    expect(config["tools"]).toBe("claude,cursor");
  });

  it("handles empty tools array", () => {
    const config = buildConfigMap({ ...basePrompt, tools: [] });
    expect(config["tools"]).toBe("");
  });

  it("handles single tool", () => {
    const config = buildConfigMap({ ...basePrompt, tools: ["codex"] });
    expect(config["tools"]).toBe("codex");
  });

  it("maps team_mode to team.mode config key", () => {
    const config = buildConfigMap({ ...basePrompt, team_mode: true });
    expect(config["team.mode"]).toBe("true");
  });
});

// --- buildConfigKeyOverrides ---

describe("buildConfigKeyOverrides", () => {
  it("maps pm_mode and team_mode", () => {
    const overrides = buildConfigKeyOverrides({ pm_mode: "arc-in-git", team_mode: true });
    expect(overrides).toEqual({ "pm.mode": "arc-in-git", "team.mode": "true" });
  });

  it("defaults team_mode to false", () => {
    const overrides = buildConfigKeyOverrides({ pm_mode: "none" });
    expect(overrides).toEqual({ "pm.mode": "none", "team.mode": "false" });
  });
});

// --- buildTokenMap ---

describe("buildTokenMap", () => {
  it("maps PROJECT_NAME from prompt result", () => {
    const tokens = buildTokenMap({
      project_name: "My App",
      tools: [],
      pm_mode: "none",
      team_mode: false,
    } as InitPromptResult);
    expect(tokens["PROJECT_NAME"]).toBe("My App");
  });

  it("does not include machine-local path tokens", () => {
    const tokens = buildTokenMap({
      project_name: "My App",
      tools: [],
      pm_mode: "none",
      team_mode: false,
    } as InitPromptResult);
    expect(tokens).not.toHaveProperty("REPO_ROOT");
  });
});

// --- buildInstallConfig ---

describe("buildInstallConfig", () => {
  it("stores portable install settings only", () => {
    const config = buildInstallConfig({
      project_name: "My App",
      pm_mode: "none",
      tools: ["claude"],
      team_mode: false,
    });

    expect(config).toEqual({
      project_name: "My App",
      pm_mode: "none",
      tools: ["claude"],
      team_mode: false,
    });
    expect(config).not.toHaveProperty("repo_root");
  });
});

describe("shipped install claims", () => {
  const externalSetup = "system/workflows/arc/initial-setup/03_configure-external-integration.md";
  const teamStrategy = "reference/strategies/arc/strategy-team-coordination.md";

  it.each(["none", "external", "arc-in-git"])("installs the appropriate files for pm.mode=%s", async (pm_mode) => {
    for (const team_mode of [false, true]) {
      const { installed } = await resolvePackagedInstall({ ...DEFAULT_PROMPTS, pm_mode, team_mode });
      const paths = installed.map(({ templatePath }) => templatePath);
      expect(paths.some((path) => path.startsWith("system/extensions/"))).toBe(false);
      expect(paths).toContain(teamStrategy);
      expect(paths.includes(externalSetup)).toBe(pm_mode === "external");
    }
  });

  it("ships every planning method required by the installed authoring workflows", async () => {
    const { installed } = await resolvePackagedInstall();
    const files = installed.map(({ templatePath }) => templatePath);
    expect(files).toContain("system/methods/classify-design-unit.md");
    expect(files).toContain("system/methods/route-discovered-work.md");
    expect(files).toContain("system/methods/assess-boundary-fit.md");
    expect(files).not.toContain("system/methods/assess-cohort-fit.md");
    expect(files).toContain("system/methods/assess-design-proportionality.md");
    expect(files).toContain("system/methods/assess-draft-readiness.md");
    expect(files).toContain("system/methods/adversarial-review.md");
    expect(files).toContain("system/methods/design-audit.md");
    expect(files).toContain("system/methods/disposition-report.md");
    expect(files).toContain("system/methods/review-model.md");
    expect(files).toContain("system/methods/review-chunking.md");
    expect(files).toContain("system/methods/resolve-planning-depth.md");
    expect(files).toContain("system/methods/source-grounding.md");
    expect(files).toContain("system/methods/spec-review.md");
    expect(files).toContain("system/methods/task-audit.md");
    expect(files).toContain("system/workflows/arc/draft-design.md");
  });

  it.each(["pull-request-format", "review-model", "planning-review", "code-review", "verification-review"])(
    "installs %s as Configurable in every configuration",
    async (name) => {
      for (const pm_mode of ["none", "external", "arc-in-git"]) {
        for (const team_mode of [false, true]) {
          const { installed } = await resolvePackagedInstall({ ...DEFAULT_PROMPTS, pm_mode, team_mode });
          expect(installed).toContainEqual(expect.objectContaining({
            templatePath: `system/methods/${name}.md`, classification: "Configurable",
          }));
          expect(installed).not.toContainEqual(expect.objectContaining({
            templatePath: "reference/templates/arc/design-unit/template-pull-request.md",
          }));
        }
      }
    },
  );

  it("ships residual evidence assessment in pm.mode=none as a configurable method", async () => {
    const { installed } = await resolvePackagedInstall();
    expect(installed).toContainEqual(expect.objectContaining({
      templatePath: "system/methods/assess-evidence-applicability.md", classification: "Configurable",
    }));
  });
});

describe("resolved package ownership", () => {
  it("classifies Scaffolded files", async () => {
    const { classifications } = await resolvePackagedInstall();
    expect(classifications.get("reference/PROJECT-PRD.template.md")).toBe("Scaffolded");
    expect(classifications.get("reference/TECHNICAL-OVERVIEW.template.md")).toBe("Scaffolded");
  });

  it("classifies Configurable files", async () => {
    const { classifications } = await resolvePackagedInstall();
    expect(classifications.get("system/arc-config.yml")).toBe("Configurable");
    expect(classifications.get("system/methods/assess-design-proportionality.md")).toBe("Configurable");
    expect(classifications.get("system/methods/assess-boundary-fit.md")).toBe("Configurable");
    expect(classifications.has("system/methods/assess-cohort-fit.md")).toBe(false);
    expect(classifications.get("system/methods/assess-draft-readiness.md")).toBe("Configurable");
    expect(classifications.get("system/methods/adversarial-review.md")).toBe("Configurable");
    expect(classifications.get("system/methods/classify-design-unit.md")).toBe("Configurable");
    expect(classifications.get("system/methods/route-discovered-work.md")).toBe("Configurable");
    expect(classifications.get("system/methods/commit-format.md")).toBe("Configurable");
    expect(classifications.get("system/methods/design-audit.md")).toBe("Configurable");
    expect(classifications.get("system/methods/review-chunking.md")).toBe("Configurable");
    expect(classifications.get("system/methods/resolve-planning-depth.md")).toBe("Configurable");
    expect(classifications.get("system/methods/source-grounding.md")).toBe("Configurable");
    expect(classifications.get("system/methods/spec-review.md")).toBe("Configurable");
    expect(classifications.get("system/methods/task-audit.md")).toBe("Configurable");
    expect(classifications.get("system/rules/DEV-RULES.PROJECT.md")).toBe("Configurable");
    expect(classifications.get("reference/agent-briefs/AGENT-BRIEF.PROJECT.template.md")).toBe("Configurable");
    expect(classifications.get("reference/QUICK-REFERENCE.template.md")).toBe("Configurable");
  });

  it("classifies framework-owned package files", async () => {
    const { classifications } = await resolvePackagedInstall();
    expect(classifications.get("README.md")).toBe("Framework");
    expect(classifications.get("system/rules/DEV-RULES.ARC.md")).toBe("Framework");
    expect(classifications.get("reference/agent-briefs/AGENT-BRIEF.ARC.md")).toBe("Framework");
    expect(classifications.get("system/workflows/arc/process-task-loop.template.md")).toBe("Framework");
    expect(classifications.get("system/methods/README.md")).toBe("Framework");
  });
});

// --- needsRendering ---

describe("needsRendering", () => {
  it("returns true for .template files", () => {
    expect(needsRendering("reference/PROJECT-PRD.template.md")).toBe(true);
    expect(needsRendering("system/workflows/arc/process-task-loop.template.md")).toBe(true);
  });

  it("returns false for non-template files", () => {
    expect(needsRendering("README.md")).toBe(false);
    expect(needsRendering("system/rules/DEV-RULES.ARC.md")).toBe(false);
    expect(needsRendering("system/arc-config.yml")).toBe(false);
  });
});

// --- buildManifestFiles ---

describe("buildManifestFiles", () => {
  it("records classification and pristine hash for rendered files", () => {
    const fileContents: Record<string, string> = {
      "README.md": "# Hello",
      "reference/TECHNICAL-OVERVIEW.md": "# Technical overview",
    };
    const recipe = makeClaimsTable([
      { target: "README.md", class: "Framework" },
      { target: "reference/TECHNICAL-OVERVIEW.template.md", class: "Scaffolded" },
    ]);
    const listing = ["README.md", "reference/TECHNICAL-OVERVIEW.template.md"];
    const entries = buildManifestFiles(fileContents, resolveInstallSet(recipe, listing, {}).installed);

    expect(entries).toStrictEqual({
      "README.md": { classification: "Framework", pristine_hash: expect.stringMatching(/^[a-f0-9]{64}$/) },
      "reference/TECHNICAL-OVERVIEW.md": {
        classification: "Scaffolded",
        pristine_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      },
    });
  });


});

// --- runInit (orchestrator) ---

/** Stub user template files for the internal templates directory. */
function userTemplateFiles(internalDir: string): Record<string, string> {
  return {
    [join(internalDir, "user", "SESSION-NOTES.md")]: "# Session Notes\n",
    [join(internalDir, "user", "WORKING-MEMORY.md")]: "# Working Memory\n",
    [join(internalDir, "user", "INBOX.USER.md")]: "# User Inbox\n",
  };
}

/** Helper: create a mock IOContext with a virtual filesystem. */
async function mockIO(files: Record<string, string> = {}): Promise<IOContext & { templateDir: string }> {
  const packageFiles = Object.fromEntries(Object.entries(files)
    .filter(([path]) => path.startsWith("/templates/"))
    .map(([path, content]) => [path.slice("/templates/".length), content]));
  const templateDir = await createTestPackage(packageFiles);
  const allFiles = {
    ...userTemplateFiles(INTERNAL_TEMPLATE_ROOT),
    ...files,
  };
  const written: Record<string, string> = {};
  const virtualFiles = new Map(Object.entries(allFiles));
  const ignoreIO = virtualIgnoreSetup(virtualFiles);
  return {
    templateDir,
    lstat: ignoreIO.lstat,
    writeEditorDocuments: async () => ({ ok: true, documents: [] }),
    readFile: vi.fn(async (path: string) => {
      if (virtualFiles.has(path)) return virtualFiles.get(path)!;
      if (path.startsWith(templateDir + sep)) return readFile(path, "utf-8");
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
    }),
    writeFile: vi.fn(async (path: string, content: string) => {
      written[path] = content;
      virtualFiles.set(path, content);
    }),
    mkdir: vi.fn(async () => undefined),
    access: vi.fn(async (path: string) => {
      if (path in allFiles) return;
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
    }),
    chmod: vi.fn(async () => undefined),
    exec: vi.fn(scriptGitExec([
      { match: { prefix: ["config", "--get"] }, responses: [{ failure: { exitCode: 1, stderr: "not found" } }] },
      { match: { prefix: [] }, responses: [{ stdout: "" }] },
    ]).exec),
    // Init lock primitives — default virtual behavior is "lock always free":
    // create resolves, release resolves. Contention tests override
    // exclusiveCreate to reject with an EEXIST error.
    exclusiveCreate: vi.fn(ignoreIO.exclusiveCreate),
    removeFile: vi.fn(async (path: string) => { virtualFiles.delete(path); }),
    _written: written,
  } as IOContext & { templateDir: string; _written: Record<string, string> };
}

describe("runInit", () => {

  const minimalRecipe = makeClaimsTable([
    { target: "README.md", class: "Framework" },
    { target: "system/arc-config.yml", class: "Configurable" },
  ]);

  it("installs CRLF hooks and shell scripts with LF while preserving non-executable bytes", async () => {
    const hook = "system/.internal/githooks/commit-msg";
    const script = "system/example.sh";
    const readme = "system/.internal/githooks/README.md";
    const crlf = "#!/bin/sh\r\nexit 0\r\n";
    const document = "# Hooks\r\n";
    const recipe = makeClaimsTable([hook, script, readme].map(target => ({ target, class: "Framework" })));
    const io = await mockIO({
      [`/templates/${hook}`]: crlf,
      [`/templates/${script}`]: crlf,
      [`/templates/${readme}`]: document,
    });

    await runInit({ ...boundStore(), cwd: PROJECT_ROOT, io, templateDir: io.templateDir, internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe, prompts: DEFAULT_PROMPTS, identityResult: "andrew" });

    for (const path of [hook, script]) {
      expect(io.writeFile).toHaveBeenCalledWith(join(PROJECT_ROOT, ".arc", path), "#!/bin/sh\nexit 0\n");
    }
    expect(io.writeFile).toHaveBeenCalledWith(join(PROJECT_ROOT, ".arc", readme), document);
  });

  it("fresh mode: renders .template files with tokens, copies others as-is", async () => {
    const recipe = makeClaimsTable([
      { target: "README.template.md", class: "Framework" },
      { target: "system/arc-config.yml", class: "Configurable" },
    ]);
    const templateFiles: Record<string, string> = {
      "/templates/README.template.md": "# {{PROJECT_NAME}}",
      "/templates/system/arc-config.yml": "pm.mode: none\nbranch.base: main",
    };
    const io = await mockIO(templateFiles);

    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: DEFAULT_PROMPTS,
      identityResult: "andrew",
    });

    const writeCalls = (io.writeFile as ReturnType<typeof vi.fn>).mock.calls;

    // .template file rendered with token and suffix stripped
    const readmeWrite = writeCalls.find(
      (c) => c[0] === join(PROJECT_ROOT, ".arc/README.md"),
    );
    expect(readmeWrite).toBeDefined();
    expect(readmeWrite![1]).toBe("# Test Project");

    // arc-config.yml written with programmatic overrides (not token rendering)
    const configWrite = writeCalls.find(
      (c) => c[0] === join(PROJECT_ROOT, ".arc/system/arc-config.yml"),
    );
    expect(configWrite).toBeDefined();
    expect(configWrite![1]).toContain("pm.mode: none");
  });

  it("fresh mode: copies non-template files without rendering tokens", async () => {
    const templateFiles: Record<string, string> = {
      "/templates/README.md": "# {{PROJECT_NAME}}",
      "/templates/system/arc-config.yml": "pm.mode: none\nbranch.base: main",
    };
    const io = await mockIO(templateFiles);
    const noToolsPrompts = { ...DEFAULT_PROMPTS, tools: [] as string[] };

    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe: minimalRecipe,
      prompts: noToolsPrompts,
      identityResult: "andrew",
    });

    const writeCalls = (io.writeFile as ReturnType<typeof vi.fn>).mock.calls;
    const readmeWrite = writeCalls.find(
      (c) => c[0] === join(PROJECT_ROOT, ".arc/README.md"),
    );
    expect(readmeWrite).toBeDefined();
    // Token left as-is — README.md has no .template suffix
    expect(readmeWrite![1]).toBe("# {{PROJECT_NAME}}");
  });

  it("fresh mode: strips .template from output filenames", async () => {
    const recipe = literalClaims(["reference/PROJECT-PRD.template.md"], "Scaffolded");
    const io = await mockIO({
      "/templates/reference/PROJECT-PRD.template.md": "# Meta PRD",
    });

    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: DEFAULT_PROMPTS,
      identityResult: "andrew",
    });

    const writeCalls = (io.writeFile as ReturnType<typeof vi.fn>).mock.calls;
    const metaPrdWrite = writeCalls.find(
      (c) => c[0] === join(PROJECT_ROOT, ".arc/reference/PROJECT-PRD.md"),
    );
    expect(metaPrdWrite).toBeDefined();
  });

  it("fresh mode: rejects an escaping claim before filesystem effects", async () => {
    const tablePath = "/package/init-recipe.json";
    const io = await mockIO({});
    const recipe = loadRecipeFile(tablePath, async () => JSON.stringify({
      prompts: [], claims: [{ target: "../outside.template.md", class: "Framework" }],
    }));

    await expect(recipe.then((table) => runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe: table,
      prompts: DEFAULT_PROMPTS,
      identityResult: "andrew",
    }))).rejects.toMatchObject({ code: "RECIPE_INVALID" });
    expect(io.exclusiveCreate).not.toHaveBeenCalled();
    expect(io.removeFile).not.toHaveBeenCalled();
    expect(io.readFile).not.toHaveBeenCalled();
    expect(io.writeFile).not.toHaveBeenCalled();
  });

  it("fresh mode: rejects colliding template outputs before acquiring the init lock", async () => {
    const recipe = literalClaims(["reference/foo.md", "reference/foo.template.md"]);
    const io = await mockIO({ "/templates/reference/foo.md": "", "/templates/reference/foo.template.md": "" });

    await expect(runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: DEFAULT_PROMPTS,
      identityResult: "andrew",
    })).rejects.toMatchObject({ code: "layout.invalid-template-path" });
    expect(io.exclusiveCreate).not.toHaveBeenCalled();
    expect(io.removeFile).not.toHaveBeenCalled();
    expect(io.readFile).not.toHaveBeenCalled();
    expect(io.writeFile).not.toHaveBeenCalled();
  });

  it("fresh mode: stores identity via git config", async () => {
    const io = await mockIO({
      "/templates/README.md": "# hi",
      "/templates/system/arc-config.yml": "pm.mode: none",
    });

    const recipe = minimalRecipe;

    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: DEFAULT_PROMPTS,
      identityResult: "andrew",
    });

    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls;
    const identitySet = execCalls.find(
      (c) => c[1]?.[0] === "config" && c[1]?.[1] === "--local" && c[1]?.[2] === "arc.identity",
    );
    expect(identitySet).toBeDefined();
    expect(identitySet![1][3]).toBe("andrew");
  });

  it("fresh mode: sets arc.role to maintainer via git config", async () => {
    const io = await mockIO({
      "/templates/README.md": "# hi",
      "/templates/system/arc-config.yml": "pm.mode: none",
    });

    const recipe = minimalRecipe;

    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: DEFAULT_PROMPTS,
      identityResult: "andrew",
    });

    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls;
    const roleSet = execCalls.find(
      (c) => c[1]?.[0] === "config" && c[1]?.[1] === "--local" && c[1]?.[2] === "arc.role",
    );
    expect(roleSet).toBeDefined();
    expect(roleSet![1][3]).toBe("maintainer");
  });

  it("fresh mode: generates the claimed skill for each selected tool", async () => {
    const sources = skillSourceFixtures(["arc-workflow"]);
    const skillPath = "arc-workflow/SKILL.md";
    const sourcePath = `system/.internal/skills/${skillPath}`;
    const io = await mockIO({
      "/templates/README.md": "# hi",
      "/templates/system/arc-config.yml": "pm.mode: none",
      ...Object.fromEntries(Object.entries(sources).map(([path, content]) => [`/templates/${path}`, content])),
    });
    const recipe = makeClaimsTable([
      ...minimalRecipe.claims.map(({ target, class: classification }) => ({ target, class: classification })),
      { target: sourcePath, class: "Framework" },
    ]);

    const result = await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: { ...DEFAULT_PROMPTS, tools: ["claude", "cursor"] },
      identityResult: "andrew",
    });

    expect(result!.tools).toEqual(["claude", "cursor"]);

    expect(await io.readFile(join(PROJECT_ROOT, ".claude", "skills", skillPath))).toBe(sources[sourcePath]);
    expect(await io.readFile(join(PROJECT_ROOT, ".agents", "skills", skillPath))).toBe(sources[sourcePath]);
    const gitignore = await io.readFile(join(PROJECT_ROOT, ".gitignore"));
    expect(gitignore).toContain(".claude/skills/arc-*/");
    expect(gitignore).toContain(".agents/skills/arc-*/");
  });

  it("returns null when prompts is null (user cancelled)", async () => {
    const io = await mockIO({});

    const result = await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe: minimalRecipe,
      prompts: null,
      identityResult: null,
    });

    expect(result).toBeNull();
  });

  it("fresh mode: writes .arc-manifest.json with file inventory", async () => {
    const io = await mockIO({
      "/templates/README.md": "# {{PROJECT_NAME}}",
      "/templates/system/arc-config.yml": "pm.mode: none",
    });
    const recipe = minimalRecipe;

    atomicWriteJson.mockClear();
    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: DEFAULT_PROMPTS,
      identityResult: "andrew",
    });

    // Manifest written via atomicWriteJson (not io.writeFile)
    const calls = (atomicWriteJson.mock.calls as unknown as [string, unknown][]);
    const manifestCall = calls.find(
      (c) => c[0].endsWith("manifest.json"),
    );
    expect(manifestCall).toBeDefined();

    const manifest = manifestCall![1] as Record<string, unknown>;
    expect(manifest.framework_version).toBe(getFrameworkVersion());
    expect(manifest.install_config).toEqual({
      project_name: "Test Project",
      pm_mode: "none",
      tools: ["claude"],
      team_mode: false,
    });

    const files = manifest.files as Record<string, { classification: string; pristine_hash: string }>;
    expect(files["README.md"]).toBeDefined();
    expect(files["README.md"]!.classification).toBe("Framework");
    expect(files["README.md"]!.pristine_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(files["system/arc-config.yml"]!.classification).toBe("Configurable");
  });

  it("fresh mode: writes pristine.json with Framework and Configurable content", async () => {
    const io = await mockIO({
      "/templates/README.md": "# framework file",
      "/templates/system/arc-config.yml": "pm.mode: none",
      "/templates/reference/PROJECT-PRD.template.md": "# scaffolded",
    });
    const recipe = makeClaimsTable([
      { target: "README.md", class: "Framework" },
      { target: "system/arc-config.yml", class: "Configurable" },
      { target: "reference/PROJECT-PRD.template.md", class: "Scaffolded" },
    ]);

    atomicWriteJson.mockClear();
    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: DEFAULT_PROMPTS,
      identityResult: "andrew",
    });

    // Pristine written via atomicWriteJson (not io.writeFile)
    const pristineCalls = (atomicWriteJson.mock.calls as unknown as [string, unknown][]);
    const pristineCall = pristineCalls.find(
      (c) => c[0].endsWith("pristine.json"),
    );
    expect(pristineCall).toBeDefined();

    const pristineStore = pristineCall![1] as Record<string, string>;

    // Framework file included in pristine store
    expect(pristineStore["README.md"]).toBe("# framework file");

    // Configurable file included in pristine store
    expect(pristineStore["system/arc-config.yml"]).toBeDefined();

    // Scaffolded file NOT in pristine store
    expect(pristineStore["reference/PROJECT-PRD.md"]).toBeUndefined();
  });

  it("fresh mode: returns correct filesWritten and tools for message building", async () => {
    const io = await mockIO({
      "/templates/README.md": "# hi",
      "/templates/system/arc-config.yml": "pm.mode: none",
    });
    const recipe = minimalRecipe;

    const result = await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: { ...DEFAULT_PROMPTS, tools: ["claude", "cursor"] },
      identityResult: "andrew",
    });

    expect(result).not.toBeNull();
    expect(result!.filesWritten).toHaveLength(2);
    expect(result!.tools).toEqual(["claude", "cursor"]);
  });

  it("fresh mode: writes ARC's managed .ignore block", async () => {
    const io = await mockIO({ "/templates/README.md": "# hi", "/templates/system/arc-config.yml": "pm.mode: none" });
    const files = new Map<string, string>();
    const write = io.writeFile;
    (io as { writeFile: typeof write }).writeFile = async (path, content) => {
      files.set(path, content);
      await write(path, content);
    };

    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT, io, templateDir: io.templateDir, internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe: minimalRecipe,
      prompts: DEFAULT_PROMPTS, identityResult: "andrew",
    });

    expect(files.get(join(PROJECT_ROOT, ".ignore"))).toBe(`${ARC_IGNORE_BLOCK}\n`);
  });

  it("fresh mode: sets up git integration (gitignore, hooks)", async () => {
    const existingGitignore = "node_modules/\n";
    const io = await mockIO({
      "/templates/README.md": "# hi",
      "/templates/system/arc-config.yml": "pm.mode: none",
      // Provide existing gitignore for append operations
      [join(PROJECT_ROOT, ".gitignore")]: existingGitignore,
    });

    // Override readFile to return existing file for gitignore
    const origReadFile = io.readFile;
    (io as { readFile: typeof origReadFile }).readFile = vi.fn(async (path: string) => {
      if (path === join(PROJECT_ROOT, ".gitignore")) return existingGitignore;
      return origReadFile(path);
    });

    const recipe = minimalRecipe;

    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: { ...DEFAULT_PROMPTS, pm_mode: "arc-in-git" },
      identityResult: "andrew",
    });

    const writeCalls = (io.writeFile as ReturnType<typeof vi.fn>).mock.calls;
    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls as [string, string[]][];

    // .gitignore updated with pristine.json and user/*/ entries
    const gitignoreWrite = writeCalls.find(
      (c) => c[0] === join(PROJECT_ROOT, ".gitignore"),
    );
    expect(gitignoreWrite).toBeDefined();
    expect(gitignoreWrite![1]).toContain(".arc/system/.internal/pristine.json");

    // git config core.hooksPath
    const hooksPath = execCalls.find(
      (c) => c[1]?.includes("core.hooksPath"),
    );
    expect(hooksPath).toBeDefined();
    expect(hooksPath![1]).toContain(".arc/system/.internal/githooks");
  });

  // --- init lock ---

  /** Build an EEXIST error, as `exclusiveCreateFile` rejects with when the lock path exists. */
  function lockHeldError(): NodeJS.ErrnoException {
    return Object.assign(new Error("EEXIST: file already exists"), { code: "EEXIST" });
  }

  it("lock held, not installed: rejects with INIT_IN_PROGRESS and writes no install output", async () => {
    const io = await mockIO({
      "/templates/README.md": "# hi",
      "/templates/system/arc-config.yml": "pm.mode: none",
    });
    (io.exclusiveCreate as ReturnType<typeof vi.fn>).mockRejectedValueOnce(lockHeldError());

    const recipe = minimalRecipe;

    await expect(
      runInit({ ...boundStore(),
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
        recipe,
        prompts: DEFAULT_PROMPTS,
        identityResult: "andrew",
      }),
    ).rejects.toMatchObject({ code: "INIT_IN_PROGRESS" });

    expect(io.writeFile).not.toHaveBeenCalled();
  });

  it("lock held: rejects with INIT_IN_PROGRESS even when arc-config.yml already exists", async () => {
    // A held lock means installed state is indeterminate (the holder may have
    // written arc-config.yml mid-install), so contention never reports
    // ALREADY_INSTALLED — a retry after the lock clears detects it instead.
    const io = await mockIO({
      "/templates/README.md": "# hi",
      "/templates/system/arc-config.yml": "pm.mode: none",
      // Present at the arc-config path so isArcInstalled's access check resolves.
      [join(PROJECT_ROOT, ".arc/system/arc-config.yml")]: "pm.mode: none",
    });
    (io.exclusiveCreate as ReturnType<typeof vi.fn>).mockRejectedValueOnce(lockHeldError());

    const recipe = minimalRecipe;

    await expect(
      runInit({ ...boundStore(),
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
        recipe,
        prompts: DEFAULT_PROMPTS,
        identityResult: "andrew",
      }),
    ).rejects.toMatchObject({ code: "INIT_IN_PROGRESS" });
  });

  it("successful init removes the lock file", async () => {
    const io = await mockIO({
      "/templates/README.md": "# hi",
      "/templates/system/arc-config.yml": "pm.mode: none",
    });

    const recipe = minimalRecipe;

    await runInit({ ...boundStore(),
      cwd: PROJECT_ROOT,
      io,
      templateDir: io.templateDir,
      internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
      recipe,
      prompts: DEFAULT_PROMPTS,
      identityResult: "andrew",
    });

    expect(io.exclusiveCreate).toHaveBeenCalledWith(
      join(PROJECT_ROOT, ".arc-init.lock"),
      expect.any(String),
    );
    expect(io.removeFile).toHaveBeenCalledWith(join(PROJECT_ROOT, ".arc-init.lock"));
  });

  it("failed init still removes the lock file", async () => {
    const io = await mockIO({
      "/templates/README.md": "# hi",
      "/templates/system/arc-config.yml": "pm.mode: none",
    });
    (io.writeFile as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("disk full"));

    const recipe = minimalRecipe;

    await expect(
      runInit({ ...boundStore(),
        cwd: PROJECT_ROOT,
        io,
        templateDir: io.templateDir,
        internalTemplateDir: INTERNAL_TEMPLATE_ROOT,
        recipe,
        prompts: DEFAULT_PROMPTS,
        identityResult: "andrew",
      }),
    ).rejects.toThrow("disk full");

    expect(io.removeFile).toHaveBeenCalledWith(join(PROJECT_ROOT, ".arc-init.lock"));
  });
});

// --- buildPostInitMessage ---

describe("buildPostInitMessage", () => {
  it("shows file count in summary line", () => {
    const msg = buildPostInitMessage(makeInitResult({
      filesWritten: ["README.md", "system/arc-config.yml", "system/methods/commit-format.md"],
    }));

    expect(msg).toContain("ARC installed in .arc/ (3 files)");
  });

  it("includes skill restart path when tools are selected", () => {
    const msg = buildPostInitMessage(makeInitResult());

    expect(msg).toContain("/arc-setup skill is available, then run it");
  });

  it("shows direct prompt path when no tools are selected", () => {
    const msg = buildPostInitMessage(makeInitResult({ tools: [] }));

    expect(msg).not.toContain("/arc-setup");
    expect(msg).toContain("paste this prompt");
  });

  it("always includes the fallback prompt with correct files", () => {
    const msg = buildPostInitMessage(makeInitResult({ tools: ["claude", "cursor"] }));

    expect(msg).toContain("AGENT-BRIEF.ARC.md");
    expect(msg).toContain("01_verify-and-configure.md");
  });

  it("does not reference AGENT-BRIEF.PROJECT.md", () => {
    const msg = buildPostInitMessage(makeInitResult());

    expect(msg).not.toContain("AGENT-BRIEF.PROJECT");
  });

  it("handles single-file install", () => {
    const msg = buildPostInitMessage(makeInitResult({ tools: [] }));

    expect(msg).toContain("(1 file)");
  });

  it("includes team coordination guidance when team mode enabled", () => {
    const msg = buildPostInitMessage(makeInitResult({ team_mode: true }));

    expect(msg).toContain("Team mode enabled");
    expect(msg).toContain("arc join");
  });

  it.each([
    ["local review is the default", /runs locally by default.*evaluator in a fresh context \(delegated-agent\)/u],
    ["what review reaches", /design unit delivered as one change, and a changed Errand under branch\.protection: full\. An Errand under partial protection is not reviewed/u],
    ["the off value and what it leaves", /review\.standard_sources: \[\] turns standard review off\. A review already under way can still stop the work.*stored hosted reservation keeps it/u],
    ["how hosted review is added", /add coderabbit-pr or codex-pr to the list\. Each needs its provider and a pull request/u],
    ["the settings for private delivery plans", /before the first review, set \[\] at any review scope, or list a hosted source ahead of delegated-agent and run the review whole-target/u],
    ["the origin and host access review needs", /an origin that names a repository, reachable from here, and an authenticated gh/u],
  ])("states %s", (_point, statement) => {
    const prose = buildPostInitMessage(makeInitResult()).replace(/\s+/gu, " ");

    expect(prose).toMatch(statement);
  });

  it("omits team guidance when team mode disabled", () => {
    const msg = buildPostInitMessage(makeInitResult());

    expect(msg).not.toContain("Team mode");
  });
});
