import { describe, expect, it } from "vitest";
import { assertSchemaRefuses } from "../../helpers/schema-assertion.js";

import {
  LoadSetAuditVerdictSchema,
  auditLoadSetManifest,
} from "../../../src/lib/load-set/audit.js";
import {
  LOAD_SET_MANIFEST_VERSION,
  type LoadSetManifest,
} from "../../../src/lib/load-set/types.js";

function manifest(paths: readonly string[]): LoadSetManifest {
  return {
    manifestVersion: LOAD_SET_MANIFEST_VERSION,
    entries: paths.map((path) => ({
      path,
      readMode: { kind: "full" },
    })),
  };
}

function cloneManifest(value: LoadSetManifest): LoadSetManifest {
  return {
    manifestVersion: value.manifestVersion,
    entries: value.entries.map((entry) => ({
      path: entry.path,
      readMode: { ...entry.readMode },
    })),
  };
}

const BASELINE = {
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

describe("auditLoadSetManifest", () => {
  it("returns a clean verdict when the fresh load-set matches the seed baseline", () => {
    const verdict = auditLoadSetManifest({ baseline: BASELINE, fresh: cloneManifest(BASELINE) });
    expect(verdict).toEqual({
      status: "match",
      diverged: false,
      diff: {
        manifestVersion: null,
        membership: {
          added: [],
          removed: [],
        },
        readModeChanges: [],
        pathDrifts: [],
      },
    });
    expect(LoadSetAuditVerdictSchema.parse(verdict)).toEqual(verdict);
  });

  it("rejects malformed comparisons and inconsistent status flags", () => {
    const verdict = auditLoadSetManifest({ baseline: BASELINE, fresh: cloneManifest(BASELINE) });
    assertSchemaRefuses(LoadSetAuditVerdictSchema, { ...verdict, diverged: true });
    assertSchemaRefuses(LoadSetAuditVerdictSchema, {
      ...verdict,
      diff: {
        ...verdict.diff,
        pathDrifts: [{ index: -1, expected: BASELINE.entries[0], actual: BASELINE.entries[0] }],
      },
    });
    assertSchemaRefuses(LoadSetAuditVerdictSchema, {
      ...verdict,
      diff: { ...verdict.diff, membership: { added: [{ path: "bad" }], removed: [] } },
    });
  });

  it("flags membership additions and removals", () => {
    const result = auditLoadSetManifest({
      baseline: manifest(["kept.md", "removed.md", "retained.md"]),
      fresh: manifest(["kept.md", "retained.md", "added.md"]),
    });

    expect(result.status).toBe("diverged");
    expect(result.diff.membership.added).toEqual([
      {
        path: "added.md",
        readMode: { kind: "full" },
      },
    ]);
    expect(result.diff.membership.removed).toEqual([
      {
        path: "removed.md",
        readMode: { kind: "full" },
      },
    ]);
  });

  it("flags duplicate path additions and removals as membership drift", () => {
    const addedDuplicate = auditLoadSetManifest({
      baseline: manifest(["kept.md"]),
      fresh: manifest(["kept.md", "kept.md"]),
    });
    const removedDuplicate = auditLoadSetManifest({
      baseline: manifest(["kept.md", "kept.md"]),
      fresh: manifest(["kept.md"]),
    });

    expect(addedDuplicate.status).toBe("diverged");
    expect(addedDuplicate.diff.membership.added).toEqual([
      {
        path: "kept.md",
        readMode: { kind: "full" },
      },
    ]);
    expect(removedDuplicate.status).toBe("diverged");
    expect(removedDuplicate.diff.membership.removed).toEqual([
      {
        path: "kept.md",
        readMode: { kind: "full" },
      },
    ]);
  });

  it("compares duplicate retained paths by occurrence for read-mode drift", () => {
    const result = auditLoadSetManifest({
      baseline: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: [
          {
            path: "kept.md",
            readMode: { kind: "full" },
          },
          {
            path: "kept.md",
            readMode: { kind: "partial-strategic" },
          },
        ],
      },
      fresh: manifest(["kept.md", "kept.md"]),
    });

    expect(result.status).toBe("diverged");
    expect(result.diff.readModeChanges).toEqual([
      {
        path: "kept.md",
        expected: { kind: "partial-strategic" },
        actual: { kind: "full" },
      },
    ]);
  });

  it("flags manifest-version drift", () => {
    const result = auditLoadSetManifest({
      baseline: BASELINE,
      fresh: {
        ...BASELINE,
        manifestVersion: 2,
      } as unknown as LoadSetManifest,
    });

    expect(result.status).toBe("diverged");
    expect(result.diff.manifestVersion).toEqual({
      expected: LOAD_SET_MANIFEST_VERSION,
      actual: 2,
    });
  });

  it("flags read-mode changes on retained paths", () => {
    const result = auditLoadSetManifest({
      baseline: BASELINE,
      fresh: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: BASELINE.entries.map((entry) => entry.path === ".arc/reference/QUICK-REFERENCE.md"
          ? {
            ...entry,
            readMode: { kind: "full" },
          }
          : entry),
      },
    });

    expect(result.status).toBe("diverged");
    expect(result.diff.readModeChanges).toEqual([
      {
        path: ".arc/reference/QUICK-REFERENCE.md",
        expected: {
          kind: "partial-section",
          heading: "Environment & Path Context",
        },
        actual: { kind: "full" },
      },
    ]);
  });

  it("flags same-slot path drift separately from membership changes", () => {
    const result = auditLoadSetManifest({
      baseline: manifest(["universal.md", ".arc/active/meta-before.md", "workflow.md"]),
      fresh: manifest(["universal.md", ".arc/active/meta-after.md", "workflow.md"]),
    });

    expect(result.status).toBe("diverged");
    expect(result.diff.pathDrifts).toEqual([
      {
        index: 1,
        expected: {
          path: ".arc/active/meta-before.md",
          readMode: { kind: "full" },
        },
        actual: {
          path: ".arc/active/meta-after.md",
          readMode: { kind: "full" },
        },
      },
    ]);
    expect(result.diff.membership).toEqual({
      added: [],
      removed: [],
    });
  });

  it("flags same-slot path drift even when the read mode changes", () => {
    const result = auditLoadSetManifest({
      baseline: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: [
          {
            path: "context/before.md",
            readMode: { kind: "partial-strategic" },
          },
        ],
      },
      fresh: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: [
          {
            path: "context/after.md",
            readMode: { kind: "full" },
          },
        ],
      },
    });

    expect(result.status).toBe("diverged");
    expect(result.diff.pathDrifts).toEqual([
      {
        index: 0,
        expected: {
          path: "context/before.md",
          readMode: { kind: "partial-strategic" },
        },
        actual: {
          path: "context/after.md",
          readMode: { kind: "full" },
        },
      },
    ]);
    expect(result.diff.readModeChanges).toEqual([]);
    expect(result.diff.membership).toEqual({ added: [], removed: [] });
  });

  it("does not hide duplicate membership drift sharing a substituted path", () => {
    const added = auditLoadSetManifest({
      baseline: manifest(["context/before.md"]),
      fresh: manifest(["context/after.md", "context/after.md"]),
    });
    const removed = auditLoadSetManifest({
      baseline: manifest(["context/before.md", "context/before.md"]),
      fresh: manifest(["context/after.md"]),
    });

    expect(added.diff.pathDrifts).toHaveLength(1);
    expect(added.diff.membership.added).toEqual([
      {
        path: "context/after.md",
        readMode: { kind: "full" },
      },
    ]);
    expect(removed.diff.pathDrifts).toHaveLength(1);
    expect(removed.diff.membership.removed).toEqual([
      {
        path: "context/before.md",
        readMode: { kind: "full" },
      },
    ]);
  });

  it("does not hide retained duplicate read-mode drift sharing a substituted path", () => {
    const result = auditLoadSetManifest({
      baseline: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: [
          {
            path: "context/before.md",
            readMode: { kind: "full" },
          },
          {
            path: "context/before.md",
            readMode: { kind: "partial-strategic" },
          },
        ],
      },
      fresh: manifest(["context/after.md", "context/before.md"]),
    });

    expect(result.diff.pathDrifts).toHaveLength(1);
    expect(result.diff.readModeChanges).toEqual([
      {
        path: "context/before.md",
        expected: { kind: "partial-strategic" },
        actual: { kind: "full" },
      },
    ]);
  });

  it("returns a structured diff renderable by the recovery workflow", () => {
    const result = auditLoadSetManifest({
      baseline: BASELINE,
      fresh: {
        manifestVersion: LOAD_SET_MANIFEST_VERSION,
        entries: [
          BASELINE.entries[0]!,
          {
            path: ".arc/reference/QUICK-REFERENCE.md",
            readMode: { kind: "full" },
          },
          {
            path: ".arc/active/tasks-renamed.md",
            readMode: { kind: "partial-strategic" },
          },
          {
            path: ".arc/reference/strategies/project/extra-context.md",
            readMode: { kind: "full" },
          },
        ],
      },
    });

    expect(result).toMatchObject({
      status: "diverged",
      diverged: true,
      diff: {
        membership: {
          added: [
            {
              path: ".arc/reference/strategies/project/extra-context.md",
            },
          ],
          removed: [],
        },
        readModeChanges: [
          {
            path: ".arc/reference/QUICK-REFERENCE.md",
          },
        ],
        pathDrifts: [
          {
            index: 2,
            expected: {
              path: ".arc/active/tasks-compaction-recovery.md",
            },
            actual: {
              path: ".arc/active/tasks-renamed.md",
            },
          },
        ],
      },
    });
  });
});
