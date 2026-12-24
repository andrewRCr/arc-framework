import { beforeEach, describe, it, expect, vi } from "vitest";

import { runBranchGoneRecovery as runBranchGoneRecoveryCore, type RunBranchGoneRecoveryOptions } from "../../../src/lib/session-init/branch-gone-recovery.js";
import type { CleanupBaseEvidence } from "../../../src/lib/session-init/cleanup-remote-evidence.js";
import type { ExecResult, GitExec, GitExecOptions } from "../../../src/lib/git/exec.js";
import type {
  WorktreeRosterEntry,
  WorktreeRosterResult,
} from "../../../src/lib/git/worktree-roster.js";
import type { WorktreeMarkerReadResult } from "../../../src/lib/git/worktree-marker.js";
import type { UserSurfaceMigrationFs } from "../../../src/lib/user-surface-migration.js";
import { fixturePath } from "../../helpers/fixture-path.js";
import { worktreePorcelainZ } from "../../helpers/worktree-porcelain.js";

const folderExists = vi.fn<() => Promise<boolean>>();
beforeEach(() => { folderExists.mockReset().mockResolvedValue(true); });

function runBranchGoneRecovery(options: Omit<RunBranchGoneRecoveryOptions, "derivedRoster"> & Partial<Pick<RunBranchGoneRecoveryOptions, "derivedRoster">>) {
  return runBranchGoneRecoveryCore({ ...options, folderExists: options.folderExists ?? folderExists, derivedRoster: options.derivedRoster ?? options.roster.entries.map((entry) => ({
    kind: "unmanaged-checkout" as const, subject: null, markerGeneration: null, parentCheckoutPath: null,
    origin: null, identity: null, context: null, lifecycleLocation: null, diagnostics: [],
    checkout: { path: entry.worktreePath, branch: entry.branch ?? null, head: "a".repeat(40), detached: false, primary: false, folderPresent: true },
  })) });
}

const PRESENT_MARKER: WorktreeMarkerReadResult = {
  kind: "present",
  marker: {
    spawnedByArc: true,
    wuName: "x",
    spawningIdentity: "andrew",
    createdAt: "2026-05-01T00:00:00Z",
  },
};

/**
 * Mock git: `status --porcelain` reports clean unless the worktree cwd is in
 * `dirty`; `cherry <base> <branch>` reports landed (empty output) when `branch`
 * is in `merged`, else lists an unmerged commit (`+ <sha>`).
 */
function buildExec(opts: { dirty?: Set<string>; merged?: Set<string> } = {}): GitExec {
  return vi.fn(async (_cmd: string, args: string[], options?: GitExecOptions): Promise<ExecResult> => {
    if (args[0] === "ls-files") return { stdout: "", stderr: "" };
    if (args[0] === "status") {
      const cwd = options?.cwd ?? "";
      return { stdout: opts.dirty?.has(cwd) ? " M file.ts\n" : "", stderr: "" };
    }
    if (args[0] === "rev-list" && args[1] === "--min-parents=2") return { stdout: "", stderr: "" };
    if (args[0] === "cherry") {
      const branch = args[2];
      if (branch !== undefined && opts.merged?.has(branch)) return { stdout: "", stderr: "" };
      return { stdout: `+ ${"d".repeat(40)}\n`, stderr: "" };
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
  });
}

function readMarkerFrom(
  map: Record<string, WorktreeMarkerReadResult>,
): (worktreePath: string) => Promise<WorktreeMarkerReadResult> {
  return async (worktreePath) => map[worktreePath] ?? { kind: "absent" };
}

function roster(entries: WorktreeRosterEntry[]): WorktreeRosterResult {
  return { entries, warnings: [] };
}

const emptyUserSurfaceFs: UserSurfaceMigrationFs = {
  readDir: async () => [],
  readFile: async () => "",
  writeFile: async () => {},
  mkdir: async () => {},
};

const divergentUnknownUserSurfaceFs: UserSurfaceMigrationFs = {
  readDir: async (path) => {
    if (fixturePath(path) === "/wt/a/.arc/user") {
      return [{ name: "andrew", isDirectory: () => true, isFile: () => false }];
    }
    if (fixturePath(path) === "/wt/a/.arc/user/andrew") {
      return [{ name: "FUTURE.md", isDirectory: () => false, isFile: () => true }];
    }
    return [];
  },
  readFile: async (path) => fixturePath(path).startsWith("/primary/") ? "primary\n" : "linked\n",
  writeFile: async () => {},
  mkdir: async () => {},
};

describe("runBranchGoneRecovery", () => {
  it("resolves to a lone live WU worktree, deriving its action from per-worktree signals", async () => {
    const baseOid = "b".repeat(40);
    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec: buildExec({ merged: new Set() }), // feat/a not merged → live
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }),
      userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } },
        history: { kind: "complete" },
      },
    });

    expect(result).toEqual({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "feat/a", worktreePath: "/wt/a", proposedAction: "switch" },
    });
  });

  it("offers removal for a shipped-and-clean WU worktree (merged + present marker)", async () => {
    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec: buildExec({ merged: new Set(["feat/a"]) }),
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }),
      userSurfaceFs: emptyUserSurfaceFs,
    });

    expect(result).toEqual({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "feat/a", worktreePath: "/wt/a", proposedAction: "removable", workUnitName: "x" },
    });
  });

  it("derives removability from the exact advertised base instead of a stale tracking ref", async () => {
    const baseOid = "b".repeat(40);
    const exec: GitExec = async (_command, args, options) => {
      if (args[0] === "worktree") {
        return {
          stdout: worktreePorcelainZ(
            "worktree /primary\nHEAD 1111111111111111111111111111111111111111\nbranch refs/heads/main\n",
          ),
          stderr: "",
        };
      }
      if (args[0] === "ls-files") return { stdout: "", stderr: "" };
      if (args[0] === "status") return { stdout: "", stderr: "" };
      if ((args[0] === "cherry" && args[1] === baseOid && args[2] === "feat/a")
        || (args[0] === "rev-list" && args[1] === "--min-parents=2" && args[2] === "feat/a" && args[3] === `^${baseOid}`)) {
        if (options?.objectAccess !== "local-only") throw new Error("object access was not local-only");
        return { stdout: "", stderr: "" };
      }
      throw new Error(`unexpected git invocation: ${args.join(" ")}`);
    };

    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec,
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }),
      userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } },
        history: { kind: "complete" },
      },
    });

    expect(result).toEqual({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "feat/a", worktreePath: "/wt/a", proposedAction: "removable", workUnitName: "x" },
    });
  });

  it("retains a worktree without removability authority when the advertised base object is missing", async () => {
    const baseOid = "b".repeat(40);
    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec: buildExec({ merged: new Set(["feat/a"]) }),
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }),
      userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: false } },
        history: { kind: "complete" },
      },
    });

    // The advertised base commit is not local, so containment could not be
    // established — the candidate surfaces for manual choice instead of
    // resolving as a proven singleton.
    expect(result).toEqual({
      kind: "unproven",
      remoteEvidence: "pending-fetch",
      candidates: [{ branch: "feat/a", worktreePath: "/wt/a", proposedAction: "switch" }],
    });
  });

  it.each([
    {
      name: "disabled remote inspection",
      evidence: {
        remoteSyncEnabled: false,
        snapshot: { kind: "unreachable", failureReason: "network" },
        objectAvailability: { kind: "unavailable", reason: "execution" },
        history: { kind: "unavailable", reason: "execution" },
      },
      // Remote inspection is off, so merge status was never established.
      publishedEvidence: { remoteEvidence: "not-applicable" },
    },
    {
      name: "unreachable remote",
      evidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "unreachable", failureReason: "network" },
        objectAvailability: { kind: "unavailable", reason: "execution" },
        history: { kind: "unavailable", reason: "execution" },
      },
      // The candidate's merged fact is unknown, so the published token says so.
      publishedEvidence: { remoteEvidence: "unreachable", failureReason: "network" },
    },
    {
      name: "absent advertised base",
      evidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: {} },
        objectAvailability: { kind: "complete", commits: {} },
        history: { kind: "complete" },
      },
      // The remote advertises no base tip, so nothing further remains to
      // establish and the ordinary exact cascade still applies.
      publishedEvidence: { remoteEvidence: "exact" },
    },
  ] satisfies Array<{ name: string; evidence: CleanupBaseEvidence; publishedEvidence: object }>)(
    "retains a non-removable worktree with $name",
    async ({ evidence, publishedEvidence }) => {
      const result = await runBranchGoneRecovery({
        roster: roster([
          { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
        ]),
        currentBranch: "feat/gone",
        baseBranch: "main",
        recentBranches: [],
        exec: buildExec({ merged: new Set(["feat/a"]) }),
        readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }),
        userSurfaceFs: emptyUserSurfaceFs,
        baseEvidence: evidence,
      });

      const candidate = { branch: "feat/a", worktreePath: "/wt/a", proposedAction: "switch" };

      // Exact evidence still resolves the tier; anything less surfaces the
      // candidate for manual choice rather than claiming a proven singleton.
      expect(result).toEqual(
        "remoteEvidence" in publishedEvidence && publishedEvidence.remoteEvidence === "exact"
          ? { kind: "resolved", ...publishedEvidence, candidate }
          : { kind: "unproven", ...publishedEvidence, candidates: [candidate] },
      );
    },
  );

  it("preserves external handling with exact evidence when the ownership marker is absent", async () => {
    const baseOid = "b".repeat(40);
    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec: buildExec({ merged: new Set(["feat/a"]) }),
      readMarker: readMarkerFrom({}),
      userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } },
        history: { kind: "complete" },
      },
    });

    expect(result).toEqual({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "feat/a", worktreePath: "/wt/a", proposedAction: "external" },
    });
  });

  it("refuses removability authority when shallow history prevents the exact merge proof", async () => {
    const baseOid = "b".repeat(40);
    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec: buildExec({ merged: new Set(["feat/a"]) }),
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }),
      userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } },
        history: { kind: "shallow" },
      },
    });

    expect(result).toEqual({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "feat/a", worktreePath: "/wt/a", proposedAction: "switch" },
    });
  });

  it("propagates an unexpected local graph failure from exact recovery evidence", async () => {
    const baseOid = "b".repeat(40);
    const exec: GitExec = async (_command, args) => {
      if (args[0] === "worktree") {
        return {
          stdout: worktreePorcelainZ(
            "worktree /primary\nHEAD 1111111111111111111111111111111111111111\nbranch refs/heads/main\n",
          ),
          stderr: "",
        };
      }
      if (args[0] === "ls-files") return { stdout: "", stderr: "" };
      if (args[0] === "status") return { stdout: "", stderr: "" };
      if (args[0] === "cherry") throw new Error("graph failed");
      throw new Error(`unexpected git invocation: ${args.join(" ")}`);
    };

    await expect(runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec,
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }),
      userSurfaceFs: emptyUserSurfaceFs,
      baseEvidence: {
        remoteSyncEnabled: true,
        snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
        objectAvailability: { kind: "complete", commits: { [baseOid]: true } },
        history: { kind: "complete" },
      },
    })).rejects.toThrow("graph failed");
  });

  it("keeps a merged WU worktree as a switch target when ignored user surfaces cannot reconcile", async () => {
    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec: buildExec({ merged: new Set(["feat/a"]) }),
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }),
      userSurfaceFs: divergentUnknownUserSurfaceFs,
    });

    expect(result).toEqual({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "feat/a", worktreePath: "/wt/a", proposedAction: "switch" },
    });
  });

  it("treats a meta-less (main/admin) worktree as a switch candidate without gathering signals", async () => {
    const readMarker = vi.fn(readMarkerFrom({}));
    const result = await runBranchGoneRecovery({
      roster: roster([{ worktreePath: "/wt/main", branch: "main" }]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec: buildExec(),
      readMarker,
      userSurfaceFs: emptyUserSurfaceFs,
    });

    expect(result).toEqual({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "main", worktreePath: "/wt/main", proposedAction: "switch" },
    });
    expect(readMarker).not.toHaveBeenCalled();
  });

  it("excludes the branch-gone branch from candidates", async () => {
    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/gone", branch: "feat/gone", metaFilePath: "/wt/gone/.arc/active/meta-gone.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec: buildExec(),
      readMarker: readMarkerFrom({}),
      userSurfaceFs: emptyUserSurfaceFs,
    });

    expect(result).toEqual({ kind: "main-fallback", remoteEvidence: "exact", baseBranch: "main" });
  });

  it("falls through to recent branches when no worktree candidates remain", async () => {
    const result = await runBranchGoneRecovery({
      roster: roster([]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: ["feat/recent"],
      exec: buildExec(),
      readMarker: readMarkerFrom({}),
      userSurfaceFs: emptyUserSurfaceFs,
    });

    expect(result).toEqual({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "feat/recent", proposedAction: "switch" },
    });
  });

  it("does not auto-select a verified recent singleton while eligible branch objects remain pending", async () => {
    const result = await runBranchGoneRecovery({
      roster: roster([]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: ["feat/recent"],
      recentPendingBranchCount: 1,
      exec: buildExec(),
      readMarker: readMarkerFrom({}),
      userSurfaceFs: emptyUserSurfaceFs,
    });

    expect(result).toEqual({
      kind: "pending",
      remoteEvidence: "pending-fetch",
      candidates: [{ branch: "feat/recent", proposedAction: "switch" }],
      pendingBranchCount: 1,
      refreshRemedy: {
        argv: ["arc", "active", "in-flight", "--json"],
        text: "Refresh live in-flight branch evidence.",
      },
    });
  });

  it("drops the base branch and worktree-represented branches from the recent tier", async () => {
    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      // Main and the represented branch drop; the remaining verified and pending lower tier cannot outrank feat/a.
      recentBranches: ["main", "feat/a", "feat/new"],
      recentPendingBranchCount: 2,
      exec: buildExec({ merged: new Set() }),
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }),
      userSurfaceFs: emptyUserSurfaceFs,
    });

    // Worktree tier is non-empty (feat/a), so it wins outright — recent tier not consulted.
    expect(result).toEqual({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "feat/a", worktreePath: "/wt/a", proposedAction: "switch" },
    });
  });

  it("surfaces multiple worktree candidates rather than guessing", async () => {
    const result = await runBranchGoneRecovery({
      roster: roster([
        { worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" },
        { worktreePath: "/wt/b", branch: "feat/b", metaFilePath: "/wt/b/.arc/active/meta-b.md" },
      ]),
      currentBranch: "feat/gone",
      baseBranch: "main",
      recentBranches: [],
      exec: buildExec({ merged: new Set() }),
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER, "/wt/b": PRESENT_MARKER }),
      userSurfaceFs: emptyUserSurfaceFs,
    });

    expect(result.kind).toBe("surface");
    if (result.kind === "surface") {
      expect(result.candidates.map((c) => c.branch)).toEqual(["feat/a", "feat/b"]);
    }
  });
});

describe("recovery folder observations", () => {
  it("rechecks an administrative destination's folder before switching and admits it after repair without removal probes", async () => {
    const input = { roster: roster([{ worktreePath: "/wt/admin", branch: "chore/admin" }]),
      currentBranch: "feat/gone", baseBranch: "main", recentBranches: ["chore/admin"], exec: buildExec(),
      readMarker: async (): Promise<WorktreeMarkerReadResult> => { throw new Error("Administrative destinations need no marker read"); },
      projectionRemovalSlots: { check: async (): Promise<never> => { throw new Error("No administrative removal check"); },
        persist: async (): Promise<never> => { throw new Error("No persist"); }, release: async (): Promise<never> => { throw new Error("No release"); } },
      userSurfaceFs: emptyUserSurfaceFs };
    folderExists.mockResolvedValue(false);
    expect(await runBranchGoneRecovery(input)).toMatchObject({ kind: "resolved", candidate: { worktreePath: "/wt/admin", proposedAction: "external" } });
    folderExists.mockResolvedValue(true);
    expect(await runBranchGoneRecovery(input)).toMatchObject({ kind: "resolved", candidate: { worktreePath: "/wt/admin", proposedAction: "switch" } });
    folderExists.mockRejectedValue(Object.assign(new Error("Cannot observe folder"), { code: "EACCES" }));
    expect(await runBranchGoneRecovery(input)).toMatchObject({ kind: "resolved", candidate: { worktreePath: "/wt/admin", proposedAction: "external" } });
  });
  function options() {
    return { roster: roster([{ worktreePath: "/wt/a", branch: "feat/a", metaFilePath: "/wt/a/.arc/active/meta-a.md" }]),
      currentBranch: "feat/gone", baseBranch: "main", recentBranches: ["feat/a"], exec: buildExec(),
      readMarker: readMarkerFrom({ "/wt/a": PRESENT_MARKER }), userSurfaceFs: emptyUserSurfaceFs };
  }
  it("maps a folder lost after the roster observation to external", async () => {
    folderExists.mockResolvedValue(false);
    expect(await runBranchGoneRecovery(options())).toMatchObject({ kind: "resolved", candidate: { proposedAction: "external" } });
  });
  it.each([true, false])("excludes missing registrations from both tiers (has meta=%s)", async (hasMeta) => {
    folderExists.mockResolvedValue(false);
    const input = options();
    if (!hasMeta) input.roster.entries = input.roster.entries.map(({ worktreePath, branch }) => ({ worktreePath, branch }));
    const derivedRoster = [{ kind: "unmanaged-checkout" as const, subject: null, markerGeneration: null,
      parentCheckoutPath: null, origin: null, identity: null, context: null, lifecycleLocation: null, diagnostics: [],
      checkout: { path: "/wt/a", branch: "feat/a", head: "a".repeat(40), detached: false, primary: false, folderPresent: false } }];
    const result = await runBranchGoneRecovery({ ...input, derivedRoster });
    expect(result).toMatchObject({ kind: "main-fallback", missingFolders: [{ worktreePath: "/wt/a", branch: "feat/a",
      actions: [{ text: expect.stringContaining("git worktree remove '/wt/a'") }] }] });
    expect(JSON.stringify(result)).toContain("still missing");
  });
  it.each([true, false])("keeps foreign-locked registrations separate (folder present=%s)", async (folderPresent) => {
    folderExists.mockResolvedValue(folderPresent);
    const input = { ...options(), exec: buildExec({ merged: new Set(["feat/a"]) }) };
    const exec: GitExec = async (command, args, opts) => args[0] === "worktree"
      ? { stdout: worktreePorcelainZ("worktree /primary\nHEAD " + "a".repeat(40) + "\nbranch refs/heads/main\n\nworktree /wt/a\nHEAD " + "a".repeat(40) + "\nbranch refs/heads/feat/a\nlocked owner\n"), stderr: "" }
      : input.exec(command, args, opts);
    const derivedRoster = [{ kind: "unmanaged-checkout" as const, subject: null, markerGeneration: null,
      parentCheckoutPath: null, origin: null, identity: null, context: null, lifecycleLocation: null, diagnostics: [],
      checkout: { path: "/wt/a", branch: "feat/a", head: "a".repeat(40), detached: false, primary: false, folderPresent } }];
    const result = await runBranchGoneRecovery({ ...input, exec, derivedRoster });
    if (folderPresent) expect(result).toMatchObject({ kind: "resolved", candidate: { proposedAction: "switch" } });
    else {
      expect(result).toMatchObject({ kind: "main-fallback", missingFolders: [{ worktreePath: "/wt/a" }] });
      expect(JSON.stringify(result)).toContain("git worktree unlock");
      expect(JSON.stringify(result)).toContain("still missing");
    }
  });

  it("reports an unobservable WU as external", async () => {
    const input = options();
    const exec: GitExec = async (command, args, opts) => {
      if (args[0] === "status") throw new Error("status failed");
      return input.exec(command, args, opts);
    };
    expect(await runBranchGoneRecovery({ ...input, exec })).toMatchObject({ kind: "resolved", candidate: { proposedAction: "external" } });
  });
  it("honors the projection check and retains a refused checkout as a switch target", async () => {
    const { passingProjectionRemovalSlots } = await import("../../../src/lib/git/worktree-removal.js");
    expect(await runBranchGoneRecovery({ ...options(), exec: buildExec({ merged: new Set(["feat/a"]) }), projectionRemovalSlots: { ...passingProjectionRemovalSlots,
      check: async () => ({ kind: "would-refuse", remedy: { text: "save projection", argv: ["arc", "save"] } }) },
    })).toMatchObject({ kind: "resolved", candidate: { proposedAction: "switch" } });
  });
});
