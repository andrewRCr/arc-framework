import { join, resolve } from "node:path";
import { createTestPackage, literalClaims, makeClaimsTable } from "../../helpers/claims-table.js";
import { describe, expect, it, vi } from "vitest";

import {
  createMarkdownAuthority,
  planFrameworkProjection,
  prepareExplicitMarkdownFormat,
  prepareFrameworkProjection,
  planExplicitMarkdownFormat,
  validateMarkdownPath,
} from "../../../src/lib/markdown/index.js";
import type { Manifest } from "../../../src/lib/types.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const recipe = makeClaimsTable([]);
const manifest: Manifest = {
  schema_version: 1,
  framework_version: "test",
  installed_at: "2026-07-20",
  install_config: { project_name: "Demo", pm_mode: "arc-in-git", tools: [] },
  files: {},
};

describe("explicit Markdown format planning", () => {
  it("routes ordinary tables and managed meta tables without mutating files", async () => {
    const authority = createMarkdownAuthority({ recipe, listing: [], manifest, existingPaths: new Set() });
    const contents = new Map([
      ["docs/table.md", "| A |\n| - |\n| 表 |\n"],
      [
        ".arc/active/meta-demo.md",
        [
          "# Metadata: demo",
          "",
          "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
          "| --- | --- | --- | --- | --- |",
          "| `Active` | `andrew` | `feat/demo` | `Heavy` | `P1` |",
          "",
          "- **Cohort:** [none]",
          "",
          "---",
          "",
        ].join("\n"),
      ],
    ]);
    const readBytes = vi.fn(async (path: string) => encoder.encode(contents.get(path) ?? ""));
    const plan = await planExplicitMarkdownFormat({
      root: "/repo",
      paths: [validateMarkdownPath("docs/table.md"), validateMarkdownPath(".arc/active/meta-demo.md")],
      authority,
      manifest,
      readBytes,
    });

    expect(plan.operation).toBe("format-explicit");
    expect(plan.files.map(({ path, source }) => [path, source])).toEqual([
      ["docs/table.md", "gfm-table"],
      [".arc/active/meta-demo.md", "meta-core"],
    ]);
    expect(plan.files.every(({ changed }) => changed)).toBe(true);
    expect(decoder.decode(plan.files[0]?.bytes)).toContain("| 表 |");
    expect(readBytes).toHaveBeenCalledTimes(2);
  });

  it("formats an installed Framework source then projects stored tokens and conditionals", async () => {
    const listing = ["reference/demo.template.md"];
    const frameworkRecipe = literalClaims(listing);
    const frameworkManifest: Manifest = {
      ...manifest,
      install_config: { project_name: "Demo Project", pm_mode: "arc-in-git", tools: [] },
      files: {},
    };
    const authority = createMarkdownAuthority({
      recipe: frameworkRecipe, listing,
      manifest: frameworkManifest,
      existingPaths: new Set([".arc/reference/demo.md"]),
    });
    const sourcePath = validateMarkdownPath("packages/arc-framework/arc/reference/demo.template.md");
    const outputPath = validateMarkdownPath(".arc/reference/demo.md");
    const source = [
      "# {{PROJECT_NAME}}",
      "",
      "<!-- arc:if pm.mode == arc-in-git -->",
      "| A |",
      "| - |",
      "| 表 |",
      "<!-- arc:endif -->",
      "",
    ].join("\n");
    const contents = new Map([[sourcePath, source], [outputPath, "stale rendered bytes\n"]]);
    const plan = await planExplicitMarkdownFormat({
      root: "/repo",
      paths: [sourcePath],
      authority,
      manifest: frameworkManifest,
      readBytes: async (path) => encoder.encode(contents.get(path) ?? ""),
    });

    expect(plan.files.map(({ path, source: kind }) => [path, kind])).toEqual([
      [sourcePath, "gfm-table"],
      [outputPath, "framework-projection"],
    ]);
    expect(decoder.decode(plan.files[0]?.bytes)).toContain("{{PROJECT_NAME}}");
    expect(decoder.decode(plan.files[1]?.bytes)).toContain("# Demo Project");
    expect(decoder.decode(plan.files[1]?.bytes)).not.toContain("arc:if");
  });

  it("formats a package Framework source outside the current recipe without projecting", async () => {
    const authority = createMarkdownAuthority({ recipe, listing: [], manifest, existingPaths: new Set() });
    const path = validateMarkdownPath("packages/arc-framework/arc/reference/source-only.md");
    const plan = await planExplicitMarkdownFormat({
      root: "/repo",
      paths: [path],
      authority,
      manifest,
      readBytes: async () => encoder.encode("| A |\n| - |\n| 表 |\n"),
    });

    expect(plan.files).toHaveLength(1);
    expect(plan.files[0]).toMatchObject({ path, source: "gfm-table" });
  });

  it("projects only explicit installed Framework sources without treating outputs as source", async () => {
    const listing = ["reference/demo.md"];
    const frameworkRecipe = literalClaims(listing);
    const authority = createMarkdownAuthority({
      recipe: frameworkRecipe, listing,
      manifest,
      existingPaths: new Set([".arc/reference/demo.md"]),
    });
    const source = validateMarkdownPath("packages/arc-framework/arc/reference/demo.md");
    const output = validateMarkdownPath(".arc/reference/demo.md");
    const readBytes = vi.fn(async (path: string) => encoder.encode(path === source ? "# Source\n" : "# Output\n"));
    const plan = await planFrameworkProjection({
      root: "/repo",
      paths: [source],
      authority,
      manifest,
      readBytes,
    });

    expect(decoder.decode(plan.files[0]?.bytes)).toBe("# Source\n");
    await expect(planFrameworkProjection({
      root: "/repo",
      paths: [output],
      authority,
      manifest,
      readBytes,
    })).rejects.toMatchObject({ code: "markdown.projection-refused" });
    expect(readBytes).toHaveBeenCalledTimes(2);
  });

  it.each([
    "packages/arc-framework/arc/reference/QUICK-REFERENCE.template.md",
    "packages/arc-framework/arc/reference/PROJECT-PRD.template.md",
    ".arc/reference/demo.md",
    "docs/project-owned.md",
    "packages/arc-framework/arc/reference/source-only.md",
  ])("refuses non-installed-Framework projection input %s before reading content", async (rawPath) => {
    const frameworkRecipe = makeClaimsTable([
      { target: "reference/demo.md", class: "Framework" },
      { target: "reference/QUICK-REFERENCE.template.md", class: "Configurable" },
      { target: "reference/PROJECT-PRD.template.md", class: "Scaffolded" },
    ]);
    const listing = frameworkRecipe.claims.map(({ target }) => target);
    const authority = createMarkdownAuthority({
      recipe: frameworkRecipe, listing,
      manifest,
      existingPaths: new Set([
        ".arc/reference/demo.md",
        ".arc/reference/QUICK-REFERENCE.md",
        ".arc/reference/PROJECT-PRD.md",
      ]),
    });
    const readBytes = vi.fn();

    await expect(planFrameworkProjection({
      root: "/repo",
      paths: [validateMarkdownPath(rawPath)],
      authority,
      manifest,
      readBytes,
    })).rejects.toMatchObject({ code: "markdown.projection-refused" });
    expect(readBytes).not.toHaveBeenCalled();
  });

  it("resolves every authority route before the first selected content read", async () => {
    const readBytes = vi.fn(async () => encoder.encode("| A |\n| - |\n| longer |\n"));
    const regularFile = {
      isFile: () => true,
      isDirectory: () => false,
      isSymbolicLink: () => false,
    };
    const directory = {
      isFile: () => false,
      isDirectory: () => true,
      isSymbolicLink: () => false,
    };

    const root = await createTestPackage({ "packages/arc-framework/arc/unclaimed.txt": "" });
    const inputs = {
      root,
      exec: vi.fn(async (_command: string, args: string[]) => ({
        stdout: args.includes("--absolute-git-dir") ? join(root, ".git")
          : args.includes("--git-common-dir") ? ".git" : "tracked",
      })),
      lstat: vi.fn(async (path: string) => path.endsWith(".md") ? regularFile : directory),
      realpath: vi.fn(async (path: string) => path),
      readText: vi.fn(async (path: string) => path.endsWith("manifest.json")
        ? JSON.stringify(manifest)
        : JSON.stringify(recipe)),
      readBytes,
    };
    await expect(prepareExplicitMarkdownFormat({ ...inputs, paths: ["docs/table.md", ".arc/backlog/ROADMAP.md"] }))
      .rejects.toMatchObject({
      code: "markdown.derived-readiness",
      whatToDo: "Omit the derived file at .arc/backlog/ROADMAP.md and retry any remaining paths.",
    });
    expect(readBytes).not.toHaveBeenCalled();

    const retried = await prepareExplicitMarkdownFormat({ ...inputs, paths: ["docs/table.md"] });
    expect(retried.files).toMatchObject([{ path: "docs/table.md", source: "gfm-table", changed: true }]);
    expect(decoder.decode(retried.files[0]?.bytes)).toContain("| longer |");
  });

  it.each([
    ["table formatting", prepareExplicitMarkdownFormat],
    ["Framework rendering", prepareFrameworkProjection],
  ])("rejects an implicit Framework output with a symlinked ancestor during %s", async (_name, prepare) => {
    const listing = ["reference/demo.md"];
    const frameworkRecipe = literalClaims(listing);
    const root = await createTestPackage({ "packages/arc-framework/arc/reference/demo.md": "# Demo\n" });
    const regularFile = {
      isFile: () => true,
      isDirectory: () => false,
      isSymbolicLink: () => false,
    };
    const directory = {
      isFile: () => false,
      isDirectory: () => true,
      isSymbolicLink: () => false,
    };
    const symbolicLink = {
      isFile: () => false,
      isDirectory: () => false,
      isSymbolicLink: () => true,
    };
    const readBytes = vi.fn();

    await expect(prepare({
      root,
      paths: ["packages/arc-framework/arc/reference/demo.md"],
      exec: vi.fn(async (_command: string, args: string[]) => ({
        stdout: args.includes("--absolute-git-dir") ? join(root, ".git")
          : args.includes("--git-common-dir") ? ".git" : "tracked",
      })),
      lstat: vi.fn(async (path: string) => {
        if (path === join(root, ".arc", "reference")) return symbolicLink;
        return path.endsWith(".md") ? regularFile : directory;
      }),
      realpath: vi.fn(async (path: string) => path),
      readText: vi.fn(async (path: string) => path.endsWith("manifest.json")
        ? JSON.stringify(manifest)
        : JSON.stringify(frameworkRecipe)),
      readBytes,
    })).rejects.toMatchObject({ code: "markdown.symlink" });
    expect(readBytes).not.toHaveBeenCalled();
  });

  it.each([
    ["table formatting", prepareExplicitMarkdownFormat],
    ["Framework rendering", prepareFrameworkProjection],
  ])("rejects an implicit Framework output outside the repository during %s", async (_name, prepare) => {
    const listing = ["reference/demo.md"];
    const frameworkRecipe = literalClaims(listing);
    const root = await createTestPackage({ "packages/arc-framework/arc/reference/demo.md": "# Demo\n" });
    const regularFile = {
      isFile: () => true,
      isDirectory: () => false,
      isSymbolicLink: () => false,
    };
    const directory = {
      isFile: () => false,
      isDirectory: () => true,
      isSymbolicLink: () => false,
    };
    const readBytes = vi.fn();

    await expect(prepare({
      root,
      paths: ["packages/arc-framework/arc/reference/demo.md"],
      exec: vi.fn(async (_command: string, args: string[]) => ({
        stdout: args.includes("--absolute-git-dir") ? join(root, ".git")
          : args.includes("--git-common-dir") ? ".git" : "tracked",
      })),
      lstat: vi.fn(async (path: string) => path.endsWith(".md") ? regularFile : directory),
      realpath: vi.fn(async (path: string) => path === join(root, ".arc", "reference", "demo.md")
        ? resolve(root, "..", "outside", "demo.md")
        : path),
      readText: vi.fn(async (path: string) => path.endsWith("manifest.json")
        ? JSON.stringify(manifest)
        : JSON.stringify(frameworkRecipe)),
      readBytes,
    })).rejects.toMatchObject({ code: "markdown.outside-repository" });
    expect(readBytes).not.toHaveBeenCalled();
  });
});


describe("prose format planning", () => {
  const original = Array.from({ length: 30 }, () => "word").join(" ") + "\n";
  const wrapped = Array.from({ length: 24 }, () => "word").join(" ") + "\n"
    + Array.from({ length: 6 }, () => "word").join(" ") + "\n";

  it("rewraps ordinary and managed-meta prose while retaining the meta core table bytes", async () => {
    const authority = createMarkdownAuthority({ recipe, listing: [], manifest, existingPaths: new Set() });
    const core = ["# Metadata: demo", "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --- | --- | --- | --- | --- |",
      "| `Active` | `andrew` | `feat/demo` | `Heavy` | `P1` |", "",
      "- **Cohort:** [none]", "", "---", "", "## Completion Notes", "", ""].join("\n");
    const contents = new Map([["notes.md", original], [".arc/active/meta-demo.md", core + original]]);
    const plan = await planExplicitMarkdownFormat({ root: "/repo",
      paths: [...contents.keys()].map(validateMarkdownPath), authority, manifest, prose: {},
      readBytes: async path => encoder.encode(contents.get(path) ?? "") });
    expect(plan.files.map(file => file.source)).toEqual(["prose", "prose"]);
    expect(decoder.decode(plan.files[0]?.bytes)).toBe(wrapped);
    expect(decoder.decode(plan.files[1]?.bytes)).toBe(core + wrapped);
    expect(contents.get("notes.md")).toBe(original);
    expect(contents.get(".arc/active/meta-demo.md")).toBe(core + original);
  });

  it("projects a formatted Framework source through the stored install configuration", async () => {
    const source = validateMarkdownPath("packages/arc-framework/arc/reference/demo.template.md");
    const output = validateMarkdownPath(".arc/reference/demo.md");
    const authority = createMarkdownAuthority({ recipe: literalClaims(["reference/demo.template.md"]),
      listing: ["reference/demo.template.md"],
      manifest, existingPaths: new Set([output]) });
    const contents = new Map([[source, "# {{PROJECT_NAME}}\n\n" + original], [output, "stale bytes\n"]]);
    const plan = await planExplicitMarkdownFormat({ root: "/repo", paths: [source], authority, manifest, prose: {},
      readBytes: async path => encoder.encode(contents.get(path) ?? "") });
    expect(plan.files.map(file => [file.path, file.source])).toEqual([[source, "prose"], [output, "framework-projection"]]);
    expect(decoder.decode(plan.files[0]?.bytes)).toBe("# {{PROJECT_NAME}}\n\n" + wrapped);
    expect(decoder.decode(plan.files[1]?.bytes)).toBe("# Demo\n\n" + wrapped);
  });

  it("refuses an ambiguous multi-file line selection and succeeds after selecting one file", async () => {
    const authority = createMarkdownAuthority({ recipe, listing: [], manifest, existingPaths: new Set() });
    const options = { root: "/repo", paths: [validateMarkdownPath("one.md"), validateMarkdownPath("two.md")],
      authority, manifest, prose: { line: 1 }, readBytes: async () => encoder.encode(original) };
    await expect(planExplicitMarkdownFormat(options)).rejects.toThrow("exactly one");
    const repaired = await planExplicitMarkdownFormat({ ...options, paths: [validateMarkdownPath("one.md")] });
    expect(decoder.decode(repaired.files[0]?.bytes)).toBe(wrapped);
  });
});
