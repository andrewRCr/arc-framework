import { describe, expect, it } from "vitest";
import { assertSchemaRefuses } from "../../helpers/schema-assertion.js";

import {
  COMPACTION_SEED_SCHEMA_VERSION,
  CompactionSeedSchema,
  isCompactionSeed,
  parseCompactionSeedJson,
  stringifyCompactionSeed,
  type CompactionSeed,
  type CompactionSeedSchemaVersion,
} from "../../../src/lib/compaction-seed/schema.js";
import {
  LOAD_SET_MANIFEST_VERSION,
  type LoadSetManifest,
} from "../../../src/lib/load-set/types.js";

const LOAD_SET = {
  manifestVersion: LOAD_SET_MANIFEST_VERSION,
  entries: [
    {
      path: ".arc/reference/agent-briefs/AGENT-BRIEF.ARC.md",
      readMode: { kind: "full" },
    },
    {
      path: ".arc/reference/QUICK-REFERENCE.md",
      readMode: {
        kind: "partial-section",
        heading: "Environment & Path Context",
      },
    },
    {
      path: ".arc/active/tasks-compaction-recovery.md",
      readMode: { kind: "partial-strategic" },
    },
  ],
} satisfies LoadSetManifest;

function seed(overrides: Partial<CompactionSeed> = {}): CompactionSeed {
  return {
    schemaVersion: COMPACTION_SEED_SCHEMA_VERSION,
    emittedAt: "2026-06-28T12:00:00.000Z",
    repoRoot: "/repo",
    branch: "feat/compaction-recovery",
    head: "72d145021bf4166fa70efc5b9fd11916cf0a359a",
    stateVersion: null,
    dirty: true,
    activeWorkUnit: "compaction-recovery",
    metaPath: ".arc/active/meta-compaction-recovery.md",
    sessionType: "execution",
    currentWorkflow: null,
    taskCursor: {
      section: {
        id: "2.1",
        title: "Define the `CompactionSeed` schema",
        lineHint: 66,
      },
      leaf: {
        id: "2.1.a",
        title: "Add schema runtime guard",
        lineHint: 70,
      },
    },
    loadSet: LOAD_SET,
    uncommittedFiles: [
      ".arc/active/tasks-compaction-recovery.md",
      "packages/arc-framework/src/lib/compaction-seed/schema.ts",
    ],
    locus: { checkoutPath: "/repo", parentCheckoutPath: null },
    ...overrides,
  };
}

describe("CompactionSeed schema", () => {
  it("refuses the retired seed version explicitly", () => {
    expect(parseCompactionSeedJson(JSON.stringify({ ...seed(), schemaVersion: 1 }))).toMatchObject({
      ok: false, error: { kind: "schema-version-mismatch", message: "compaction seed schemaVersion must be 2, got 1" },
    });
  });

  it("pins the schema version literal", () => {
    const version: CompactionSeedSchemaVersion = 2;

    expect(version).toBe(COMPACTION_SEED_SCHEMA_VERSION);
  });

  it("accepts a seed carrying the shared load-set manifest type", () => {
    const value = seed();

    expect(isCompactionSeed(value)).toBe(true);
    expect(value.loadSet.entries.map((entry) => entry.readMode.kind)).toEqual([
      "full",
      "partial-section",
      "partial-strategic",
    ]);
  });

  it("round-trips the active checkout and optional marker parent without retired authority", () => {
    const locus = {
      checkoutPath: "/repo/worktrees/errand",
      parentCheckoutPath: "/repo",
    };
    const value = seed({ locus });
    expect(parseCompactionSeedJson(stringifyCompactionSeed(value))).toEqual({ ok: true, seed: value });
    expect(value.schemaVersion).toBe(2);
    expect(JSON.stringify(value)).not.toMatch(/recordId|leaseId|sessionHomePath/u);
  });

  it.each(["checkoutPath", "parentCheckoutPath"])(
    "rejects a partial locus hint missing %s",
    (key) => {
      const complete = {
        checkoutPath: "/repo/worktrees/errand",
        parentCheckoutPath: null,
      };
      const locus = Object.fromEntries(Object.entries(complete).filter(([candidate]) => candidate !== key));
      expect(parseCompactionSeedJson(JSON.stringify({ ...seed(), locus })).ok).toBe(false);
    },
  );

  it("accepts absolute load-set paths for resolver-produced identity-global entries", () => {
    const value = seed({
      loadSet: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: [
          {
            path: "/repo/.arc/user/andrew/WORKING-MEMORY.md",
            readMode: { kind: "full" },
          },
        ],
      },
    });

    expect(isCompactionSeed(value)).toBe(true);
    expect(parseCompactionSeedJson(JSON.stringify(value))).toMatchObject({
      ok: true,
      seed: value,
    });
  });

  it("accepts POSIX and Windows absolute repo roots", () => {
    expect(isCompactionSeed(seed({ repoRoot: "/repo" }))).toBe(true);
    expect(isCompactionSeed(seed({ repoRoot: "C:\\repo" }))).toBe(true);
    expect(isCompactionSeed(seed({ repoRoot: "\\\\server\\share\\repo" }))).toBe(true);
  });

  it("rejects Windows absolute load-set paths with traversal segments", () => {
    const traversal = seed({
      loadSet: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: [{ path: "C:\\repo\\..\\..\\secret.md", readMode: { kind: "full" } }],
      },
    });
    expect(isCompactionSeed(traversal)).toBe(false);

    const canonical = seed({
      loadSet: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: [{ path: "C:\\repo\\.arc\\user\\andrew\\WORKING-MEMORY.md", readMode: { kind: "full" } }],
      },
    });
    expect(isCompactionSeed(canonical)).toBe(true);

    // Windows absolute paths are backslash-canonical; the forward-slash form is not accepted.
    const forwardSlash = seed({
      loadSet: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: [{ path: "C:/repo/WORKING-MEMORY.md", readMode: { kind: "full" } }],
      },
    });
    expect(isCompactionSeed(forwardSlash)).toBe(false);
  });

  it("keeps currentWorkflow as soft orientation rather than a path field", () => {
    expect(isCompactionSeed(seed({ currentWorkflow: "integrate-design-unit Step 4 — review" })))
      .toBe(true);
  });

  it("strips legacy harness fields without adding them to the active contract", () => {
    const canonical = seed();
    const value = {
      ...canonical,
      harness: "codex-cli",
    };

    expect(isCompactionSeed(value)).toBe(false);
    expect(parseCompactionSeedJson(JSON.stringify(value))).toEqual({
      ok: true,
      seed: canonical,
    });
    expect(() => stringifyCompactionSeed(value)).toThrow("Unrecognized key");
  });

  it("strips unknown fields at every nested reader boundary", () => {
    const canonical = seed();
    const value = {
      ...canonical,
      taskCursor: {
        section: {
          ...canonical.taskCursor!.section,
          stale: true,
        },
        leaf: {
          ...canonical.taskCursor!.leaf,
          stale: true,
        },
        stale: true,
      },
      loadSet: {
        ...canonical.loadSet,
        stale: true,
        entries: canonical.loadSet.entries.map((entry) => ({
          ...entry,
          stale: true,
          readMode: {
            ...entry.readMode,
            stale: true,
          },
        })),
      },
      locus: {
        ...canonical.locus,
        stale: { authority: "retired" },
      },
    };

    expect(isCompactionSeed(value)).toBe(false);
    expect(parseCompactionSeedJson(JSON.stringify(value))).toEqual({
      ok: true,
      seed: canonical,
    });
    expect(() => stringifyCompactionSeed(value)).toThrow("Unrecognized key");
  });

  it("keeps locus producers strict while stripping unknown persisted hint fields", () => {
    const canonical = seed();
    const value = { ...canonical, locus: { ...canonical.locus, extra: true } };

    expect(isCompactionSeed(value)).toBe(false);
    expect(() => stringifyCompactionSeed(value)).toThrow("Unrecognized key");
    expect(parseCompactionSeedJson(JSON.stringify(value))).toEqual({ ok: true, seed: canonical });
  });

  it.each(["checkoutPath", "parentCheckoutPath"])("rejects invalid known locus field %s despite extras", (key) => {
    const canonical = seed();
    const result = parseCompactionSeedJson(JSON.stringify({
      ...canonical,
      locus: { ...canonical.locus, [key]: "relative", extra: true },
    }));

    expect(result).toMatchObject({ ok: false, error: {
      kind: "invalid-schema", message: expect.stringContaining(`locus.${key}`),
    } });
  });

  it("accepts null WU pointers for between-unit recovery state", () => {
    expect(
      isCompactionSeed(seed({
        activeWorkUnit: null,
        metaPath: null,
        sessionType: null,
        currentWorkflow: null,
        taskCursor: null,
      })),
    ).toBe(true);
  });

  it("parses a valid JSON seed", () => {
    const value = seed();

    expect(parseCompactionSeedJson(JSON.stringify(value))).toEqual({
      ok: true,
      seed: value,
    });
  });

  it("stringifies with a trailing newline and round-trips losslessly", () => {
    const value = seed({ dirty: false, uncommittedFiles: [] });
    const content = stringifyCompactionSeed(value);

    expect(content.endsWith("\n")).toBe(true);
    expect(parseCompactionSeedJson(content)).toEqual({
      ok: true,
      seed: value,
    });
    expect(Object.keys(JSON.parse(content) as object)).toEqual([
      "schemaVersion",
      "emittedAt",
      "repoRoot",
      "branch",
      "head",
      "stateVersion",
      "dirty",
      "activeWorkUnit",
      "metaPath",
      "sessionType",
      "currentWorkflow",
      "taskCursor",
      "loadSet",
      "uncommittedFiles",
      "locus",
    ]);
  });

  it("rejects malformed JSON with a typed error", () => {
    const result = parseCompactionSeedJson("{not-json");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("malformed-json");
    }
  });

  it.each([0, 3])("rejects schema version %s with the actual version", (schemaVersion) => {
    const result = parseCompactionSeedJson(JSON.stringify({ ...seed(), schemaVersion }));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("schema-version-mismatch");
      expect(result.error.actualVersion).toBe(schemaVersion);
    }
  });

  it("rejects schema-less JSON values as invalid schema", () => {
    for (const content of ["null", "{}", "[]"]) {
      const result = parseCompactionSeedJson(content);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe("invalid-schema");
      }
    }
  });

  it("rejects invalid session types", () => {
    const result = parseCompactionSeedJson(
      JSON.stringify({ ...seed(), sessionType: "errand" }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-schema");
    }
  });

  it("rejects relative repo roots", () => {
    const result = parseCompactionSeedJson(
      JSON.stringify({ ...seed(), repoRoot: "repo" }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-schema");
    }
  });

  it.each([
    ["/tmp/meta.md"],
    ["../meta.md"],
    ["C:\\tmp\\meta.md"],
    [".arc/active/../meta.md"],
    [".arc//active/meta.md"],
    [".arc/./active/meta.md"],
    [".arc/active/meta.md/"],
  ])("rejects unsafe repo-relative metaPath %s", (metaPath) => {
    const result = parseCompactionSeedJson(
      JSON.stringify({ ...seed(), metaPath }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-schema");
    }
  });

  it("rejects unsafe load-set entry paths", () => {
    const result = parseCompactionSeedJson(
      JSON.stringify({
        ...seed(),
        loadSet: {
          manifestVersion: LOAD_SET_MANIFEST_VERSION,
          entries: [
            {
              path: "../AGENTS.md",
              readMode: { kind: "full" },
            },
          ],
        },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-schema");
    }
  });

  it("rejects unsafe uncommitted file paths", () => {
    const result = parseCompactionSeedJson(
      JSON.stringify({
        ...seed(),
        uncommittedFiles: ["packages/arc-framework/src/index.ts", "/tmp/escape.ts"],
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-schema");
    }
  });

  it("rejects invalid task cursors", () => {
    const result = parseCompactionSeedJson(
      JSON.stringify({
        ...seed(),
        taskCursor: {
          section: {
            id: "2.1",
            title: "Define schema",
            lineHint: 0,
          },
          leaf: {
            id: "2.1",
            title: "Define schema",
            lineHint: 1,
          },
        },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-schema");
      expect(result.error.message).toContain("taskCursor.section.lineHint");
    }
  });

  it("exposes the strict producer schema", () => {
    expect(CompactionSeedSchema.parse(seed())).toEqual(seed());
    assertSchemaRefuses(CompactionSeedSchema, { ...seed(), extra: true });
  });

  it("rejects blank task cursor anchors", () => {
    for (const taskCursor of [
      {
        section: { id: "", title: "Define schema", lineHint: 1 },
        leaf: { id: "2.1", title: "Define schema", lineHint: 1 },
      },
      {
        section: { id: "2.1", title: "   ", lineHint: 1 },
        leaf: { id: "2.1", title: "Define schema", lineHint: 1 },
      },
    ]) {
      const result = parseCompactionSeedJson(JSON.stringify({
        ...seed(),
        taskCursor,
      }));

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe("invalid-schema");
      }
    }
  });

  it("rejects unsafe task cursor line hints", () => {
    const result = parseCompactionSeedJson(
      JSON.stringify({
        ...seed(),
        taskCursor: {
          section: {
            id: "2.1",
            title: "Define schema",
            lineHint: Number.MAX_SAFE_INTEGER + 1,
          },
          leaf: {
            id: "2.1",
            title: "Define schema",
            lineHint: 1,
          },
        },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-schema");
    }
  });

  it("rejects load-set entries outside the shared read-mode vocabulary", () => {
    const result = parseCompactionSeedJson(
      JSON.stringify({
        ...seed(),
        loadSet: {
          manifestVersion: LOAD_SET_MANIFEST_VERSION,
          entries: [
            {
              path: ".arc/reference/QUICK-REFERENCE.md",
              readMode: { kind: "partial-file" },
            },
          ],
        },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-schema");
    }
  });

  it("rejects load-set partial-section entries with blank headings", () => {
    const result = parseCompactionSeedJson(
      JSON.stringify({
        ...seed(),
        loadSet: {
          manifestVersion: LOAD_SET_MANIFEST_VERSION,
          entries: [
            {
              path: ".arc/reference/QUICK-REFERENCE.md",
              readMode: { kind: "partial-section", heading: " " },
            },
          ],
        },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-schema");
    }
  });
});
