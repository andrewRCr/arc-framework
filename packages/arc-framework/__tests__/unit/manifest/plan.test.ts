import { describe, test, expect } from "vitest";
import { buildChangePlan } from "../../../src/lib/manifest/plan.js";
import { hashContent } from "../../../src/lib/manifest/hash.js";
import { readManifest } from "../../../src/lib/manifest/store.js";
import { LayoutError, resolveTemplateOutputBindings } from "../../../src/lib/layout/index.js";
import { literalClaims, makeClaimsTable } from "../../helpers/claims-table.js";
import { resolveInstallSet } from "../../../src/lib/template/claims-resolution.js";
import type { Classification, Manifest, FileEntry } from "../../../src/lib/types.js";

// --- Helpers ---

function makeManifest(
  files: Record<string, FileEntry>,
  overrides?: Partial<Manifest>,
): Manifest {
  return {
    schema_version: 1,
    framework_version: "1.0.0",
    installed_at: "2026-01-01T00:00:00Z",
    install_config: {
      project_name: "test",
      pm_mode: "none",
      tools: ["claude"],
    },
    files,
    ...overrides,
  };
}

function frameworkEntry(): FileEntry {
  return { classification: "Framework", pristine_hash: "abc123" };
}

function configurableEntry(): FileEntry {
  return { classification: "Configurable", pristine_hash: "def456" };
}

function scaffoldedEntry(): FileEntry {
  return { classification: "Scaffolded" };
}

function resolved(templatePaths: string[]) {
  const recipe = makeClaimsTable(templatePaths.map((target) => ({
    target,
    class: target.endsWith(".template.md") ? "Scaffolded" : target.endsWith(".yml") ? "Configurable" : "Framework",
  })));
  return resolveInstallSet(recipe, templatePaths, {}).installed;
}

// --- Tests ---

describe("buildChangePlan", () => {
  describe("additions", () => {
    test("produces correct additions when new config adds files", () => {
      const manifest = makeManifest({
        "reference/README.md": frameworkEntry(),
      });

      // New file list includes an additional file not in the manifest
      const templateFiles = [
        "reference/README.md",
        "reference/TECHNICAL-OVERVIEW.template.md",
      ];

      const plan = buildChangePlan(manifest, resolved(templateFiles), {});

      expect(plan.additions).toHaveLength(1);
      expect(plan.additions[0]).toStrictEqual({
        outputPath: "reference/TECHNICAL-OVERVIEW.md",
        templateFile: "reference/TECHNICAL-OVERVIEW.template.md",
        classification: "Scaffolded",
      });
    });

  });

  describe("removals", () => {
    test("produces correct removals with classification", () => {
      const manifest = makeManifest({
        "reference/README.md": frameworkEntry(),
        "system/arc-config.yml": configurableEntry(),
        "reference/PROJECT-PRD.md": scaffoldedEntry(),
      });

      // New file list is empty — all files removed
      const plan = buildChangePlan(manifest, [], {});

      expect(plan.removals).toHaveLength(3);

      const byPath = Object.fromEntries(
        plan.removals.map((r) => [r.outputPath, r]),
      );
      expect(byPath["reference/README.md"]!.classification).toBe("Framework");
      expect(byPath["system/arc-config.yml"]!.classification).toBe("Configurable");
      expect(byPath["reference/PROJECT-PRD.md"]!.classification).toBe("Scaffolded");
    });

    test("skips removals for files not in old manifest", () => {
      // Manifest has no files, but diffFileLists would produce an empty removed set
      const manifest = makeManifest({});
      const plan = buildChangePlan(manifest, [], {});

      expect(plan.removals).toHaveLength(0);
    });
  });

  describe("merges", () => {
    test("produces merges for keep-set non-scaffolded files", () => {
      const manifest = makeManifest({
        "reference/README.md": frameworkEntry(),
        "system/arc-config.yml": configurableEntry(),
      });
      const templateFiles = [
        "reference/README.md",
        "system/arc-config.yml",
      ];
      const pristineStore = {
        "reference/README.md": "old content",
        "system/arc-config.yml": "old config",
      };

      const plan = buildChangePlan(
        manifest, resolved(templateFiles), pristineStore,
      );

      expect(plan.merges).toHaveLength(2);
      expect(plan.merges[0]).toEqual({
        outputPath: "reference/README.md",
        templateFile: "reference/README.md",
        classification: "Framework",
        pristineContent: "old content",
      });
      expect(plan.merges[1]).toEqual({
        outputPath: "system/arc-config.yml",
        templateFile: "system/arc-config.yml",
        classification: "Configurable",
        pristineContent: "old config",
      });
    });

    test("sets pristineContent to undefined when pristine store is missing entry", () => {
      const manifest = makeManifest({
        "reference/README.md": frameworkEntry(),
      });
      const templateFiles = ["reference/README.md"];

      const plan = buildChangePlan(manifest, resolved(templateFiles), {});

      expect(plan.merges).toHaveLength(1);
      expect(plan.merges[0]!.pristineContent).toBeUndefined();
    });

    test("carries only declared fields into the skipped list for a legacy Scaffolded entry", async () => {
      const outputPath = "reference/PROJECT-PRD.md";
      const entry = { classification: "Scaffolded", layer: "core" } as const;
      const legacy = makeManifest({ [outputPath]: entry });
      const manifest = await readManifest("manifest.json", async () => JSON.stringify(legacy));
      const templateFiles = ["reference/PROJECT-PRD.template.md"];

      const plan = buildChangePlan(manifest!, resolved(templateFiles), {});

      expect(plan.merges).toHaveLength(0);
      expect(plan.skipped).toHaveLength(1);
      expect(plan.skipped[0]?.outputPath).toBe(outputPath);
      expect(plan.skipped[0]?.existingEntry).toStrictEqual({
        classification: "Scaffolded",
      });
    });
  });

  describe("reclassification detection", () => {
    test("detects classification changes between versions", () => {
      // File was Configurable, now classifies as Framework
      const manifest = makeManifest({
        "reference/README.md": configurableEntry(),
      });
      const templateFiles = ["reference/README.md"];

      const plan = buildChangePlan(manifest, resolved(templateFiles), {});

      expect(plan.reclassified).toHaveLength(1);
      expect(plan.reclassified[0]).toBe(
        "reference/README.md: Configurable → Framework",
      );
    });
  });

  describe("raised claims", () => {
    const outputPath = "reference/example.md";
    const templateFile = "reference/example.template.md";
    const render = "original\n";
    const raises = [
      ["Scaffolded", "Configurable"],
      ["Scaffolded", "Framework"],
      ["Configurable", "Framework"],
    ] as const;

    function planForClaim(entry: FileEntry, claimedClass: Classification, currentCopies?: ReadonlyMap<string, string>) {
      const manifest = makeManifest({ [outputPath]: entry });
      const { installed } = resolveInstallSet(literalClaims([templateFile], claimedClass), [templateFile], {});
      const pristineStore: Record<string, string> = entry.classification === "Configurable" ? { [outputPath]: render } : {};
      return buildChangePlan(manifest, installed, pristineStore, currentCopies);
    }

    test.each(raises)("holds an edited file when the claim raises %s to %s", (recordedClass, claimedClass) => {
      const existingEntry = { classification: recordedClass, pristine_hash: hashContent(render) };
      const plan = planForClaim(existingEntry, claimedClass, new Map([[outputPath, "edited\n"]]));

      expect(plan.held).toStrictEqual([{ outputPath, recordedClass, claimedClass, condition: "copy-differs" }]);
      expect(plan.reclassified).toEqual([]);
      if (recordedClass === "Scaffolded") {
        expect(plan.skipped).toStrictEqual([{ outputPath, existingEntry }]);
        expect(plan.merges).toEqual([]);
      } else {
        expect(plan.merges).toStrictEqual([{ outputPath, templateFile, classification: recordedClass, pristineContent: render }]);
        expect(plan.skipped).toEqual([]);
      }
    });

    test.each(raises)("takes an unedited file from %s to %s", (recordedClass, claimedClass) => {
      const existingEntry = { classification: recordedClass, pristine_hash: hashContent(render) };
      const plan = planForClaim(existingEntry, claimedClass, new Map([[outputPath, render]]));

      expect(plan.merges).toMatchObject([{ outputPath, templateFile, classification: claimedClass }]);
      expect(plan.skipped).toEqual([]);
      expect(plan.held).toEqual([]);
      expect(plan.reclassified).toEqual([`${outputPath}: ${recordedClass} → ${claimedClass}`]);
      if (claimedClass === "Framework") {
        expect(plan.merges[0]?.pristineContent).toBe(recordedClass === "Configurable" ? render : undefined);
      }
    });

    test.each([
      ["LF render read as CRLF", "first\nsecond\n", "first\r\nsecond\r\n"],
      ["CRLF render read as CRLF", "first\r\nsecond\r\n", "first\r\nsecond\r\n"],
      ["CRLF render read as LF", "first\r\nsecond\r\n", "first\nsecond\n"],
      ["CRLF render read with mixed endings", "first\r\nsecond\r\n", "first\r\nsecond\n"],
    ])("takes over an unedited copy of a %s", (_scenario, rendered, copy) => {
      const entry = { classification: "Scaffolded", pristine_hash: hashContent(rendered) } as const;
      const plan = planForClaim(entry, "Framework", new Map([[outputPath, copy]]));

      expect(plan.reclassified).toEqual([`${outputPath}: Scaffolded → Framework`]);
      expect(plan.held).toEqual([]);
    });

    test("holds a file whose mixed render was checked out as LF", () => {
      const entry = { classification: "Scaffolded", pristine_hash: hashContent("first\r\nsecond\n") } as const;
      const plan = planForClaim(entry, "Framework", new Map([[outputPath, "first\nsecond\n"]]));

      expect(plan.held).toStrictEqual([{
        outputPath, recordedClass: "Scaffolded", claimedClass: "Framework", condition: "copy-differs",
      }]);
      expect(plan.skipped).toStrictEqual([{ outputPath, existingEntry: entry }]);
      expect(plan.reclassified).toEqual([]);
    });

    test.each([
      ["no-recorded-hash", undefined, new Map([[outputPath, render]])],
      ["copy-missing", hashContent(render), new Map<string, string>()],
    ] as const)("holds a raise with condition %s", (condition, pristine_hash, copies) => {
      const entry: FileEntry = { classification: "Scaffolded" };
      if (pristine_hash !== undefined) entry.pristine_hash = pristine_hash;
      const plan = planForClaim(entry, "Framework", copies);

      expect(plan.held).toStrictEqual([{
        outputPath, recordedClass: "Scaffolded", claimedClass: "Framework", condition,
      }]);
      expect(plan.skipped).toStrictEqual([{ outputPath, existingEntry: entry }]);
      expect(plan.reclassified).toEqual([]);
    });

    test("uses the claimed class when current copies are omitted", () => {
      const entry = { classification: "Scaffolded", pristine_hash: hashContent(render) } as const;
      const plan = buildChangePlan(makeManifest({ [outputPath]: entry }), resolved([outputPath]), {});

      expect(plan.merges).toStrictEqual([{
        outputPath, templateFile: outputPath, classification: "Framework", pristineContent: undefined,
      }]);
      expect(plan.skipped).toEqual([]);
      expect(plan.held).toEqual([]);
      expect(plan.reclassified).toEqual([`${outputPath}: Scaffolded → Framework`]);
    });

    test("uses the verified copy as read for the new Configurable merge base", () => {
      const entry = { classification: "Scaffolded", pristine_hash: hashContent(render) } as const;
      const copy = "original\r\n";
      const plan = planForClaim(entry, "Configurable", new Map([[outputPath, copy]]));

      expect(plan.merges).toStrictEqual([{
        outputPath, templateFile, classification: "Configurable", pristineContent: copy,
      }]);
    });
  });

  describe("purity", () => {
    test("does not modify input manifest or pristine store", () => {
      const files: Record<string, FileEntry> = {
        "reference/README.md": frameworkEntry(),
      };
      const manifest = makeManifest(files);
      const pristineStore: Record<string, string> = {
        "reference/README.md": "content",
      };

      const manifestBefore = JSON.stringify(manifest);
      const pristineBefore = JSON.stringify(pristineStore);

      buildChangePlan(manifest, resolved(["reference/README.md"]), pristineStore);

      expect(JSON.stringify(manifest)).toBe(manifestBefore);
      expect(JSON.stringify(pristineStore)).toBe(pristineBefore);
    });
  });

  describe("outputToTemplate mapping", () => {
    test("maps output paths to template paths including .template stripping", () => {
      const manifest = makeManifest({});
      const templateFiles = [
        "reference/README.md",
        "reference/PROJECT-PRD.template.md",
      ];

      const plan = buildChangePlan(manifest, resolved(templateFiles), {});

      expect(plan.outputToTemplate).toEqual({
        "reference/README.md": "reference/README.md",
        "reference/PROJECT-PRD.md": "reference/PROJECT-PRD.template.md",
      });
    });

    test.each(["", "/absolute.md", "../outside.md", "nested\\file.md"])(
      "rejects unsafe enumerated template path %j at output projection",
      (templateFile) => {
        let thrown: unknown;
        try {
          resolveTemplateOutputBindings([templateFile]);
        } catch (error) {
          thrown = error;
        }
        expect(thrown).toBeInstanceOf(LayoutError);
        expect(thrown).toMatchObject({ code: "layout.invalid-template-path" });
      },
    );

    test("rejects template paths that transform to the same output path", () => {
      const listing = ["reference/foo.md", "reference/foo.template.md"];
      expect(() => resolveInstallSet(literalClaims(listing), listing, {}))
        .toThrow(expect.objectContaining({ code: "layout.invalid-template-path" }));
    });
  });
});
