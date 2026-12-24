import { makeHuskStamp } from "../../helpers/worktree-husk-fixture.js";
import { fixtureHuskProof } from "../../helpers/worktree-husk-fixture.js";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { fixturePath } from "../../helpers/fixture-path.js";

import {
  findStaleWorktreeCandidates,
  runStaleWorktreeSweep as runStaleWorktreeSweepCore,
  type RunStaleWorktreeSweepOptions,
} from "../../../src/lib/session-init/stale-worktree-sweep.js";
import { StaleWorktreeSweepResultSchema } from "../../../src/lib/session-init/stale-worktree-sweep-schema.js";
import type { WorktreeRosterResult } from "../../../src/lib/git/worktree-roster.js";
import type { GitExec } from "../../../src/lib/git/exec.js";
import type { ObjectAvailabilityResult } from "../../../src/lib/git/object-availability.js";
import type { RemoteHeadSnapshotResult } from "../../../src/lib/git/remote-ref-reader.js";
import type { WorktreeMarkerReadResult, WorktreeSubject } from "../../../src/lib/git/worktree-marker.js";
import type { UserSurfaceMigrationFs } from "../../../src/lib/user-surface-migration.js";
import type { DerivedCheckoutRow } from "../../../src/lib/locus/derived-roster.js";
import { worktreePorcelainZ } from "../../helpers/worktree-porcelain.js";
import { createLifecycleHarness } from "../../helpers/store/lifecycle-harness.js";
import { passingProjectionRemovalSlots } from "../../../src/lib/git/worktree-removal.js";
import { ArchiveQuarterSchema, canonicalDigest } from "../../../src/lib/kernel/index.js";
import { DerivedCheckoutRowSchema } from "../../../src/lib/locus/derived-schema.js";

it("does not report a reused live slug as a husk's completed work unit", async () => {
  const h = createLifecycleHarness(), head = "b".repeat(40), name = "shared";
  await h.seedMeta(name, { state: "Shipped", currentWorkflow: null }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  await h.seedMeta(name);
  const checkout = { folderPresent: true, path: "/wt/husk", head, branch: null, detached: true, primary: false };
  const row = DerivedCheckoutRowSchema.parse({ kind: "retired", subject: { kind: "work-unit", key: name }, checkout,
    markerGeneration: null, parentCheckoutPath: null, origin: null, identity: null, context: null, lifecycleLocation: "completed", diagnostics: [] });
  const result = await runStaleWorktreeSweep({ store: h.store, roster: { entries: [], warnings: [] }, derivedRoster: [row],
    worktreeIdentity: { kind: "primary" }, baseBranch: "main", exec: buildExec({ clean: true, merged: true }),
    readMarker: async () => stampedMarker({ kind: "work-unit", name }, { sha: head }),
    scanWorktrees: async () => ({ ok: true, worktrees: [checkout] }) });
  expect(result.worktrees).toContainEqual(expect.objectContaining({ kind: "husk", completedWorkUnit: null }));
});

const folderExists = vi.fn<() => Promise<boolean>>();
beforeEach(() => { folderExists.mockReset().mockResolvedValue(true); });
const shipped = new Set(["work-organization-reform"]);
const emptyBlobReader: RunStaleWorktreeSweepOptions["readBlob"] = async () => null;

function runStaleWorktreeSweep(
  options: Omit<RunStaleWorktreeSweepOptions, "readBlob" | "derivedRoster"> & {
    readBlob?: RunStaleWorktreeSweepOptions["readBlob"];
    derivedRoster?: RunStaleWorktreeSweepOptions["derivedRoster"];
  },
) {
  return runStaleWorktreeSweepCore({
    ...options,
    folderExists: options.folderExists ?? folderExists,
    readBlob: options.readBlob ?? emptyBlobReader,
    derivedRoster: options.derivedRoster ?? [],
  });
}

/** Roster with one shipped-WU worktree and one still-active worktree. */
function roster(): WorktreeRosterResult {
  return {
    entries: [
      {
        worktreePath: "/wt/wor",
        branch: "feat/work-organization-reform",
        metaFilePath: "/wt/wor/.arc/active/meta-work-organization-reform.md",
      },
      {
        worktreePath: "/wt/foundation",
        branch: "feat/worktree-foundation",
        metaFilePath: "/wt/foundation/.arc/active/meta-worktree-foundation.md",
      },
    ],
    warnings: [],
  };
}

describe("findStaleWorktreeCandidates", () => {
  it("surfaces a lingering worktree whose WU has shipped", () => {
    const result = findStaleWorktreeCandidates({
      roster: roster(),
      shipped,
      worktreeIdentity: { kind: "primary" },
    });

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.branch).toBe("feat/work-organization-reform");
  });

  it("does not surface a worktree whose WU is still active", () => {
    const result = findStaleWorktreeCandidates({
      roster: roster(),
      shipped,
      worktreeIdentity: { kind: "primary" },
    });

    const branches = result.candidates.map((c) => c.branch);
    expect(branches).not.toContain("feat/worktree-foundation");
  });

  it("scans no siblings outside the primary worktree (the resume path)", () => {
    const result = findStaleWorktreeCandidates({
      roster: roster(),
      shipped,
      worktreeIdentity: { kind: "linked", path: "/wt/foundation" },
    });

    expect(result.candidates).toEqual([]);
  });
});

/** Roster with a single shipped-WU worktree. */
function shippedRoster(): WorktreeRosterResult {
  return {
    entries: [
      {
        worktreePath: "/wt/wor",
        branch: "feat/work-organization-reform",
        metaFilePath: "/wt/wor/.arc/active/meta-work-organization-reform.md",
      },
    ],
    warnings: [],
  };
}

/**
 * git stub: `ls-tree` reflects the base-ref shipped set, `status --porcelain`
 * reflects `clean`, and `cherry` reflects `merged` (landed-in-base).
 */
function buildExec(opts: { clean: boolean; merged: boolean; shippedFromRef?: boolean }): GitExec {
  return (async (_cmd: string, args: string[]) => {
    if (args[0] === "ls-tree") {
      return {
        stdout: opts.shippedFromRef === false
          ? ""
          : ".arc/completed/2026-q2/10_work-organization-reform/meta-work-organization-reform.md\n",
        stderr: "",
      };
    }
    if (args[0] === "ls-files") return { stdout: "", stderr: "" };
    if (args[0] === "status") {
      return { stdout: opts.clean ? "" : " M file.ts\n", stderr: "" };
    }
    if (args[0] === "rev-list" && args[1] === "--min-parents=2") return { stdout: "", stderr: "" };
    if (args[0] === "cherry") {
      return { stdout: opts.merged ? "" : "+ deadbeef\n", stderr: "" };
    }
    if (args[0] === "worktree" && args[1] === "list") {
      return {
        stdout: worktreePorcelainZ(
          "worktree /primary\nHEAD 1111111111111111111111111111111111111111\nbranch refs/heads/main\n",
        ),
        stderr: "",
      };
    }
    throw new Error(`unexpected git invocation: ${args.join(" ")}`);
  }) as GitExec;
}

const presentMarker: WorktreeMarkerReadResult = {
  kind: "present",
  marker: {
    spawnedByArc: true,
    wuName: "work-organization-reform",
    spawningIdentity: "andrew",
    createdAt: "2026-05-01T00:00:00.000Z",
  },
};

function stampedMarker(
  subject: WorktreeSubject,
  options: { identity?: string; sha?: string; branch?: string } = {},
): WorktreeMarkerReadResult {
  const branch = options.branch
    ?? (subject.kind === "branch" ? subject.ref : `feat/${subject.kind === "work-unit" ? subject.name : subject.slug}`);
  return {
    kind: "present",
    marker: {
      spawnedByArc: true,
      ...(subject.kind === "errand" ? { createdFor: { ...subject, claimId: "a".repeat(32) }, provisioning: "ready" } : { createdFor: subject }),
      spawningIdentity: options.identity ?? "andrew",
      createdAt: "2026-05-01T00:00:00.000Z",
      husk: makeHuskStamp({
        sha: options.sha ?? "stamped",
        at: "2026-07-14T20:00:00.000Z",
        subject,
        branch,
      }),
    },
  };
}

const emptyUserSurfaceFs: UserSurfaceMigrationFs = {
  readDir: async () => [],
  readFile: async () => "",
  writeFile: async () => {},
  mkdir: async () => {},
};

const divergentUnknownUserSurfaceFs: UserSurfaceMigrationFs = {
  readDir: async (path) => {
    if (fixturePath(path) === "/wt/wor/.arc/user") {
      return [{ name: "andrew", isDirectory: () => true, isFile: () => false }];
    }
    if (fixturePath(path) === "/wt/wor/.arc/user/andrew") {
      return [{ name: "FUTURE.md", isDirectory: () => false, isFile: () => true }];
    }
    return [];
  },
  readFile: async (path) => fixturePath(path).startsWith("/primary/") ? "primary\n" : "linked\n",
  writeFile: async () => {},
  mkdir: async () => {},
};

function runSweep(opts: {
  clean: boolean;
  merged: boolean;
  marker: WorktreeMarkerReadResult;
  roster?: WorktreeRosterResult;
  userSurfaceFs?: UserSurfaceMigrationFs;
}) {
  return runStaleWorktreeSweep({
    roster: opts.roster ?? shippedRoster(),
    worktreeIdentity: { kind: "primary" },
    baseBranch: "main",
    exec: buildExec({ clean: opts.clean, merged: opts.merged }),
    readMarker: async () => opts.marker,
    userSurfaceFs: opts.userSurfaceFs ?? emptyUserSurfaceFs,
  });
}

describe("runStaleWorktreeSweep", () => {
  it("does not authorize shipped-worktree cleanup without exact base evidence", async () => {
    const result = await runSweep({ clean: true, merged: true, marker: presentMarker });

    expect(result.worktrees).toHaveLength(1);
    expect(result.worktrees[0]?.branch).toBe("feat/work-organization-reform");
    expect(result.worktrees[0]?.decision).toEqual({ action: "blocked", reason: "evidence-unavailable" });
  });

  it("is external when the worktree carries no ARC marker", async () => {
    const result = await runSweep({ clean: true, merged: true, marker: { kind: "absent" } });

    expect(result.worktrees[0]?.decision).toEqual({ action: "external" });
  });

  it("blocks (never offers) a shipped worktree with uncommitted changes", async () => {
    const result = await runSweep({ clean: false, merged: true, marker: presentMarker });

    expect(result.worktrees[0]?.decision).toEqual({ action: "blocked", reason: "uncommitted" });
  });

  it("does not claim a branch is unmerged without exact base evidence", async () => {
    const result = await runSweep({ clean: true, merged: false, marker: presentMarker });

    expect(result.worktrees[0]?.decision).toEqual({ action: "blocked", reason: "evidence-unavailable" });
  });

  it("blocks a clean shipped worktree with unreconciled ignored identity-global files", async () => {
    const result = await runSweep({
      clean: true,
      merged: true,
      marker: presentMarker,
      userSurfaceFs: divergentUnknownUserSurfaceFs,
    });

    expect(result.worktrees[0]?.decision).toEqual({ action: "blocked", reason: "user-surfaces" });
  });

  it("reports no worktrees when none of the roster's WUs have shipped", async () => {
    const roster: WorktreeRosterResult = {
      entries: [{ worktreePath: "/wt/foundation", branch: "feat/worktree-foundation" }],
      warnings: [],
    };
    const result = await runSweep({ clean: true, merged: true, marker: presentMarker, roster });

    expect(result.worktrees).toEqual([]);
  });

  it("reports no worktrees outside the primary worktree", async () => {
    const result = await runStaleWorktreeSweep({
      roster: shippedRoster(),
      worktreeIdentity: { kind: "linked", path: "/wt/wor" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }),
      readMarker: async () => presentMarker,
      userSurfaceFs: emptyUserSurfaceFs,
    });

    expect(result.worktrees).toEqual([]);
  });

  it("does not project retained branched roles from a linked worktree", async () => {
    const retainedPath = "/wt/retained";
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "linked", path: "/wt/current" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }),
      readMarker: async () => presentMarker,
      userSurfaceFs: emptyUserSurfaceFs,
      derivedRoster: [derivedWorkUnitRow("work-organization-reform", retainedPath)],
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [{
          folderPresent: true,
          path: retainedPath,
          head: "1111111111111111111111111111111111111111",
          branch: "feat/work-organization-reform",
          detached: false,
          primary: false,
        }],
      }),
    });

    expect(result.worktrees).toEqual([]);
  });

  it("reads shipped WUs from the base ref instead of the working tree", async () => {
    const result = await runStaleWorktreeSweep({
      roster: shippedRoster(),
      worktreeIdentity: { kind: "primary" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: true, shippedFromRef: true }),
      readMarker: async () => presentMarker,
      userSurfaceFs: emptyUserSurfaceFs,
    });

    expect(result.worktrees).toHaveLength(1);
  });

  it("classifies a removable worktree from the exact advertised base OID", async () => {
    const baseOid = "b".repeat(40);
    const exec: GitExec = async (_command, args, execOptions) => {
      if (args[0] === "ls-tree") {
        if (args[4] !== baseOid) return { stdout: "", stderr: "" };
        if (execOptions?.objectAccess !== "local-only") throw new Error("object access was not local-only");
        return {
          stdout: ".arc/completed/2026-q2/10_work-organization-reform/meta-work-organization-reform.md\n",
          stderr: "",
        };
      }
      if (args[0] === "ls-files") return { stdout: "", stderr: "" };
      if (args[0] === "status") return { stdout: "", stderr: "" };
      if (args[0] === "rev-list" && args[1] === "--min-parents=2" && args[3] === `^${baseOid}` && execOptions?.objectAccess === "local-only") return { stdout: "", stderr: "" };
      if (args[0] === "cherry") {
        if (args[1] !== baseOid) return { stdout: `+ ${"a".repeat(40)}\n`, stderr: "" };
        if (execOptions?.objectAccess !== "local-only") throw new Error("object access was not local-only");
        return { stdout: "", stderr: "" };
      }
      if (args[0] === "worktree" && args[1] === "list") {
        return {
          stdout: worktreePorcelainZ(
            "worktree /primary\nHEAD 1111111111111111111111111111111111111111\nbranch refs/heads/main\n",
          ),
          stderr: "",
        };
      }
      throw new Error(`unexpected git invocation: ${args.join(" ")}`);
    };

    const result = await runStaleWorktreeSweep({
      roster: shippedRoster(),
      worktreeIdentity: { kind: "primary" },
      baseBranch: "main",
      exec,
      readMarker: async () => presentMarker,
      userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } },
        history: { kind: "complete" },
      },
    });

    expect(result.worktrees[0]?.decision).toEqual({ action: "removable" });
  });

  it.each([
    {
      name: "pending-fetch",
      remoteSyncEnabled: true,
      snapshot: { kind: "available", scope: "all-heads", tips: { main: "b".repeat(40) } } as RemoteHeadSnapshotResult,
      objectAvailability: { kind: "complete", commits: { ["b".repeat(40)]: false } } as ObjectAvailabilityResult,
      remoteEvidence: "pending-fetch" as const,
    },
    {
      name: "unreachable",
      remoteSyncEnabled: true,
      snapshot: { kind: "unreachable", failureReason: "network" } as RemoteHeadSnapshotResult,
      objectAvailability: { kind: "unavailable", reason: "execution" } as ObjectAvailabilityResult,
      remoteEvidence: "unreachable" as const,
    },
    {
      name: "remote-base-absent",
      remoteSyncEnabled: true,
      snapshot: { kind: "available", scope: "all-heads", tips: {} } as RemoteHeadSnapshotResult,
      objectAvailability: { kind: "complete", commits: {} } as ObjectAvailabilityResult,
      remoteEvidence: "exact" as const,
    },
    {
      name: "not-applicable",
      remoteSyncEnabled: false,
      snapshot: { kind: "unreachable", failureReason: "network" } as RemoteHeadSnapshotResult,
      objectAvailability: { kind: "unavailable", reason: "execution" } as ObjectAvailabilityResult,
      remoteEvidence: "not-applicable" as const,
    },
  ])("does not authorize stale-worktree cleanup for $name evidence", async ({
    remoteSyncEnabled,
    snapshot,
    objectAvailability,
    remoteEvidence,
  }: {
    remoteSyncEnabled: boolean;
    snapshot: RemoteHeadSnapshotResult;
    objectAvailability: ObjectAvailabilityResult;
    remoteEvidence: "pending-fetch" | "unreachable" | "exact" | "not-applicable";
  }) => {
    const result = await runStaleWorktreeSweep({
      roster: shippedRoster(), worktreeIdentity: { kind: "primary" }, baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }), readMarker: async () => presentMarker,
      userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled, snapshot, objectAvailability, history: { kind: "complete" },
      },
    });

    // Incomplete evidence establishes no shipped set, so the sweep claims
    // nothing rather than reporting every roster entry as blocked residue.
    // The slot-level evidence is what carries the degradation.
    expect(result.worktrees).toEqual([]);
    expect(result.remoteEvidence).toBe(remoteEvidence);
  });

  it("keeps active, never-shipped worktrees out of the sweep when evidence is incomplete", async () => {
    const result = await runStaleWorktreeSweep({
      roster: roster(), worktreeIdentity: { kind: "primary" }, baseBranch: "main",
      exec: buildExec({ clean: false, merged: false }), readMarker: async () => presentMarker,
      userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "unreachable", failureReason: "network" },
        objectAvailability: { kind: "unavailable", reason: "execution" },
        history: { kind: "complete" },
      },
    });

    expect(result.worktrees).toEqual([]);
    expect(result.retirements).toEqual([]);
    expect(result.remoteEvidence).toBe("unreachable");
  });

  it.each(["index", "graph"] as const)("propagates an exact-base %s local failure", async (failure) => {
    const baseOid = "b".repeat(40);
    const exec: GitExec = async (_command, args) => {
      if (args[0] === "ls-tree") {
        if (failure === "index") throw new Error("completed index failed");
        return {
          stdout: ".arc/completed/2026-q2/10_work-organization-reform/meta-work-organization-reform.md\n",
          stderr: "",
        };
      }
      if (args[0] === "ls-files") return { stdout: "", stderr: "" };
      if (args[0] === "status") return { stdout: "", stderr: "" };
      if (args[0] === "cherry") throw new Error("graph failed");
      if (args[0] === "worktree" && args[1] === "list") {
        return {
          stdout: worktreePorcelainZ(
            "worktree /primary\nHEAD 1111111111111111111111111111111111111111\nbranch refs/heads/main\n",
          ),
          stderr: "",
        };
      }
      throw new Error(`unexpected git invocation: ${args.join(" ")}`);
    };

    await expect(runStaleWorktreeSweep({
      roster: shippedRoster(), worktreeIdentity: { kind: "primary" }, baseBranch: "main", exec,
      readMarker: async () => presentMarker, userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } },
        history: { kind: "complete" },
      },
    })).rejects.toThrow(failure === "index" ? "completed index failed" : "graph failed");
  });

  it("reports detached stamped husks through exact-HEAD cleanup decisions", async () => {
    const huskMarker = stampedMarker({ kind: "work-unit", name: "work-organization-reform" });
    const result = await runStaleWorktreeSweep({
      baseEvidence: { remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: "b".repeat(40) } },
        objectAvailability: { kind: "complete", commits: { ["b".repeat(40)]: true } }, history: { kind: "complete" } },
      revalidateEvidence: async () => true,
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "primary" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }),
      readMarker: async () => huskMarker,
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [
          { folderPresent: true, path: "/wt/husk", head: "stamped", branch: null, detached: true, primary: false },
          { folderPresent: true, path: "/wt/moved", head: "moved", branch: null, detached: true, primary: false },
        ],
      }),
    });

    expect(result.worktrees).toMatchObject([
      {
        kind: "husk",
        worktreePath: "/wt/husk",
        branch: null,
        subject: { kind: "work-unit", name: "work-organization-reform" },
        stampedBranch: "feat/work-organization-reform",
        stamp: fixtureHuskProof,
        completedWorkUnit: "work-organization-reform",
        decision: { action: "removable" },
      },
      {
        kind: "husk",
        worktreePath: "/wt/moved",
        branch: null,
        subject: { kind: "work-unit", name: "work-organization-reform" },
        stampedBranch: "feat/work-organization-reform",
        stamp: fixtureHuskProof,
        completedWorkUnit: "work-organization-reform",
        decision: { action: "blocked", reason: "head-moved" },
      },
    ]);
  });

  it.each([
    { hiding: "evidence-unavailable", baseEvidence: undefined },
    { hiding: "evidence-mismatch", baseEvidence: { remoteSyncEnabled: true,
      snapshot: { kind: "available", scope: "all-heads", tips: { main: "b".repeat(40) } },
      objectAvailability: { kind: "complete", commits: { ["b".repeat(40)]: true } }, history: { kind: "complete" } } },
  ] as const)("reports a husk's moved HEAD beside the $hiding reason that hides it", async ({ hiding, baseEvidence }) => {
    const result = await runStaleWorktreeSweep({
      baseEvidence, revalidateEvidence: async () => false,
      roster: { entries: [], warnings: [] }, worktreeIdentity: { kind: "primary" }, baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }),
      readMarker: async () => stampedMarker({ kind: "errand", slug: "tidy-hooks" }),
      scanWorktrees: async () => ({ ok: true, worktrees: [
        { folderPresent: true, path: "/wt/moved", head: "moved", branch: null, detached: true, primary: false },
        { folderPresent: true, path: "/wt/unmoved", head: "stamped", branch: null, detached: true, primary: false },
      ] }),
    });

    expect(result.worktrees).toMatchObject([
      { worktreePath: "/wt/moved", decision: { action: "blocked", reason: hiding }, movedHead: { stamped: "stamped", current: "moved" } },
      { worktreePath: "/wt/unmoved", decision: { action: "blocked", reason: hiding } },
    ]);
    expect(result.worktrees[1]).not.toHaveProperty("movedHead");
    expect(StaleWorktreeSweepResultSchema.safeParse(result).success).toBe(true);
  });

  describe("a husk whose projection release did not finish", () => {
    const localBase = "c".repeat(40), exactBase = "b".repeat(40);
    async function sweepHeldHusk(change: { held?: boolean; clean?: boolean; head?: string; exact?: boolean;
      base?: () => Promise<{ stdout: string; stderr: string }>; proven?: boolean } = {}) {
      const holds = vi.fn(async () => change.held ?? true);
      const revalidateEvidence = vi.fn(async () => change.proven ?? true);
      const checkout = { folderPresent: true, path: "/wt/husk", head: change.head ?? "stamped", branch: null, detached: true, primary: false };
      const row = DerivedCheckoutRowSchema.parse({ kind: "retired", subject: { kind: "work-unit", key: "retired" }, checkout,
        markerGeneration: null, parentCheckoutPath: null, origin: null, identity: null, context: null, lifecycleLocation: "completed", diagnostics: [] });
      const exec = buildExec({ clean: change.clean ?? true, merged: true });
      const result = await runStaleWorktreeSweep({
        store: createLifecycleHarness().store, roster: { entries: [], warnings: [] }, derivedRoster: [row],
        worktreeIdentity: { kind: "primary" }, baseBranch: "main", revalidateEvidence,
        projectionRemovalSlots: { ...passingProjectionRemovalSlots, holds },
        ...(change.exact === true ? { baseEvidence: { remoteSyncEnabled: true,
          snapshot: { kind: "available" as const, scope: "all-heads" as const, tips: { main: exactBase } },
          objectAvailability: { kind: "complete" as const, commits: { [exactBase]: true } }, history: { kind: "complete" as const } } } : {}),
        exec: ((command, args, options) => args[0] === "rev-parse"
          ? (change.base ?? (async () => ({ stdout: localBase, stderr: "" })))() : exec(command, args, options)) as GitExec,
        readMarker: async () => stampedMarker({ kind: "work-unit", name: "retired", uid: "11111111-1111-4111-8111-111111111111" }),
        scanWorktrees: async () => ({ ok: true, worktrees: [checkout] }),
      });
      return { result, holds, revalidateEvidence, husk: result.worktrees[0] };
    }
    const retry = { argv: ["arc", "teardown", "11111111-1111-4111-8111-111111111111", "--husk", "/wt/husk"] };

    it("shows its exact retry on local base evidence, and stays blocked", async () => {
      const { result, husk, revalidateEvidence } = await sweepHeldHusk();
      expect(husk).toMatchObject({ decision: { action: "blocked", reason: "evidence-unavailable" }, unfinishedRelease: true, actions: [retry] });
      expect(revalidateEvidence).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), localBase);
      expect(StaleWorktreeSweepResultSchema.safeParse(result).success).toBe(true);
    });

    it.each([
      { name: "its projection was released", change: { held: false } },
      { name: "it has uncommitted changes", change: { clean: false } },
      { name: "its HEAD moved", change: { head: "moved" } },
      { name: "the local base does not prove its retirement", change: { proven: false } },
      { name: "no local base resolves", change: { base: () => Promise.reject(Object.assign(new Error("unknown ref"), { exitCode: 1 })) } },
    ])("shows no retry when $name", async ({ change }) => {
      const { husk } = await sweepHeldHusk(change);
      expect(husk).toMatchObject({ kind: "husk", decision: { action: "blocked", reason: "evidence-unavailable" } });
      expect(husk).not.toHaveProperty("unfinishedRelease");
      expect(husk?.actions).toBeUndefined();
    });

    it("keeps the sweep and names the husk when the local base cannot be read", async () => {
      const { result, husk } = await sweepHeldHusk({ base: () => Promise.reject(new Error("injected base failure")) });
      expect(husk).toMatchObject({ kind: "husk", decision: { action: "blocked", reason: "evidence-unavailable" } });
      expect(husk).not.toHaveProperty("unfinishedRelease");
      expect(result.warnings.join(" ")).toMatch(/\/wt\/husk.*injected base failure/u);
    });

    it("reads neither the projection nor the local base when remote evidence is exact", async () => {
      const { husk, holds, revalidateEvidence } = await sweepHeldHusk({ exact: true, base: () => Promise.reject(new Error("unexpected local base read")) });
      expect(husk).toMatchObject({ decision: { action: "removable" }, actions: [retry] });
      expect(husk).not.toHaveProperty("unfinishedRelease");
      expect(holds).not.toHaveBeenCalled();
      expect(revalidateEvidence).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), exactBase);
    });
  });

  it("projects a validated deferred rename move from branched topology", async () => {
    const head = "0123456789abcdef0123456789abcdef01234567";
    const marker: WorktreeMarkerReadResult = {
      kind: "present",
      marker: {
        spawnedByArc: true,
        wuName: "new-name",
        createdFor: { kind: "work-unit", name: "new-name" },
        spawningIdentity: "andrew",
        createdAt: "2026-07-23T00:00:00.000Z",
        renameMovePending: {
          oldSlug: "old-name",
          newSlug: "new-name",
          branch: "feat/new-name",
          head,
          from: "/wt/project.old-name",
          to: "/wt/project.new-name",
        },
      },
    };
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "linked", path: "/wt/project.old-name" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: false }),
      readMarker: async () => marker,
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [{
          folderPresent: true,
          path: "/wt/project.old-name",
          head,
          branch: "feat/new-name",
          detached: false,
          primary: false,
        }],
      }),
    });

    expect(result.renameMoves).toEqual([{
      oldSlug: "old-name",
      newSlug: "new-name",
      branch: "feat/new-name",
      head,
      from: "/wt/project.old-name",
      to: "/wt/project.new-name",
      remedy: {
        argv: ["git", "worktree", "move", "-f", "-f", "/wt/project.old-name", "/wt/project.new-name"],
        text: "Run git worktree move -f -f '/wt/project.old-name' '/wt/project.new-name' from outside the checkout, then run arc rename 'old-name' 'new-name' in '/wt/project.new-name' to settle the move.",
      },
      actions: [{
        argv: ["git", "worktree", "move", "-f", "-f", "/wt/project.old-name", "/wt/project.new-name"],
        text: "git worktree move -f -f '/wt/project.old-name' '/wt/project.new-name'",
      }, {
        argv: ["arc", "rename", "old-name", "new-name"],
        text: "arc rename 'old-name' 'new-name'",
      }],
    }]);
  });

  it("lists the repair for a branch-recorded move whose checkout went detached", async () => {
    const head = "0123456789abcdef0123456789abcdef01234567";
    const pending = { oldSlug: "old-name", newSlug: "new-name", branch: "feat/new-name", head,
      from: "/wt/project.old-name", to: "/wt/project.new-name" };
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "linked", path: "/wt/project.new-name" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: false }),
      readMarker: async () => ({ kind: "present", marker: { spawnedByArc: true, wuName: "new-name",
        createdFor: { kind: "work-unit", name: "new-name" }, spawningIdentity: "andrew", createdAt: "2026-07-23T00:00:00.000Z",
        renameMovePending: pending } }),
      scanWorktrees: async () => ({ ok: true, worktrees: [{ folderPresent: true, path: "/wt/project.new-name", head,
        branch: null, detached: true, primary: false }] }),
    });

    expect(result.renameMoves).toEqual([{ ...pending, actions: [], remedy: {
      text: "The checkout at '/wt/project.new-name' holds a detached HEAD, not the recorded branch 'feat/new-name'; "
        + "switch it back with git switch 'feat/new-name' to settle the move." } }]);
  });

  it("blocks a dirty stamped husk", async () => {
    const result = await runStaleWorktreeSweep({
      baseEvidence: { remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: "b".repeat(40) } },
        objectAvailability: { kind: "complete", commits: { ["b".repeat(40)]: true } }, history: { kind: "complete" } },
      revalidateEvidence: async () => true,
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "primary" },
      baseBranch: "main",
      exec: buildExec({ clean: false, merged: true }),
      readMarker: async () => stampedMarker({ kind: "work-unit", name: "work-organization-reform" }),
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [{ folderPresent: true, path: "/wt/dirty", head: "stamped", branch: null, detached: true, primary: false }],
      }),
    });

    expect(result.worktrees[0]?.decision).toEqual({ action: "blocked", reason: "uncommitted" });
  });

  it("reports recordless and errand husks without claiming WU completion", async () => {
    const markers = new Map<string, WorktreeMarkerReadResult>([
      ["/wt/recordless", stampedMarker({ kind: "branch", ref: "review/orphan" }, { branch: "review/orphan" })],
      ["/wt/errand", stampedMarker({ kind: "errand", slug: "tidy-hooks" }, { branch: "chore/tidy-hooks" })],
    ]);
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "primary" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }),
      readMarker: async (path) => markers.get(path) ?? { kind: "absent" },
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [
          { folderPresent: true, path: "/wt/recordless", head: "stamped", branch: null, detached: true, primary: false },
          { folderPresent: true, path: "/wt/errand", head: "stamped", branch: null, detached: true, primary: false },
        ],
      }),
    });

    expect(result.worktrees).toEqual([
      {
        kind: "husk",
        worktreePath: "/wt/recordless",
        branch: null,
        subject: { kind: "branch", ref: "review/orphan" },
        stampedBranch: "review/orphan",
        stamp: fixtureHuskProof,
        completedWorkUnit: null,
        decision: { action: "blocked", reason: "evidence-unavailable" },
      },
      {
        kind: "husk",
        worktreePath: "/wt/errand",
        branch: null,
        subject: { kind: "errand", slug: "tidy-hooks" },
        stampedBranch: "chore/tidy-hooks",
        stamp: fixtureHuskProof,
        completedWorkUnit: null,
        decision: { action: "blocked", reason: "evidence-unavailable" },
      },
    ]);
  });

  it("preserves current retirement evidence without revalidating against an inferred base", async () => {
    const marker = stampedMarker({ kind: "work-unit", name: "retired" });
    if (marker.kind !== "present" || marker.marker.husk === undefined) throw new Error("expected stamped marker");
    marker.marker.husk.authorization = "discard-confirmed";
    marker.marker.husk.remoteRef = null;
    marker.marker.husk.evidence = {
      kind: "git-transition",
      transition: "abandon",
      resultDigest: `sha256:${"2".repeat(64)}`,
    };
    const revalidateEvidence = vi.fn().mockResolvedValue(false);

    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "linked", path: "/wt/current" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: false }),
      readMarker: async () => marker,
      revalidateEvidence,
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [{ folderPresent: true, path: "/wt/sibling", head: "stamped", branch: null, detached: true, primary: false }],
      }),
    });

    expect(revalidateEvidence).not.toHaveBeenCalled();
    expect(result.worktrees[0]).toMatchObject({
      kind: "husk",
      stamp: { kind: "current", authorization: "discard-confirmed" },
      decision: { action: "blocked", reason: "evidence-unavailable" },
    });
  });

  it("revalidates a current husk against the exact advertised base OID", async () => {
    const baseOid = "b".repeat(40);
    const marker = stampedMarker({ kind: "work-unit", name: "retired" });
    if (marker.kind !== "present" || marker.marker.husk === undefined) throw new Error("expected stamped marker");
    marker.marker.husk.authorization = "discard-confirmed";
    marker.marker.husk.remoteRef = null;
    marker.marker.husk.evidence = {
      kind: "git-transition",
      transition: "abandon",
      resultDigest: `sha256:${"2".repeat(64)}`,
    };

    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "linked", path: "/wt/current" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: false }),
      readMarker: async () => marker,
      revalidateEvidence: async (_stamp, _decoded, suppliedBaseOid) => {
        if (suppliedBaseOid !== baseOid) throw new Error("stale base operand");
        return true;
      },
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } },
        history: { kind: "complete" },
      },
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [{ folderPresent: true, path: "/wt/sibling", head: "stamped", branch: null, detached: true, primary: false }],
      }),
    });

    expect(result.worktrees[0]?.decision).toEqual({ action: "removable" });
  });

  it("blocks a current husk with guidance when the advertised base object is incomplete", async () => {
    const baseOid = "b".repeat(40);
    const marker = stampedMarker({ kind: "work-unit", name: "retired" });
    if (marker.kind !== "present" || marker.marker.husk === undefined) throw new Error("expected stamped marker");
    marker.marker.husk.authorization = "discard-confirmed";
    marker.marker.husk.remoteRef = null;
    marker.marker.husk.evidence = {
      kind: "git-transition",
      transition: "abandon",
      resultDigest: `sha256:${"2".repeat(64)}`,
    };

    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] }, worktreeIdentity: { kind: "linked", path: "/wt/current" },
      baseBranch: "main", exec: buildExec({ clean: true, merged: true }), readMarker: async () => marker,
      revalidateEvidence: async () => true,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: false } },
        history: { kind: "complete" },
      },
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [{ folderPresent: true, path: "/wt/sibling", head: "stamped", branch: null, detached: true, primary: false }],
      }),
    });

    expect(result.worktrees[0]?.decision).toEqual({ action: "blocked", reason: "evidence-unavailable" });
    expect(result.warnings).toEqual([
      "Retirement evidence at /wt/sibling could not be revalidated without exact base evidence.",
    ]);
  });

  it("blocks current-husk retirement when shallow history prevents the exact proof", async () => {
    const baseOid = "b".repeat(40);
    const marker = stampedMarker({ kind: "work-unit", name: "retired" });
    if (marker.kind !== "present" || marker.marker.husk === undefined) throw new Error("expected stamped marker");
    marker.marker.husk.authorization = "discard-confirmed";
    marker.marker.husk.remoteRef = null;
    marker.marker.husk.evidence = {
      kind: "git-transition", transition: "abandon", resultDigest: `sha256:${"2".repeat(64)}`,
    };

    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] }, worktreeIdentity: { kind: "linked", path: "/wt/current" },
      baseBranch: "main", exec: buildExec({ clean: true, merged: true }), readMarker: async () => marker,
      revalidateEvidence: async () => true,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } },
        history: { kind: "shallow" },
      },
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [{ folderPresent: true, path: "/wt/sibling", head: "stamped", branch: null, detached: true, primary: false }],
      }),
    });

    expect(result.worktrees[0]?.decision).toEqual({ action: "blocked", reason: "evidence-unavailable" });
    expect(result.warnings).toHaveLength(1);
  });

  it("filters another identity's husk only in team mode", async () => {
    const options = {
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "primary" } as const,
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }),
      identity: "andrew",
      readMarker: async () => stampedMarker(
        { kind: "work-unit", name: "work-organization-reform" },
        { identity: "someone-else" },
      ),
      scanWorktrees: async () => ({
        ok: true as const,
        worktrees: [{ folderPresent: true, path: "/wt/other", head: "stamped", branch: null, detached: true, primary: false }],
      }),
    };

    const teamResult = await runStaleWorktreeSweep({ ...options, teamMode: true });
    const soloResult = await runStaleWorktreeSweep({ ...options, teamMode: false });

    expect(teamResult.worktrees).toEqual([]);
    expect(soloResult.worktrees).toHaveLength(1);
  });

  it("excludes absent and malformed detached markers", async () => {
    const markers = new Map<string, WorktreeMarkerReadResult>([
      ["/wt/absent", { kind: "absent" }],
      ["/wt/malformed", { kind: "malformed", path: "/wt/malformed/.arc/marker", message: "invalid JSON" }],
    ]);
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "primary" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }),
      readMarker: async (path) => markers.get(path) ?? { kind: "absent" },
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [
          { folderPresent: true, path: "/wt/absent", head: "one", branch: null, detached: true, primary: false },
          { folderPresent: true, path: "/wt/malformed", head: "two", branch: null, detached: true, primary: false },
        ],
      }),
    });

    expect(result.worktrees).toEqual([]);
  });

  it("warns and continues when one detached marker cannot be read", async () => {
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "primary" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }),
      readMarker: async (path) => {
        if (path === "/wt/unreadable") throw new Error("permission denied");
        return stampedMarker({ kind: "work-unit", name: "work-organization-reform" });
      },
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [
          { folderPresent: true, path: "/wt/unreadable", head: "stamped", branch: null, detached: true, primary: false },
          { folderPresent: true, path: "/wt/readable", head: "stamped", branch: null, detached: true, primary: false },
        ],
      }),
    });

    expect(result.worktrees).toHaveLength(1);
    expect(result.worktrees[0]?.worktreePath).toBe("/wt/readable");
    expect(result.warnings).toEqual([
      "Could not read detached worktree marker at /wt/unreadable: permission denied",
      "Retirement evidence at /wt/readable could not be revalidated without exact base evidence.",
    ]);
  });

  it("preserves branched reports and appends a warning when the detached scan fails", async () => {
    const result = await runStaleWorktreeSweep({
      roster: shippedRoster(),
      worktreeIdentity: { kind: "primary" },
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: true }),
      readMarker: async () => presentMarker,
      userSurfaceFs: emptyUserSurfaceFs,
      scanWorktrees: async () => ({ ok: false, message: "topology unavailable" }),
    });

    expect(result.worktrees).toHaveLength(1);
    expect(result.worktrees[0]?.kind).toBe("branched");
    expect(result.warnings).toEqual(["Could not scan registered worktrees: topology unavailable"]);
  });

  it("scans sibling husks from a linked worktree and excludes the exact current path", async () => {
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "linked", path: "/wt/current" },
      excludeWorktreePath: "/wt/current",
      identity: "andrew",
      teamMode: true,
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: false }),
      readMarker: async () => stampedMarker({ kind: "work-unit", name: "retired" }),
      scanWorktrees: async () => ({
        ok: true,
        worktrees: [
          { folderPresent: true, path: "/wt/current", head: "stamped", branch: null, detached: true, primary: false },
          { folderPresent: true, path: "/wt/sibling", head: "stamped", branch: null, detached: true, primary: false },
        ],
      }),
    });

    expect(result.worktrees.map((entry) => entry.worktreePath)).toEqual(["/wt/sibling"]);
  });

  it("does not scan linked worktree residues without a resolved identity", async () => {
    const scanWorktrees = vi.fn(async () => ({ ok: true as const, worktrees: [] }));
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "linked", path: "/wt/current" },
      identity: null,
      teamMode: true,
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: false }),
      scanWorktrees,
    });

    expect(result.worktrees).toEqual([]);
    expect(scanWorktrees).not.toHaveBeenCalled();
  });

  it("scans eligible linked worktree residues without an identity in solo mode", async () => {
    const scanWorktrees = vi.fn(async () => ({
      ok: true as const,
      worktrees: [{ folderPresent: true, path: "/wt/sibling", head: "stamped", branch: null, detached: true, primary: false }],
    }));
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: { kind: "linked", path: "/wt/current" },
      identity: null,
      teamMode: false,
      baseBranch: "main",
      exec: buildExec({ clean: true, merged: false }),
      readMarker: async () => stampedMarker({ kind: "work-unit", name: "work-organization-reform" }),
      scanWorktrees,
    });

    expect(scanWorktrees).toHaveBeenCalledTimes(1);
    expect(result.worktrees).toHaveLength(1);
    expect(result.worktrees[0]).toMatchObject({
      kind: "husk",
      worktreePath: "/wt/sibling",
      subject: { kind: "work-unit", name: "work-organization-reform" },
    });
  });
});

function derivedWorkUnitRow(name: string, path: string): DerivedCheckoutRow {
  return {
    kind: "work-unit",
    checkout: {
      folderPresent: true,
      path,
      head: "a".repeat(40),
      branch: `feat/${name}`,
      detached: false,
      primary: false,
    },
    markerGeneration: `sha256:${"b".repeat(64)}`,
    parentCheckoutPath: null,
    origin: null,
    identity: null,
    context: null,
    lifecycleLocation: "active",
    diagnostics: [],
    subject: { kind: "work-unit", key: name },
  };
}


describe("husk session actions", () => {
  const baseOid = "b".repeat(40);
  it("keeps a branch husk's strict Git proof under off-branch storage", async () => {
    const h = createLifecycleHarness(), subject = { kind: "branch" as const, ref: "review/leftover" };
    const marker = stampedMarker(subject, { sha: baseOid });
    if (marker.kind !== "present" || marker.marker.husk === undefined) throw new Error("missing stamp");
    marker.marker.husk.authorization = "merged-preserved";
    marker.marker.husk.evidence = { kind: "shipped", expectedLifecycle: "completed",
      resultDigest: canonicalDigest({ subject }), baseProofOid: baseOid };
    const ordinaryExec = buildExec({ clean: true, merged: true });
    const checkout = { folderPresent: true, path: "/wt/husk", head: baseOid, branch: null, detached: true, primary: false };
    const result = await runStaleWorktreeSweep({ store: h.store,
      derivedRoster: [DerivedCheckoutRowSchema.parse({ kind: "unmanaged-checkout", checkout, subject: null,
        markerGeneration: null, parentCheckoutPath: null, origin: null, identity: null, context: null,
        lifecycleLocation: null, diagnostics: [] })],
      roster: { entries: [], warnings: [] }, worktreeIdentity: { kind: "primary" }, baseBranch: "main",
      exec: async (command, args, options) => args[0] === "rev-parse" ? { stdout: baseOid, stderr: "" }
        : args[0] === "merge-base" ? { stdout: "", stderr: "" } : ordinaryExec(command, args, options),
      readMarker: async () => marker,
      scanWorktrees: async () => ({ ok: true, worktrees: [checkout] }),
      baseEvidence: { remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } }, history: { kind: "complete" } },
    });
    expect(result.worktrees[0]).toMatchObject({ kind: "husk", decision: { action: "removable" },
      actions: [{ argv: ["arc", "teardown", "--branch", subject.ref] }] });
  });
  it("quotes a spaced native husk path in display text while preserving argv", async () => {
    const path = "/wt/husk with spaces", uid = "10000000-0000-4000-8000-000000000001";
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] }, worktreeIdentity: { kind: "primary" },
      baseBranch: "main", exec: buildExec({ clean: true, merged: true }), revalidateEvidence: async () => true,
      readMarker: async () => stampedMarker({ kind: "work-unit", name: "retired", uid }),
      scanWorktrees: async () => ({ ok: true, worktrees: [
        { folderPresent: true, path, head: "stamped", branch: null, detached: true, primary: false },
      ] }),
      baseEvidence: { remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } }, history: { kind: "complete" } },
    });
    const action = result.worktrees[0]?.actions?.[0];
    expect(action?.argv).toEqual(["arc", "teardown", uid, "--husk", path]);
    expect(action?.text).toContain("'" + path + "'");
  });
  it.each([
    ["work-unit", "primary", ["arc", "teardown", "retired"]],
    ["work-unit", "linked", ["arc", "teardown", "retired", "--husk", "/wt/husk"]],
    ["branch", "primary", ["arc", "teardown", "--branch", "review/leftover"]],
    ["branch", "linked", null],
    ["errand", "primary", null],
    ["errand", "linked", null],
  ] as const)("offers %s cleanup from %s", async (kind, locus, argv) => {
    const subject = kind === "work-unit" ? { kind, name: "retired" }
      : kind === "branch" ? { kind, ref: "review/leftover" } : { kind, slug: "tidy" };
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] },
      worktreeIdentity: locus === "primary" ? { kind: "primary" } : { kind: "linked", path: "/wt/current" },
      baseBranch: "main", exec: buildExec({ clean: true, merged: true }), revalidateEvidence: async () => true,
      readMarker: async () => stampedMarker(subject),
      scanWorktrees: async () => ({ ok: true, worktrees: [
        { folderPresent: true, path: "/wt/husk", head: "stamped", branch: null, detached: true, primary: false },
      ] }),
      baseEvidence: { remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } }, history: { kind: "complete" } },
    });
    const report = result.worktrees[0];
    if (report?.kind !== "husk") throw new Error("expected a husk report");
    expect(report.actions).toHaveLength(1);
    expect(report?.actions?.[0]?.text).toContain(argv === null ? "/wt/husk" : "arc teardown");
    if (argv === null) expect(report?.actions?.[0]).not.toHaveProperty("argv");
    else expect(report?.actions?.[0]?.argv).toEqual(argv);
  });
  it("leaves an untrusted stamp for a manual decision", async () => {
    const marker = stampedMarker({ kind: "work-unit", name: "retired" });
    if (marker.kind !== "present" || marker.marker.husk === undefined) throw new Error("missing stamp");
    marker.marker.husk.authorization = "future-policy";
    const result = await runStaleWorktreeSweep({
      roster: { entries: [], warnings: [] }, worktreeIdentity: { kind: "primary" },
      baseBranch: "main", exec: buildExec({ clean: true, merged: true }), revalidateEvidence: async () => true, readMarker: async () => marker,
      scanWorktrees: async () => ({ ok: true, worktrees: [
        { folderPresent: true, path: "/wt/husk", head: "stamped", branch: null, detached: true, primary: false },
      ] }),
    });
    expect(result.worktrees[0]).toMatchObject({ stamp: { kind: "manual-only" }, actions: [{ text: expect.stringContaining("/wt/husk") }] });
    const report = result.worktrees[0];
    if (report?.kind !== "husk") throw new Error("expected a husk report");
    expect(report.actions?.[0]).not.toHaveProperty("argv");
  });
});
