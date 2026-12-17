import { describe, expect, it } from "vitest";
import { fixturePath } from "../../helpers/fixture-path.js";

import { parseMetaRecord, renderMetaFile } from "../../../src/lib/active/meta-reader.js";
import { WorkUnitArtifactKindSchema } from "../../../src/lib/layout/index.js";
import { artifactMatcher } from "../../../src/lib/work-unit/mutators/relocate-artifacts.js";
import {
  planRenameReferences,
  applyRenameReferencePlan,
  type RenameReferenceSweepContext,
} from "../../../src/lib/work-unit/rename-reference-sweep.js";

describe("rename reference planning and application", () => {
  it.each([false, true])("rewrites original filenames once regardless of artifact-map order, reversed=%s", async reversed => {
    const entries: [string, string][] = [
      ["draft-source.md", "draft-renamed-source.md"],
      ["draft-renamed-source.md", "draft-renamed-renamed-source.md"],
      ["spec-source-prd.md", "spec-renamed-source-prd.md"],
      ["sub/a+b.md", "sub/a+b.md"],
    ];
    const path = ".arc/active/draft-waiting.md";
    const files = new Map([[fixturePath(path), "Read `draft-source.md` and `draft-renamed-source.md`; `spec-source-prd.md`; "
      + "`notes-source.md`; `cohort-source.md`; `sub/a+b.md`; plain draft-source.md.\n"]]);
    const context: RenameReferenceSweepContext = {
      listFiles: async () => ["active/draft-waiting.md"],
      readFile: async candidate => files.get(fixturePath(candidate)) ?? "",
      writeFile: async (candidate, content) => { files.set(fixturePath(candidate), content); },
    };
    const result = await planRenameReferences({ arcRoot: ".arc", sourceSlug: "source", targetSlug: "renamed-source",
      artifactRenames: new Map(reversed ? [...entries].reverse() : entries) }, context);
    await applyRenameReferencePlan(result, context);
    expect(files.get(path)).toBe("Read `draft-renamed-source.md` and `draft-renamed-renamed-source.md`; "
      + "`spec-renamed-source-prd.md`; `notes-renamed-source.md`; `cohort-source.md`; `sub/a+b.md`; plain draft-source.md.\n");
  });

  it.each([
    ["meta", "# Metadata: sample", "# Metadata: renamed-sample"],
    ["draft", "# Draft: sample", "# Draft: renamed-sample"],
    ["spec", "# Spec (`brief`): sample", "# Spec (`brief`): renamed-sample"],
    ["spec", "# Spec (`outline`): sample", "# Spec (`outline`): renamed-sample"],
    ["spec", "# Spec (`detailed` · `PRD`): sample", "# Spec (`detailed` · `PRD`): renamed-sample"],
    ["spec", "# Spec (`detailed` · `RFC`): sample", "# Spec (`detailed` · `RFC`): renamed-sample"],
    ["tasks", "# Task List: sample", "# Task List: renamed-sample"],
    ["tasks", "# Tasks: sample", "# Tasks: renamed-sample"],
    ["notes", "# Notes: sample", "# Notes: renamed-sample"],
    ["research", "# Research: sample", "# Research: renamed-sample"],
    ["analysis", "# Analysis: sample", "# Analysis: renamed-sample"],
  ])("rewrites the registered %s basename-bound identity H1 '%s'", async (prefix, title, expectedTitle) => {
    const path = `.arc/active/${prefix}-sample.md`;
    const body = prefix === "meta" ? [
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| Active | — | — | — | — |",
      "",
      "---",
      "",
      "Body.",
      "",
    ].join("\n") : "\nBody.\n";
    const files = new Map([[fixturePath(path), `${title}\n${body}`]]);

    const context: RenameReferenceSweepContext = {
      listFiles: async () => [`active/${prefix}-sample.md`],
      readFile: async (candidate) => files.get(fixturePath(candidate)) ?? "",
      writeFile: async (candidate, content) => { files.set(fixturePath(candidate), content); },
    };
    const result = await planRenameReferences({
      arcRoot: ".arc",
      sourceSlug: "sample",
      targetSlug: "renamed-sample",
    }, context);
    await applyRenameReferencePlan(result, context);

    expect(files.get(path)).toBe(`${expectedTitle}\n${body}`);
  });

  it("rewrites the exact basename-bound plan resume anchor with the self title", async () => {
    const path = ".arc/backlog/planned/sample/draft-sample.md";
    const files = new Map([[
      fixturePath(path),
      "# Draft: sample\n\n> Resume with `--plan sample`; plain --plan sample stays prose.\n",
    ]]);

    const context: RenameReferenceSweepContext = {
      listFiles: async () => ["backlog/planned/sample/draft-sample.md"],
      readFile: async (candidate) => files.get(fixturePath(candidate)) ?? "",
      writeFile: async (candidate, content) => { files.set(fixturePath(candidate), content); },
    };
    const result = await planRenameReferences({
      arcRoot: ".arc",
      sourceSlug: "sample",
      targetSlug: "renamed-sample",
    }, context);
    await applyRenameReferencePlan(result, context);

    expect(files.get(path)).toBe(
      "# Draft: renamed-sample\n\n> Resume with `--plan renamed-sample`; plain --plan sample stays prose.\n",
    );
  });

  it("rewrites every exact basename-bound plan resume anchor", async () => {
    const path = ".arc/backlog/planned/sample/draft-sample.md";
    const files = new Map([[
      fixturePath(path),
      "# Draft: sample\n\n`--plan sample`\n\nResume later with `--plan sample`.\n",
    ]]);

    const context: RenameReferenceSweepContext = {
      listFiles: async () => ["backlog/planned/sample/draft-sample.md"],
      readFile: async (candidate) => files.get(fixturePath(candidate)) ?? "",
      writeFile: async (candidate, content) => { files.set(fixturePath(candidate), content); },
    };
    const result = await planRenameReferences({
      arcRoot: ".arc",
      sourceSlug: "sample",
      targetSlug: "renamed-sample",
    }, context);
    await applyRenameReferencePlan(result, context);

    expect(files.get(path)).toBe(
      "# Draft: renamed-sample\n\n`--plan renamed-sample`\n\n"
      + "Resume later with `--plan renamed-sample`.\n",
    );
  });

  it.each([
    ["later identity H1", "draft-sample.md", "# Other\n\n# Draft: sample\n"],
    ["mismatched basename", "draft-other.md", "# Draft: sample\n"],
    ["unknown companion", "decision-sample.md", "# Decision: sample\n"],
    ["unsupported title", "draft-sample.md", "# Draft: Sample\n"],
  ])("leaves %s content byte-identical", async (_label, basename, content) => {
    const path = `.arc/active/${basename}`;
    const files = new Map([[fixturePath(path), content]]);
    let wrote = false;

    const context: RenameReferenceSweepContext = {
      listFiles: async () => [`active/${basename}`],
      readFile: async (candidate) => files.get(fixturePath(candidate)) ?? "",
      writeFile: async () => { wrote = true; },
    };
    const result = await planRenameReferences({
      arcRoot: ".arc",
      sourceSlug: "sample",
      targetSlug: "renamed-sample",
    }, context);
    await applyRenameReferencePlan(result, context);

    expect(wrote).toBe(false);
    expect(files.get(path)).toBe(content);
  });

  it("keeps the layout enum and broad companion relocation matcher independent from self-title rules", () => {
    expect(WorkUnitArtifactKindSchema.options).toEqual(["meta", "draft", "spec", "tasks", "notes"]);
    expect(artifactMatcher("sample").test("research-sample.md")).toBe(true);
    expect(artifactMatcher("sample").test("decision-sample.md")).toBe(true);
  });

  it("is idempotent after the self-title and plan anchor have been rewritten", async () => {
    const path = ".arc/active/draft-sample.md";
    const files = new Map([[fixturePath(path), "# Draft: sample\n\n`--plan sample`\n"]]);
    let writes = 0;
    const ctx = {
      listFiles: async () => ["active/draft-sample.md"],
      readFile: async (candidate: string) => files.get(fixturePath(candidate)) ?? "",
      writeFile: async (candidate: string, content: string) => {
        writes += 1;
        files.set(fixturePath(candidate), content);
      },
    };
    const params = {
      arcRoot: ".arc",
      sourceSlug: "sample",
      targetSlug: "renamed-sample",
    };

    await applyRenameReferencePlan(await planRenameReferences(params, ctx), ctx);
    await applyRenameReferencePlan(await planRenameReferences(params, ctx), ctx);

    expect(writes).toBe(1);
    expect(files.get(path)).toBe("# Draft: renamed-sample\n\n`--plan renamed-sample`\n");
  });

  it("rewrites bounded code spans, dependency edges, and the cohort member section", async () => {
    const meta = renderMetaFile("sibling", {
      state: "Planning",
      owner: "andrew",
      dependsOn: ["sample", "sample-extra"],
      cohort: "sample",
    });
    const files = new Map<string, string>([
      [fixturePath("/repo/.arc/active/meta-sibling.md"), meta],
      [fixturePath("/repo/.arc/backlog/planned/group/spec-sibling.md"), "See `notes-sample.md`; sample prose; `cohort-sample.md`.\n"],
      [fixturePath("/repo/.arc/backlog/planned/group/cohort-group.md"), "## Members\n\n### `sample`\n"],
      [fixturePath("/repo/.arc/completed/meta-history.md"), "`meta-sample.md`\n"],
    ]);
    const written = new Map<string, string>();

    const context: RenameReferenceSweepContext = {
      listFiles: async () => [
        "active/meta-sibling.md",
        "backlog/planned/group/spec-sibling.md",
        "backlog/planned/group/cohort-group.md",
        "completed/meta-history.md",
      ],
      readFile: async (path) => files.get(fixturePath(path)) ?? "",
      writeFile: async (path, content) => { written.set(fixturePath(path), content); },
    };
    const result = await planRenameReferences({
      arcRoot: "/repo/.arc",
      sourceSlug: "sample",
      targetSlug: "renamed-sample",
      cohortDocRelativePath: "backlog/planned/group/cohort-group.md",
    }, context);
    await applyRenameReferencePlan(result, context);

    const rewrittenMeta = parseMetaRecord(written.get("/repo/.arc/active/meta-sibling.md") ?? "");
    expect(rewrittenMeta.dependsOn).toEqual(["renamed-sample", "sample-extra"]);
    expect(rewrittenMeta.cohort).toBe("sample");
    expect(written.get("/repo/.arc/backlog/planned/group/spec-sibling.md"))
      .toBe("See `notes-renamed-sample.md`; sample prose; `cohort-sample.md`.\n");
    expect(written.get("/repo/.arc/backlog/planned/group/cohort-group.md"))
      .toBe("## Members\n\n### `renamed-sample`\n");
    expect(written.has("/repo/.arc/completed/meta-history.md")).toBe(false);
    expect(result.changedPaths).toEqual([
      "/repo/.arc/active/meta-sibling.md",
      "/repo/.arc/backlog/planned/group/cohort-group.md",
      "/repo/.arc/backlog/planned/group/spec-sibling.md",
    ]);
  });

  it("leaves sentinel dependency fields unchanged", async () => {
    const content = renderMetaFile("sibling", {
      state: "Planning",
      owner: "andrew",
      dependsOn: [],
    });
    let wrote = false;
    const context: RenameReferenceSweepContext = {
      listFiles: async () => ["active/meta-sibling.md"],
      readFile: async () => content,
      writeFile: async () => { wrote = true; },
    };
    const result = await planRenameReferences({
      arcRoot: ".arc",
      sourceSlug: "sample",
      targetSlug: "renamed-sample",
    }, context);
    await applyRenameReferencePlan(result, context);
    expect(wrote).toBe(false);
  });

  it("withholds an integrating dependent's exact meta from the rename sweep", async () => {
    const content = renderMetaFile("integrating", {
      state: "Integrating",
      owner: "andrew",
      dependsOn: ["sample"],
    });
    let wrote = false;

    const context: RenameReferenceSweepContext = {
      listFiles: async () => ["active/meta-integrating.md"],
      readFile: async () => content,
      writeFile: async () => { wrote = true; },
    };
    const result = await planRenameReferences({
      arcRoot: ".arc",
      sourceSlug: "sample",
      targetSlug: "renamed-sample",
      excludedPaths: [".arc/active/meta-integrating.md"],
    }, context);
    await applyRenameReferencePlan(result, context);

    expect(result.changedPaths).toEqual([]);
    expect(wrote).toBe(false);
  });

  it("rewrites a shared-visible dependent while leaving an excluded divergent peer byte-identical", async () => {
    const content = renderMetaFile("dependent", {
      state: "Active",
      owner: "andrew",
      dependsOn: ["sample"],
    });
    const files = new Map([
      [fixturePath(".arc/active/meta-shared.md"), content],
      [fixturePath(".arc/active/meta-divergent.md"), content],
    ]);

    const context: RenameReferenceSweepContext = {
      listFiles: async () => ["active/meta-divergent.md", "active/meta-shared.md"],
      readFile: async (path) => files.get(fixturePath(path)) ?? "",
      writeFile: async (path, updated) => {
        files.set(fixturePath(path), updated);
      },
    };
    const result = await planRenameReferences({
      arcRoot: ".arc",
      sourceSlug: "sample",
      targetSlug: "renamed-sample",
      excludedPaths: [".arc/active/meta-divergent.md"],
    }, context);
    await applyRenameReferencePlan(result, context);

    expect(result.changedPaths).toEqual([".arc/active/meta-shared.md"]);
    expect(files.get(".arc/active/meta-shared.md")).toContain("- **Depends On:** `renamed-sample`");
    expect(files.get(".arc/active/meta-divergent.md")).toBe(content);
  });
});
