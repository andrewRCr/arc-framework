/**
 * Unit tests for the diff command.
 *
 * Tests diff output for modified files, "no changes" for unmodified installs,
 * scaffolded file exclusion, and missing pristine handling using injectable
 * I/O dependencies.
 */

import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { runDiff, buildDiffOutput } from "../../src/commands/diff.js";

import type { DiffIOContext, DiffResult } from "../../src/commands/diff.js";
import type { Manifest } from "../../src/lib/types.js";
import { hashContent } from "../../src/lib/manifest/index.js";
import { GitProcessError } from "../../src/lib/git/process-error.js";
import { buildManifest } from "../helpers/factories.js";

// --- Test helpers ---

const FILE_CONTENT = "hello world\n";
const FILE_HASH = hashContent(FILE_CONTENT);
const MODIFIED_CONTENT = "hello modified\n";

function buildIO(opts: {
  manifest?: Manifest | null;
  files?: Record<string, string>;
  diffOutput?: string;
  diffError?: Error;
}): DiffIOContext {
  const files = opts.files ?? {};
  return {
    readFile: async (path: string) => {
      if (path in files) return files[path]!;
      const err = new Error(`ENOENT: ${path}`) as NodeJS.ErrnoException;
      err.code = "ENOENT";
      throw err;
    },
    readManifest: async () => opts.manifest ?? null,
    gitDiff: async () => {
      if (opts.diffError) throw opts.diffError;
      return opts.diffOutput ?? "";
    },
  };
}

// --- Tests ---

describe("runDiff", () => {
  const CWD = resolve("/fake/project");

  it.each([
    { name: "with its stored text", store: { "system/arc-config.yml": FILE_CONTENT } },
    { name: "with no stored text", store: {} },
  ])("leaves out an unedited file whose line endings Git converted, $name", async ({ store }) => {
    const path = "system/arc-config.yml";
    const io = buildIO({
      manifest: buildManifest({ files: { [path]: { classification: "Configurable", pristine_hash: FILE_HASH } } }),
      files: {
        [join(CWD, ".arc", path)]: FILE_CONTENT.replaceAll("\n", "\r\n"),
        [join(CWD, ".arc/system/.internal/pristine.json")]: JSON.stringify(store),
      },
      diffOutput: "old mode 100644\nnew mode 100755\n",
    });

    expect(await runDiff({ cwd: CWD, io })).toMatchObject({ totalChanged: 0, diffs: [], errors: [] });
  });

  it("throws UserFacingError when manifest is missing", async () => {
    const io = buildIO({ manifest: null });

    await expect(runDiff({ cwd: CWD, io })).rejects.toMatchObject({
      code: "MANIFEST_MISSING",
    });
  });

  it("returns no changes message for unmodified install", async () => {
    const manifest = buildManifest({
      files: {
        "system/arc-config.yml": {
          classification: "Configurable",
          pristine_hash: FILE_HASH,
        },
      },
    });

    const io = buildIO({
      manifest,
      files: {
        [join(CWD, ".arc/system/arc-config.yml")]: FILE_CONTENT,
      },
    });

    const result = await runDiff({ cwd: CWD, io });

    expect(result.diffs).toHaveLength(0);
    expect(result.totalChanged).toBe(0);
  });

  it("shows unified diff for modified file", async () => {
    const manifest = buildManifest({
      files: {
        "system/arc-config.yml": {
          classification: "Configurable",
          pristine_hash: FILE_HASH,
        },
      },
    });

    const fakeDiff = "--- a/pristine\n+++ b/current\n@@ -1 +1 @@\n-hello world\n+hello modified";

    const pristineStore = { "system/arc-config.yml": FILE_CONTENT };
    const io = buildIO({
      manifest,
      files: {
        [join(CWD, ".arc/system/arc-config.yml")]: MODIFIED_CONTENT,
        [join(CWD, ".arc/system/.internal/pristine.json")]: JSON.stringify(pristineStore),
      },
      diffOutput: fakeDiff,
    });

    const result = await runDiff({ cwd: CWD, io });

    expect(result.diffs).toHaveLength(1);
    expect(result.diffs[0]!.path).toBe("system/arc-config.yml");
    expect(result.diffs[0]!.diff).toContain("-hello world");
    expect(result.totalChanged).toBe(1);
  });

  it.each([
    { name: "diffs against the text before it", store: { "previous:system/arc-config.yml": FILE_CONTENT }, bases: [FILE_CONTENT] },
    { name: "reports no baseline", store: {}, bases: [] },
  ])("when the stored text is not the one the manifest records, $name", async ({ store, bases }) => {
    const manifest = buildManifest({
      files: { "system/arc-config.yml": { classification: "Configurable", pristine_hash: FILE_HASH } },
    });
    const compared: string[] = [];
    const io: DiffIOContext = {
      ...buildIO({
        manifest,
        files: {
          [join(CWD, ".arc/system/arc-config.yml")]: MODIFIED_CONTENT,
          [join(CWD, ".arc/system/.internal/pristine.json")]: JSON.stringify({
            "system/arc-config.yml": "text of another version\n", ...store,
          }),
        },
      }),
      gitDiff: async (pristinePath) => { compared.push(await readFile(pristinePath, "utf8")); return "a diff"; },
    };

    const result = await runDiff({ cwd: CWD, io });

    expect(compared).toEqual(bases);
    expect(result.errors.map((error) => error.message)).toEqual(
      bases.length > 0 ? [] : [expect.stringContaining("No pristine baseline found")],
    );
  });

  it("reports a non-fatal file error when the current file vanishes before diffing", async () => {
    const manifest = buildManifest({
      files: {
        "system/arc-config.yml": {
          classification: "Configurable",
          pristine_hash: FILE_HASH,
        },
      },
    });
    const vanished = Object.assign(new Error("ENOENT: current file vanished"), { code: "ENOENT" });
    const io = buildIO({
      manifest,
      files: {
        [join(CWD, ".arc/system/arc-config.yml")]: MODIFIED_CONTENT,
        [join(CWD, ".arc/system/.internal/pristine.json")]: JSON.stringify({
          "system/arc-config.yml": FILE_CONTENT,
        }),
      },
      diffError: vanished,
    });

    const result = await runDiff({ cwd: CWD, io });

    expect(result.diffs).toEqual([]);
    expect(result.errors).toEqual([
      {
        path: "system/arc-config.yml",
        message: "Diff failed: ENOENT: current file vanished",
      },
    ]);
  });

  it("records bounded typed Git failure context for a failed file diff", async () => {
    const manifest = buildManifest({
      files: {
        "system/arc-config.yml": {
          classification: "Configurable",
          pristine_hash: FILE_HASH,
        },
      },
    });
    const io = buildIO({
      manifest,
      files: {
        [join(CWD, ".arc/system/arc-config.yml")]: MODIFIED_CONTENT,
        [join(CWD, ".arc/system/.internal/pristine.json")]: JSON.stringify({
          "system/arc-config.yml": FILE_CONTENT,
        }),
      },
      diffError: new GitProcessError({
        kind: "nonzero-exit",
        command: "git",
        args: ["diff", "--no-index"],
        exitCode: 129,
        stdout: "usage: representative diff diagnostic",
      }),
    });

    const result = await runDiff({ cwd: CWD, io });
    const rendered = result.errors[0]?.message ?? "";

    expect(rendered).toContain("git diff");
    expect(rendered).toContain("nonzero-exit");
    expect(rendered).toContain("exit 129");
    expect(rendered).toContain("representative diff diagnostic");
  });

  it("excludes Scaffolded files from output", async () => {
    const manifest = buildManifest({
      files: {
        "reference/PROJECT-PRD.md": {
          classification: "Scaffolded",
          pristine_hash: FILE_HASH,
        },
        "system/arc-config.yml": {
          classification: "Configurable",
          pristine_hash: FILE_HASH,
        },
      },
    });

    const io = buildIO({
      manifest,
      files: {
        [join(CWD, ".arc/reference/PROJECT-PRD.md")]: MODIFIED_CONTENT,
        [join(CWD, ".arc/system/arc-config.yml")]: FILE_CONTENT,
      },
    });

    const result = await runDiff({ cwd: CWD, io });

    // Scaffolded file excluded even though modified, Configurable file unmodified
    expect(result.diffs).toHaveLength(0);
    expect(result.skipped).toBe(1);
  });

  it("reports missing file in errors instead of silently skipping", async () => {
    const manifest = buildManifest({
      files: {
        "system/arc-config.yml": {
          classification: "Configurable",
          pristine_hash: FILE_HASH,
        },
      },
    });

    // No files on disk at all
    const io = buildIO({ manifest, files: {} });

    const result = await runDiff({ cwd: CWD, io });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.path).toBe("system/arc-config.yml");
    expect(result.errors[0]!.message).toContain("missing");
  });

  it("reports clear error for missing pristine (not fatal)", async () => {
    const manifest = buildManifest({
      files: {
        "system/arc-config.yml": {
          classification: "Configurable",
          pristine_hash: FILE_HASH,
        },
      },
    });

    // Current file exists but pristine doesn't — readFile will ENOENT for pristine path
    const io = buildIO({
      manifest,
      files: {
        [join(CWD, ".arc/system/arc-config.yml")]: MODIFIED_CONTENT,
        // No pristine file
      },
    });

    const result = await runDiff({ cwd: CWD, io });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.path).toBe("system/arc-config.yml");
    expect(result.errors[0]!.message).toContain("pristine");
    expect(result.pristineStoreMissing).toBe(true);
  });
});

describe("buildDiffOutput", () => {
  const emptyResult: DiffResult = {
    diffs: [],
    errors: [],
    totalChanged: 0,
    skipped: 0,
    pristineStoreMissing: false,
  };

  it("shows consolidated message when entire pristine store is missing", () => {
    const result: DiffResult = {
      ...emptyResult,
      pristineStoreMissing: true,
      errors: [{ path: "README.md", message: "No pristine baseline found" }],
    };

    const output = buildDiffOutput(result);

    expect(output).toContain("Cannot show diffs");
    expect(output).toContain("Run 'arc update' to rebuild");
    // Should NOT list per-file errors
    expect(output).not.toContain("README.md");
  });

  it("shows per-file errors when only some pristine entries are missing", () => {
    const result: DiffResult = {
      ...emptyResult,
      pristineStoreMissing: false,
      errors: [{ path: "README.md", message: "No pristine baseline found" }],
    };

    const output = buildDiffOutput(result);

    expect(output).toContain("README.md");
    expect(output).not.toContain("Cannot show diffs");
  });

  it("shows no changes for clean result", () => {
    const output = buildDiffOutput(emptyResult);
    expect(output).toContain("No changes detected");
  });

  it("shows summary count line for results with changes", () => {
    const result: DiffResult = {
      ...emptyResult,
      diffs: [{ path: "README.md", diff: "--- a\n+++ b\n" }],
      totalChanged: 1,
    };
    const output = buildDiffOutput(result);
    expect(output).toContain("1 file(s) with changes");
  });

  it("includes error count in summary line", () => {
    const result: DiffResult = {
      ...emptyResult,
      errors: [{ path: "missing.md", message: "File missing from .arc/" }],
    };
    const output = buildDiffOutput(result);
    expect(output).toContain("1 error(s)");
  });
});
