import { describe, expect, it } from "vitest";

import { LOAD_SET_MANIFEST_VERSION } from "../../../src/lib/load-set/types.js";
import { resolveLoadSetManifest } from "../../../src/lib/load-set/projection.js";

const BASE_INPUT = {
  identity: "andrew",
  activeWorkUnit: "loadset-projection",
  metaPath: ".arc/active/meta-loadset-projection.md",
  taskListPath: ".arc/active/tasks-loadset-projection.md",
  cohortDocPath: null,
} as const;

function fullEntry(path: string) {
  return { path, readMode: { kind: "full" } };
}

describe("resolveLoadSetManifest", () => {
  it("resolves planning sessions with the planning-stage lifecycle and no task-list entry", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "planning",
      planningStage: "create-spec",
    });

    expect(manifest.manifestVersion).toBe(LOAD_SET_MANIFEST_VERSION);
    expect(manifest.entries).toEqual([
      fullEntry(".arc/reference/agent-briefs/AGENT-BRIEF.ARC.md"),
      fullEntry(".arc/reference/agent-briefs/AGENT-BRIEF.PROJECT.md"),
      fullEntry(".arc/system/rules/DEV-RULES.ARC.md"),
      fullEntry(".arc/system/rules/DEV-RULES.PROJECT.md"),
      fullEntry(".arc/reference/strategies/STRATEGY-INDEX.md"),
      {
        path: ".arc/reference/QUICK-REFERENCE.md",
        readMode: {
          kind: "partial-section",
          heading: "Environment & Path Context",
        },
      },
      fullEntry(".arc/active/meta-loadset-projection.md"),
      fullEntry(".arc/user/andrew/loadset-projection/SESSION-NOTES.md"),
      fullEntry(".arc/user/andrew/WORKING-MEMORY.md"),
      fullEntry(".arc/system/workflows/arc/create-spec.md"),
    ]);
  });

  it("uses the resolver-provided identity-global root for WORKING-MEMORY only", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "execution",
      planningStage: null,
      workingMemoryPath: "/repo/.arc/user/andrew/WORKING-MEMORY.md",
    });

    expect(manifest.entries).toContainEqual(
      fullEntry(".arc/user/andrew/loadset-projection/SESSION-NOTES.md"),
    );
    expect(manifest.entries).toContainEqual(
      fullEntry("/repo/.arc/user/andrew/WORKING-MEMORY.md"),
    );
  });

  it("leaves harness-managed instruction files out of ARC recovery context", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "planning",
      planningStage: "create-spec",
    });

    expect(manifest.entries[0]).toEqual(fullEntry(".arc/reference/agent-briefs/AGENT-BRIEF.ARC.md"));
    expect(manifest.entries).not.toContainEqual(fullEntry("AGENTS.md"));
    expect(manifest.entries).not.toContainEqual(fullEntry("CLAUDE.md"));
  });

  it("returns detached copies of static context entries", () => {
    const first = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "planning",
      planningStage: "create-spec",
    });
    const second = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "planning",
      planningStage: "create-spec",
    });

    expect(first.entries[0]).not.toBe(second.entries[0]);
    expect(first.entries[0]?.readMode).not.toBe(second.entries[0]?.readMode);
    expect(first.entries[5]?.readMode).not.toBe(second.entries[5]?.readMode);
  });

  it("resolves execution sessions with the task-list slice and process-task-loop", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "execution",
      planningStage: null,
    });

    expect(manifest.entries).toContainEqual({
      path: ".arc/active/tasks-loadset-projection.md",
      readMode: { kind: "partial-strategic" },
    });
    expect(manifest.entries).toContainEqual(
      fullEntry(".arc/system/workflows/arc/process-task-loop.md"),
    );
  });

  it("resolves execution closeout with verify-work-unit and no task-list slice", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "execution",
      planningStage: null,
      workUnitStage: "verification-closeout",
    });

    expect(manifest.entries).not.toContainEqual({
      path: ".arc/active/tasks-loadset-projection.md",
      readMode: { kind: "partial-strategic" },
    });
    expect(manifest.entries).not.toContainEqual(
      fullEntry(".arc/system/workflows/arc/process-task-loop.md"),
    );
    expect(manifest.entries).toContainEqual(
      fullEntry(".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md"),
    );
  });

  it("resolves integration sessions with the integration lifecycle workflow", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "integration",
      planningStage: null,
    });

    expect(manifest.entries).not.toContainEqual({
      path: ".arc/active/tasks-loadset-projection.md",
      readMode: { kind: "partial-strategic" },
    });
    expect(manifest.entries).toContainEqual(
      fullEntry(".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md"),
    );
  });

  it("resolves integration task work without loading the ordinary integration workflow", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "integration",
      planningStage: null,
      workUnitStage: "task-work",
    });

    expect(manifest.entries).toContainEqual({
      path: ".arc/active/tasks-loadset-projection.md",
      readMode: { kind: "partial-strategic" },
    });
    expect(manifest.entries).toContainEqual(
      fullEntry(".arc/system/workflows/arc/process-task-loop.md"),
    );
    expect(manifest.entries).not.toContainEqual(
      fullEntry(".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md"),
    );
  });

  it("resolves integration verification without loading the ordinary integration workflow", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "integration",
      planningStage: null,
      workUnitStage: "verification-closeout",
    });

    expect(manifest.entries).toContainEqual(
      fullEntry(".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md"),
    );
    expect(manifest.entries).not.toContainEqual({
      path: ".arc/active/tasks-loadset-projection.md",
      readMode: { kind: "partial-strategic" },
    });
    expect(manifest.entries).not.toContainEqual(
      fullEntry(".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md"),
    );
  });

  it("resolves a singleton's reads with the first workflow, not preparation, and no task-list slice", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "prepublication",
      planningStage: null,
      workUnitStage: "verification-closeout",
    });

    expect(manifest.entries.slice(-1)).toEqual([
      fullEntry(".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md"),
    ]);
    expect(manifest.entries.filter(entry => entry.readMode.kind === "partial-strategic")).toEqual([]);
  });

  it("resolves prepublication sessions with preparation and no task-list slice", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "prepublication",
      planningStage: null,
    });

    expect(manifest.entries).not.toContainEqual({
      path: ".arc/active/tasks-loadset-projection.md",
      readMode: { kind: "partial-strategic" },
    });
    expect(manifest.entries).toContainEqual(
      fullEntry(".arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md"),
    );
    expect(manifest.entries).not.toContainEqual(
      fullEntry(".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md"),
    );
  });

  it("includes the cohort document alongside the selected workflow", () => {
    const manifest = resolveLoadSetManifest({
      ...BASE_INPUT,
      sessionType: "execution",
      planningStage: null,
      cohortDocPath: ".arc/backlog/planned/loadset/cohort-loadset.md",
    });

    expect(manifest.entries).toEqual(
      expect.arrayContaining([
        fullEntry(".arc/backlog/planned/loadset/cohort-loadset.md"),
      ]),
    );
    expect(manifest.entries).not.toContainEqual(
      fullEntry(".arc/system/extensions/post-context-load.md"),
    );
    expect(manifest.entries).not.toContainEqual(
      fullEntry(".arc/system/extensions/post-pr-open.md"),
    );
  });

  it("rejects unsafe repository-relative paths at projection time", () => {
    expect(() => resolveLoadSetManifest({
      ...BASE_INPUT,
      metaPath: "../meta-escape.md",
      sessionType: "planning",
      planningStage: "create-spec",
    })).toThrow("Load-set path must be repository-relative: ../meta-escape.md");
    expect(() => resolveLoadSetManifest({
      ...BASE_INPUT,
      taskListPath: "/tmp/tasks.md",
      sessionType: "execution",
      planningStage: null,
    })).toThrow("Load-set path must be repository-relative: /tmp/tasks.md");
    expect(() => resolveLoadSetManifest({
      ...BASE_INPUT,
      cohortDocPath: ".arc/backlog//cohort.md",
      sessionType: "integration",
      planningStage: null,
    })).toThrow("Load-set path must be repository-relative: .arc/backlog//cohort.md");
    expect(() => resolveLoadSetManifest({
      ...BASE_INPUT,
      metaPath: ".arc/active/CON/meta.md",
      sessionType: "planning",
      planningStage: "create-spec",
    })).toThrow("Load-set path segment must be safe: CON");
    expect(() => resolveLoadSetManifest({
      ...BASE_INPUT,
      taskListPath: ".arc/active/tasks.md ",
      sessionType: "execution",
      planningStage: null,
    })).toThrow("Load-set path segment must be safe: tasks.md ");
    expect(() => resolveLoadSetManifest({
      ...BASE_INPUT,
      cohortDocPath: ".arc/backlog/planned/name./cohort.md",
      sessionType: "integration",
      planningStage: null,
    })).toThrow("Load-set path segment must be safe: name.");
  });

  it("rejects unsafe user path segments before deriving personal context paths", () => {
    expect(() => resolveLoadSetManifest({
      ...BASE_INPUT,
      identity: "bad/name",
      sessionType: "planning",
      planningStage: "create-spec",
    })).toThrow("Load-set path segment must be safe: bad/name");
    expect(() => resolveLoadSetManifest({
      ...BASE_INPUT,
      activeWorkUnit: "CON",
      sessionType: "planning",
      planningStage: "create-spec",
    })).toThrow("Load-set path segment must be safe: CON");
  });
});

it.each([
  { placement: { kind: "active", scope: { kind: "project" } } as const, path: ".arc/active/meta-demo.md" },
  { placement: { kind: "completed", quarter: "2026-q4", sequence: "03" } as const, path: ".arc/completed/2026-q4/03_demo/meta-demo.md" },
])("projects the logical meta coordinates instead of the supplied stale path: $path", async ({ placement, path }) => {
  const { WorkUnitPlacementSchema } = await import("../../../src/lib/layout/index.js");
  const result = resolveLoadSetManifest({ ...BASE_INPUT, sessionType: "execution", planningStage: null,
    metaPath: ".arc/active/stale-meta.md", stateOffBranch: true,
    workUnit: { slug: "demo", placement: WorkUnitPlacementSchema.parse(placement) } });
  expect(result.entries).toContainEqual(fullEntry(path));
  expect(result.entries.some(entry => entry.path.includes("stale-meta") || entry.path.includes("SESSION-NOTES"))).toBe(false);
});

it.each([
  { placement: { kind: "active", scope: { kind: "project", location: { kind: "own", claim: "demo", layoutActive: "nested" } } }, path: ".arc/active/current/meta-demo.md" },
  { placement: { kind: "active", scope: { kind: "project", location: { kind: "another", item: "design-unit" } } }, path: ".arc/active/in-flight/design-units/demo/meta-demo.md" },
])("projects caller-resolved physical coordinates without trusting the stale path: $path", async ({ placement, path }) => {
  const { WorkUnitPlacementSchema } = await import("../../../src/lib/layout/index.js");
  const result = resolveLoadSetManifest({ ...BASE_INPUT, sessionType: "execution", planningStage: null,
    metaPath: ".arc/active/stale-meta.md", stateOffBranch: true,
    workUnit: { slug: "demo", placement: WorkUnitPlacementSchema.parse(placement) } });
  expect(result.entries).toContainEqual(fullEntry(path));
  expect(result.entries.some(entry => entry.path.includes("stale-meta") || entry.path.includes("SESSION-NOTES"))).toBe(false);
});
