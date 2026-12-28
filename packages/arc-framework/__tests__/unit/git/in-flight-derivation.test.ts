import { describe, it, expect, vi } from "vitest";

import {
  analyzeInFlightSnapshot,
  deriveInFlight,
  isEligibleInFlightBranch,
  renderInFlightWarning,
  type InFlightWarning,
} from "../../../src/lib/git/in-flight-derivation.js";
import type { ExecResult, GitExec } from "../../../src/lib/git/exec.js";
import type { WorktreeMarkerReadResult } from "../../../src/lib/git/worktree-marker.js";
import { renderMetaProjectionFile } from "../../../src/lib/active/meta-reader.js";
import { worktreePorcelainZ } from "../../helpers/worktree-porcelain.js";

const LIVE_REMOTE_TIP = "deadbeef".padEnd(40, "0");

/** Branches in each namespace the in-flight universe excludes: delivery members and review projections. */
const EXCLUDED_NAMESPACE_BRANCHES = ["delivery/example/first-member", "review-projection/example/1"] as const;

describe("isEligibleInFlightBranch", () => {
  it.each(EXCLUDED_NAMESPACE_BRANCHES)("excludes %s while preserving unrelated work-unit branches", (branch) => {
    const options = { baseBranch: "main", errandBranches: new Set<string>() };
    expect(isEligibleInFlightBranch(branch, options)).toBe(false);
    expect(isEligibleInFlightBranch("feat/unrelated", options)).toBe(true);
  });

  it.each(EXCLUDED_NAMESPACE_BRANCHES)("excludes checked-out %s from observed and supplied in-flight inputs", async (
    branch,
  ) => {
    const options = {
      worktrees: [{ path: "/repo.excluded", branch }],
      metas: {
        [`${branch}:.arc/active/meta-example.md`]: metaContent({ branch }),
      },
    };

    const observed = await deriveInFlight({
      exec: makeExec(options),
      localOnly: true,
      identity: null,
      teamMode: false,
    });
    const supplied = await deriveInFlight({
      exec: makeExec(options),
      branches: [branch],
      reachable: true,
      identity: null,
      teamMode: false,
    });

    for (const result of [observed, supplied]) {
      expect(result.entries).toEqual([]);
      expect(result.residue).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(result.snapshot.worktrees).toEqual({});
    }
  });

  it.each(EXCLUDED_NAMESPACE_BRANCHES)("never fetches or discovers a live-only %s through expansion", async (branch) => {
    const exec = makeExec({
      refSnapshots: [{}, {}],
      liveBranches: [branch],
      metas: {
        [`origin/${branch}:.arc/active/meta-example.md`]: metaContent({ branch }),
      },
    });

    const result = await deriveInFlight({
      exec,
      localOnly: false,
      expandLiveOnly: true,
      identity: null,
      teamMode: false,
    });

    expect(vi.mocked(exec).mock.calls.filter(([, args]) => args[0] === "fetch")).toEqual([]);
    expect(result.entries).toEqual([]);
    expect(result.residue).toEqual([]);
    expect(result.marks).toBeUndefined();
    expect(result.snapshot.refs).toEqual({});
  });
});

/** A meta-file body carrying the fields the derivation reads (Owner, Design, Cohort, Class, Priority, Depends On). */
function metaContent(
  fields: {
    state?: string;
    branch?: string;
    owner?: string;
    design?: string;
    cohort?: string;
    class?: string;
    priority?: string;
    dependsOn?: string;
  } = {},
): string {
  return [
    "# Metadata: x",
    "",
    "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
    "| --------- | --------- | ---------- | --------- | ------------ |",
    `| ${fields.state ?? "Active"} | ${fields.owner ?? "andrew"} | ${fields.branch ?? "__BRANCH__"} | ` +
      `${fields.class ?? ""} | ${fields.priority ?? "[none]"} |`,
    "",
    `- **Design:** ${fields.design ?? "[none]"}`,
    `- **Depends On:** ${fields.dependsOn ?? "[none]"}`,
    `- **Cohort:** ${fields.cohort ?? "[none]"}`,

    "",
    "---",
  ].join("\n");
}

/**
 * Build an exec stub that answers the two reads the derivation makes:
 * `git worktree list --porcelain` (branch → local worktree path) and
 * `git show <ref>:<path>` (meta content, or a not-found throw when absent).
 */
function makeExec(opts: {
  worktrees?: Array<{ path: string; branch: string }>;
  worktreeSnapshots?: Array<Array<{ path: string; branch: string }>>;
  worktreeError?: boolean;
  refError?: boolean;
  localRefs?: string[];
  refSnapshots?: Array<{
    remoteTracking?: Record<string, string>;
    localHeads?: Record<string, string>;
  }>;
  liveBranches?: string[] | "unreachable";
  ancestors?: Array<[ancestor: string, descendant: string]>;
  landedBranches?: string[];
  commitTimes?: Record<string, number>;
  listedPaths?: Record<string, string[]>;
  /** Keyed by the `git show` target `"<ref>:<path>"`; present keys resolve, absent keys throw. */
  metas?: Record<string, string>;
  transientMetaReadFailures?: Record<string, number>;
  commonDir?: string;
}): GitExec {
  const worktrees = opts.worktrees ?? [];
  const worktreeSnapshots = opts.worktreeSnapshots ?? null;
  const localRefs = opts.localRefs ?? [];
  const refSnapshots = opts.refSnapshots ?? null;
  const ancestors = new Set((opts.ancestors ?? []).map(([ancestor, descendant]) => `${ancestor}\0${descendant}`));
  const landedBranches = new Set(opts.landedBranches ?? []);
  const commitTimes = opts.commitTimes ?? {};
  const listedPaths = opts.listedPaths ?? {};
  const metas = opts.metas ?? {};
  const transientMetaReadFailures = { ...(opts.transientMetaReadFailures ?? {}) };
  const defaultSha = "0".repeat(40);
  let refReadCount = 0;
  let worktreeReadCount = 0;
  return vi.fn(async (_cmd, args): Promise<ExecResult> => {
    if (args[0] === "rev-parse" && args[1] === "--git-common-dir" && opts.commonDir !== undefined) {
      return { stdout: `${opts.commonDir}\n`, stderr: "" };
    }
    if (args[0] === "for-each-ref") {
      if (opts.refError) throw new Error("fatal: cannot list refs");
      if (refSnapshots !== null) {
        const snapshot = refSnapshots[Math.min(refReadCount, refSnapshots.length - 1)] ?? {};
        refReadCount += 1;
        const remote = Object.entries(snapshot.remoteTracking ?? {})
          .map(([branch, sha]) => `refs/remotes/origin/${branch}\t${sha}`);
        const local = Object.entries(snapshot.localHeads ?? {})
          .map(([branch, sha]) => `refs/heads/${branch}\t${sha}`);
        return { stdout: [...remote, ...local].join("\n"), stderr: "" };
      }
      return {
        stdout: localRefs.map((branch) => `refs/remotes/origin/${branch}\t${defaultSha}`).join("\n"),
        stderr: "",
      };
    }
    if (args[0] === "ls-remote") {
      if (opts.liveBranches === "unreachable") throw new Error("fatal: unreachable");
      return {
        stdout: (opts.liveBranches ?? [])
          .map((branch) => `${LIVE_REMOTE_TIP}\trefs/heads/${branch}`)
          .join("\n"),
        stderr: "",
      };
    }
    if (args[0] === "worktree" && args[1] === "list") {
      if (opts.worktreeError) throw new Error("fatal: cannot list worktrees");
      const selected = worktreeSnapshots === null
        ? worktrees
        : (worktreeSnapshots[Math.min(worktreeReadCount, worktreeSnapshots.length - 1)] ?? []);
      worktreeReadCount += 1;
      const stdout = selected
        .map((wt) => `worktree ${wt.path}\nHEAD ${defaultSha}\nbranch refs/heads/${wt.branch}\n`)
        .join("\n\n");
      return { stdout: worktreePorcelainZ(stdout), stderr: "" };
    }
    if (args[0] === "merge-base" && args[1] === "--is-ancestor") {
      const ancestor = args[2] ?? "";
      const descendant = args[3] ?? "";
      if (ancestors.has(`${ancestor}\0${descendant}`)) return { stdout: "", stderr: "" };
      throw new Error(`${ancestor} is not an ancestor of ${descendant}`);
    }
    if (args[0] === "rev-list" && args[1] === "--min-parents=2") return { stdout: "", stderr: "" };
    if (args[0] === "cherry") {
      return { stdout: landedBranches.has(args[2] ?? "") ? "" : `+ ${defaultSha}\n`, stderr: "" };
    }
    if (args[0] === "show") {
      if (args[1] === "-s" && args[2] === "--format=%ct") {
        const ref = args[3] ?? "";
        return { stdout: `${commitTimes[ref] ?? 0}\n`, stderr: "" };
      }
      const target = args[1] ?? "";
      const remainingFailures = transientMetaReadFailures[target] ?? 0;
      if (remainingFailures > 0) {
        transientMetaReadFailures[target] = remainingFailures - 1;
        throw new Error(`fatal: transient read failure for '${target}'`);
      }
      if (target in metas) {
        const ref = target.slice(0, target.indexOf(":"));
        const branch = ref.startsWith("origin/") ? ref.slice("origin/".length) : ref;
        return { stdout: (metas[target] ?? "").replaceAll("__BRANCH__", branch), stderr: "" };
      }
      throw new Error(`fatal: path does not exist in '${target}'`);
    }
    if (args[0] === "ls-tree") {
      const ref = (args.includes("--name-only")
        ? args[args.indexOf("--name-only") + 1]
        : args[args.length - 1]) ?? "";
      const paths = listedPaths[ref] ?? Object.keys(metas)
        .filter((target) => target.startsWith(`${ref}:`))
        .map((target) => target.slice(target.indexOf(":") + 1));
      return { stdout: paths.join("\n"), stderr: "" };
    }
    throw new Error(`unexpected git ${args.join(" ")}`);
  });
}

function expectWorkUnit(entries: Awaited<ReturnType<typeof deriveInFlight>>["entries"], name: string) {
  const entry = entries.find((item) => item.kind === "work-unit" && item.name === name);
  expect(entry).toBeDefined();
  return entry as Extract<(typeof entries)[number], { kind: "work-unit" }>;
}

describe("deriveInFlight", () => {
  it("derives advertised remote membership without a tracking ref", async () => {
    const advertisedOid = "1".repeat(40);
    const exec = makeExec({
      metas: {
        [`${advertisedOid}:.arc/active/meta-remote-only.md`]: metaContent({ branch: "review/remote-only" }),
      },
    });

    const result = await analyzeInFlightSnapshot({
      exec,
      snapshot: { kind: "available", scope: "all-heads", tips: { "review/remote-only": advertisedOid } },
      objectAvailability: { kind: "complete", commits: { [advertisedOid]: true } },
      history: { kind: "complete" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    });

    expect(result.entries).toEqual([
      expect.objectContaining({ kind: "work-unit", name: "remote-only", branch: "review/remote-only" }),
    ]);
    expect(result.pendingBranchCount).toBe(0);
  });

  it("retains a changed advertised tip when the branch also exists locally", async () => {
    const advertisedOid = "2".repeat(40);
    const localOid = "3".repeat(40);
    const exec = makeExec({
      metas: {
        [`${advertisedOid}:.arc/active/meta-advertised-generation.md`]: metaContent({ branch: "topic/shared" }),
        "topic/shared:.arc/active/meta-local-generation.md": metaContent({ branch: "topic/shared" }),
      },
    });

    const result = await analyzeInFlightSnapshot({
      exec,
      snapshot: { kind: "available", scope: "all-heads", tips: { "topic/shared": advertisedOid } },
      objectAvailability: { kind: "complete", commits: { [advertisedOid]: true } },
      history: { kind: "complete" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: { "topic/shared": localOid } } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    });

    expect(result.entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "work-unit", name: "advertised-generation", branch: "topic/shared" }),
      expect.objectContaining({ kind: "work-unit", name: "local-generation", branch: "topic/shared" }),
    ]));
  });

  it("performs only local, non-mutating Git inspection over supplied evidence", async () => {
    const advertisedOid = "4".repeat(40);
    const exec = makeExec({
      metas: {
        [`${advertisedOid}:.arc/active/meta-read-only.md`]: metaContent({ branch: "topic/read-only" }),
      },
    });

    await analyzeInFlightSnapshot({
      exec,
      snapshot: { kind: "available", scope: "all-heads", tips: { "topic/read-only": advertisedOid } },
      objectAvailability: { kind: "complete", commits: { [advertisedOid]: true } },
      history: { kind: "complete" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    });

    const calls = vi.mocked(exec).mock.calls;
    const forbidden = ["fetch", "update-ref", "branch", "pack-objects", "index-pack"];
    expect(calls.map(([, args]) => args[0]).filter((command) => forbidden.includes(command ?? "")))
      .toEqual([]);
    expect(calls.every(([, , execOptions]) => execOptions?.objectAccess === "local-only")).toBe(true);
  });

  it("excludes only the configured base and exact transient-record branches", async () => {
    const baseOid = "5".repeat(40);
    const transientOid = "6".repeat(40);
    const candidateOid = "7".repeat(40);
    const exec = makeExec({
      metas: {
        [`${baseOid}:.arc/active/meta-base-residue.md`]: metaContent({ branch: "trunk" }),
        [`${transientOid}:.arc/active/meta-recorded.md`]: metaContent({ branch: "fix/recorded" }),
        [`${candidateOid}:.arc/active/meta-unconventional.md`]: metaContent({ branch: "topic/unconventional" }),
      },
    });

    const result = await analyzeInFlightSnapshot({
      exec,
      snapshot: {
        kind: "available",
        scope: "all-heads",
        tips: { trunk: baseOid, "fix/recorded": transientOid, "topic/unconventional": candidateOid },
      },
      objectAvailability: {
        kind: "complete",
        commits: { [baseOid]: true, [transientOid]: true, [candidateOid]: true },
      },
      history: { kind: "complete" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      baseBranch: "trunk",
      errandSlugByBranch: new Map([["fix/recorded", "recorded"]]),
      identity: null,
      teamMode: false,
    });

    expect(result.entries).toEqual([
      expect.objectContaining({ kind: "work-unit", name: "unconventional", branch: "topic/unconventional" }),
    ]);
    expect(result.liveRefs).toEqual({ "origin/topic/unconventional": candidateOid });
  });

  it("counts an unseen advertised commit as pending without inferring a candidate", async () => {
    const advertisedOid = "8".repeat(40);
    const result = await analyzeInFlightSnapshot({
      exec: makeExec({}),
      snapshot: { kind: "available", scope: "all-heads", tips: { "feat/name-is-not-authority": advertisedOid } },
      objectAvailability: { kind: "complete", commits: { [advertisedOid]: false } },
      history: { kind: "complete" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    });

    expect(result.entries).toEqual([]);
    expect(result.residue).toEqual([]);
    expect(result.pendingBranchCount).toBe(1);
  });

  it("does not require complete history when every eligible advertised commit is pending", async () => {
    const advertisedOid = "8".repeat(40);
    const result = await analyzeInFlightSnapshot({
      exec: makeExec({}),
      snapshot: { kind: "available", scope: "all-heads", tips: { "feat/pending-in-shallow": advertisedOid } },
      objectAvailability: { kind: "complete", commits: { [advertisedOid]: false } },
      history: { kind: "shallow" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    });

    expect(result.entries).toEqual([]);
    expect(result.pendingBranchCount).toBe(1);
  });

  it("preserves an exact empty entry set after every eligible head is classified", async () => {
    const advertisedOid = "9".repeat(40);
    const result = await analyzeInFlightSnapshot({
      exec: makeExec({}),
      snapshot: { kind: "available", scope: "all-heads", tips: { "topic/no-meta": advertisedOid } },
      objectAvailability: { kind: "complete", commits: { [advertisedOid]: true } },
      history: { kind: "complete" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    });

    expect(result.entries).toEqual([]);
    expect(result.pendingBranchCount).toBe(0);
    expect(result.residue).toEqual([
      expect.objectContaining({ branch: "topic/no-meta", reason: "no-record-or-meta" }),
    ]);
  });

  it("rejects incomplete caller-supplied local inspection instead of degrading evidence", async () => {
    const advertisedOid = "a".repeat(40);
    await expect(analyzeInFlightSnapshot({
      exec: makeExec({}),
      snapshot: { kind: "available", scope: "all-heads", tips: { "topic/unreadable-local": advertisedOid } },
      objectAvailability: { kind: "complete", commits: { [advertisedOid]: true } },
      history: { kind: "complete" },
      localRefs: { ok: false, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    })).rejects.toThrow("Local in-flight refs could not be inspected");
  });

  it("rejects malformed advertised metadata instead of returning an evidence result", async () => {
    const advertisedOid = "b".repeat(40);
    await expect(analyzeInFlightSnapshot({
      exec: makeExec({
        metas: { [`${advertisedOid}:.arc/active/meta-malformed.md`]: "not a meta record" },
      }),
      snapshot: { kind: "available", scope: "all-heads", tips: { "topic/malformed": advertisedOid } },
      objectAvailability: { kind: "complete", commits: { [advertisedOid]: true } },
      history: { kind: "complete" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    })).rejects.toThrow("Advertised in-flight metadata could not be classified");
  });

  it("requires complete history before graph-derived classification", async () => {
    const advertisedOid = "c".repeat(40);
    await expect(analyzeInFlightSnapshot({
      exec: makeExec({}),
      snapshot: { kind: "available", scope: "all-heads", tips: { "feat/available-in-shallow": advertisedOid } },
      objectAvailability: { kind: "complete", commits: { [advertisedOid]: true } },
      history: { kind: "shallow" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    })).rejects.toThrow("requires complete local history");
  });

  it("preserves exact base-only absence without object or graph prerequisites", async () => {
    const baseOid = "d".repeat(40);
    const result = await analyzeInFlightSnapshot({
      exec: makeExec({}),
      snapshot: { kind: "available", scope: "all-heads", tips: { main: baseOid } },
      objectAvailability: { kind: "unavailable", reason: "execution" },
      history: { kind: "shallow" },
      localRefs: { ok: true, refs: { remoteTracking: {}, localHeads: {} } },
      worktrees: { ok: true, paths: new Map() },
      identity: null,
      teamMode: false,
    });

    expect(result).toMatchObject({
      entries: [],
      residue: [],
      reachable: true,
      pendingBranchCount: 0,
    });
  });

  it("returns entries with no warnings and reachable true for a healthy derivation", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/in-flight-awareness:.arc/active/meta-in-flight-awareness.md": metaContent({
          owner: "andrew",
        }),
      },
    });

    const result = await deriveInFlight({
      exec,
      branches: ["feat/in-flight-awareness"],
      identity: null,
      teamMode: false,
      reachable: true,
    });

    expect(result.reachable).toBe(true);
    expect(result.warnings).toEqual([]);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]).not.toHaveProperty("marks");
  });

  it("keeps reachability as a result fact instead of warning on an unreachable branch set", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/last-known:.arc/active/meta-last-known.md": metaContent(),
      },
    });

    const result = await deriveInFlight({
      exec,
      branches: ["feat/last-known"],
      identity: null,
      teamMode: false,
      reachable: false,
    });

    expect(result.reachable).toBe(false);
    expect(result.warnings).toEqual([]);
    expect(result.entries).toHaveLength(1);
  });

  it("renders warnings to a stable string while keeping structured fields", () => {
    const warning: InFlightWarning = {
      code: "meta-enumeration-failed",
      branch: "feat/x",
      workUnit: "x",
      rendered: "Unable to enumerate active metas at `origin/feat/x`.",
    };

    expect(renderInFlightWarning(warning)).toBe("Unable to enumerate active metas at `origin/feat/x`.");
    expect(warning).toMatchObject({
      code: "meta-enumeration-failed",
      branch: "feat/x",
      workUnit: "x",
    });
  });

  it("classifies parked work units without marking them as degraded", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/shelved:.arc/active/meta-shelved.md": metaContent(),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      branches: ["feat/shelved"],
      identity: null,
      teamMode: false,
      parkedSlugs: new Set(["shelved"]),
    });

    expect(warnings).toEqual([]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "work-unit", name: "shelved", scheduling: "parked" });
    expect(entries[0]).not.toHaveProperty("marks");
  });

  it("derives normally from an agreeing double-read input snapshot", async () => {
    const refs = { remoteTracking: { "feat/x": "aaa111" } };
    const exec = makeExec({
      refSnapshots: [refs, refs],
      liveBranches: ["feat/x"],
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": metaContent({ branch: "feat/x" }),
      },
    });

    const result = await deriveInFlight({
      exec,
      identity: null,
      teamMode: false,
    });

    expect(result.snapshot).toEqual({
      refs: { "origin/feat/x": "aaa111" },
      worktrees: {},
    });
    expect(result).not.toHaveProperty("marks");
    expect(result.entries[0]).not.toHaveProperty("marks");
    expect(result.warnings).toEqual([]);
  });

  it("marks the affected entry indeterminate when a ref tip changes between reads", async () => {
    const exec = makeExec({
      refSnapshots: [
        { remoteTracking: { "feat/x": "aaa111" } },
        { remoteTracking: { "feat/x": "bbb222" } },
      ],
      liveBranches: ["feat/x"],
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": metaContent({ branch: "feat/x" }),
      },
    });

    const result = await deriveInFlight({
      exec,
      identity: null,
      teamMode: false,
    });

    expect(result).not.toHaveProperty("marks");
    expect(result.entries[0]).toMatchObject({ kind: "work-unit", name: "x", marks: ["indeterminate"] });
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "input-snapshot-disagreement", branch: "feat/x" }),
      ]),
    );
  });

  it("marks the affected entry indeterminate when a worktree path changes between reads", async () => {
    const refs = { localHeads: { "feat/local": "ccc333" } };
    const exec = makeExec({
      refSnapshots: [refs, refs],
      worktreeSnapshots: [
        [{ path: "/repo-a", branch: "feat/local" }],
        [{ path: "/repo-b", branch: "feat/local" }],
      ],
      liveBranches: [],
      metas: {
        "feat/local:.arc/active/meta-local.md": metaContent({ branch: "feat/local" }),
      },
    });

    const result = await deriveInFlight({
      exec,
      identity: null,
      teamMode: false,
    });

    expect(result).not.toHaveProperty("marks");
    expect(result.entries[0]).toMatchObject({
      kind: "work-unit",
      name: "local",
      worktreePath: "/repo-a",
      marks: ["indeterminate"],
    });
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "input-snapshot-disagreement", branch: "feat/local" }),
      ]),
    );
  });

  it("marks the whole result indeterminate when the input key set changes between reads", async () => {
    const exec = makeExec({
      refSnapshots: [
        { remoteTracking: { "feat/x": "aaa111" } },
        { remoteTracking: { "feat/x": "aaa111", "feat/y": "bbb222" } },
      ],
      liveBranches: ["feat/x", "feat/y"],
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": metaContent({ branch: "feat/x" }),
      },
    });

    const result = await deriveInFlight({
      exec,
      identity: null,
      teamMode: false,
    });

    expect(result.marks).toEqual(["indeterminate"]);
    expect(result.entries[0]).not.toHaveProperty("marks");
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "input-snapshot-disagreement" }),
      ]),
    );
  });

  it("marks raw ref churn indeterminate even when live membership prunes the late branch", async () => {
    const exec = makeExec({
      refSnapshots: [
        { remoteTracking: { "feat/x": "aaa111" } },
        { remoteTracking: { "feat/x": "aaa111", "feat/late": "bbb222" } },
      ],
      liveBranches: ["feat/x"],
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": metaContent({ branch: "feat/x" }),
      },
    });

    const result = await deriveInFlight({
      exec,
      identity: null,
      teamMode: false,
    });

    expect(result.marks).toEqual(["indeterminate"]);
    expect(result.entries).toEqual([
      expect.objectContaining({ kind: "work-unit", name: "x" }),
    ]);
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "input-snapshot-disagreement" }),
      ]),
    );
  });

  it("marks the whole result indeterminate when local refs cannot be read", async () => {
    const exec = makeExec({ refError: true });

    const result = await deriveInFlight({
      exec,
      identity: null,
      teamMode: false,
    });

    expect(result.marks).toEqual(["indeterminate"]);
    expect(result.entries).toEqual([]);
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "input-snapshot-disagreement" }),
      ]),
    );
  });

  it("derives an in-flight work unit with Active state from a meta on a type-prefixed remote branch", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/in-flight-awareness:.arc/active/meta-in-flight-awareness.md": metaContent({
          owner: "andrew",
        }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/in-flight-awareness"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      branch: "feat/in-flight-awareness",
      name: "in-flight-awareness",
      state: "Active",
      owner: "andrew",
      remoteOnly: true,
      dependsOn: [],
    });
  });

  it("surfaces the raw Class field on a work unit, keeping [TBD] but dropping an absent field", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/heavy-wu:.arc/active/meta-heavy-wu.md": metaContent({ class: "heavy" }),
        "origin/feat/tbd-wu:.arc/active/meta-tbd-wu.md": metaContent({ class: "[TBD]" }),
        "origin/feat/bare-wu:.arc/active/meta-bare-wu.md": metaContent(),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/heavy-wu", "feat/tbd-wu", "feat/bare-wu"],
      identity: null,
      teamMode: false,
    });

    const byName = new Map(entries.map((e) => [e.kind === "work-unit" ? e.name : e.slug, e]));
    expect(byName.get("heavy-wu")).toMatchObject({ class: "heavy" });
    expect(byName.get("tbd-wu")).toMatchObject({ class: "[TBD]" });
    expect(byName.get("bare-wu")).not.toHaveProperty("class");
  });

  it("uses the meta State field instead of the plan/ branch prefix for work-unit state", async () => {
    const exec = makeExec({
      metas: {
        "origin/plan/new-thing:.arc/active/meta-new-thing.md": metaContent({
          state: "Active",
          branch: "plan/new-thing",
        }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["plan/new-thing"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "work-unit", name: "new-thing", state: "Active" });
  });

  it("keeps an Integrating meta as a roster entry with its State intact", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/review-me:.arc/active/meta-review-me.md": metaContent({
          state: "Integrating",
          branch: "feat/review-me",
        }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/review-me"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      branch: "feat/review-me",
      name: "review-me",
      state: "Integrating",
      owner: "andrew",
      remoteOnly: true,
      dependsOn: [],
    });
  });

  it("excludes the configured base branch even when lifecycle residue carries active metas", async () => {
    const exec = makeExec({
      metas: {
        "origin/main:.arc/active/meta-merged.md": metaContent({
          state: "Active",
          branch: "feat/merged",
        }),
      },
    });

    const { entries, residue, warnings } = await deriveInFlight({
      exec,
      branches: ["main"],
      identity: null,
      teamMode: false,
      baseBranch: "main",
    });

    expect(entries).toEqual([]);
    expect(residue).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it("classifies a branch with no errand record or active meta as visible residue", async () => {
    const exec = makeExec({});

    const { entries, residue, warnings } = await deriveInFlight({
      exec,
      branches: ["chore/merged-errand"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toEqual([]);
    expect(residue).toEqual([
      {
        branch: "chore/merged-errand",
        slug: "merged-errand",
        reason: "no-record-or-meta",
      },
    ]);
    expect(warnings).toEqual([
      expect.objectContaining({
        code: "branch-residue",
        branch: "chore/merged-errand",
      }),
    ]);
  });

  it("reports residue and warnings for a branch with a matching ownership marker", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repo/candidate", branch: "chore/decompose-origin" }],
      localRefs: ["chore/decompose-origin", "chore/foreign"],
    });
    const result = await deriveInFlight({
      exec,
      branches: ["chore/decompose-origin", "chore/foreign"],
      identity: null,
      teamMode: false,
      readMarker: async (path) => path === "/repo/candidate"
        ? {
            kind: "present",
            marker: {
              spawnedByArc: true,
              spawningIdentity: "andrew",
              createdAt: "2026-08-06T00:00:00.000Z",
              createdFor: { kind: "branch", ref: "chore/decompose-origin" },
            },
          }
        : { kind: "absent" },
    });
    expect(result.residue).toEqual([
      { branch: "chore/foreign", slug: "foreign", reason: "no-record-or-meta" },
      { branch: "chore/decompose-origin", slug: "decompose-origin", reason: "no-record-or-meta" },
    ]);
    expect(result.warnings).toEqual([
      expect.objectContaining({ code: "branch-residue", branch: "chore/decompose-origin" }),
      expect.objectContaining({ code: "branch-residue", branch: "chore/foreign" }),
    ]);
  });

  it("reports prepared work units and warnings for a branch with a matching ownership marker", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repo/candidate", branch: "chore/decompose-origin" }],
      localRefs: ["chore/decompose-origin"],
      metas: {
        "chore/decompose-origin:.arc/active/meta-member.md": metaContent({
          state: "Planning",
          branch: "[none]",
        }),
      },
    });

    const result = await deriveInFlight({
      exec,
      branches: ["chore/decompose-origin"],
      identity: null,
      teamMode: false,
      readMarker: async () => ({
        kind: "present",
        marker: {
          spawnedByArc: true,
          spawningIdentity: "andrew",
          createdAt: "2026-08-06T00:00:00.000Z",
          createdFor: { kind: "branch", ref: "chore/decompose-origin" },
        },
      }),
    });

    expect(result.entries).toEqual([
      expect.objectContaining({
        kind: "work-unit",
        name: "member",
        branch: "chore/decompose-origin",
        marks: ["degraded"],
      }),
    ]);
    expect(result.residue).toEqual([]);
    expect(result.warnings).toEqual([
      expect.objectContaining({ code: "branch-field-missing", branch: "chore/decompose-origin", workUnit: "member" }),
    ]);
  });

  it.each<[
    string,
    () => Promise<WorktreeMarkerReadResult>,
  ]>([
    ["the marker is absent", async () => ({ kind: "absent" })],
    ["createdFor.ref does not match", async () => ({
      kind: "present",
      marker: {
        spawnedByArc: true,
        spawningIdentity: "andrew",
        createdAt: "2026-08-06T00:00:00.000Z",
        createdFor: { kind: "branch", ref: "chore/decompose-other" },
      },
    })],
    ["spawnedByArc is false", async () => ({
      kind: "present",
      marker: {
        spawnedByArc: false,
        spawningIdentity: "andrew",
        createdAt: "2026-08-06T00:00:00.000Z",
        createdFor: { kind: "branch", ref: "chore/decompose-origin" },
      },
    })],
    ["createdFor has the wrong kind", async () => ({
      kind: "present",
      marker: {
        spawnedByArc: true,
        spawningIdentity: "andrew",
        createdAt: "2026-08-06T00:00:00.000Z",
        wuName: "member",
        createdFor: { kind: "work-unit", name: "member" },
      },
    })],
    ["the marker read throws", async () => {
      throw new Error("marker unavailable");
    }],
  ])("does not suppress same-namespace evidence when %s", async (_label, readMarker) => {
    const branch = "chore/decompose-origin";
    const common = {
      worktrees: [{ path: "/repo/candidate", branch }],
      localRefs: [branch],
    };
    const prepared = await deriveInFlight({
      exec: makeExec({
        ...common,
        metas: {
          [`${branch}:.arc/active/meta-member.md`]: metaContent({
            state: "Planning",
            branch: "[none]",
          }),
        },
      }),
      branches: [branch],
      identity: null,
      teamMode: false,
      readMarker: async () => await readMarker(),
    });

    expect(prepared.entries).toEqual([
      expect.objectContaining({
        kind: "work-unit",
        name: "member",
        branch,
        marks: ["degraded"],
      }),
    ]);
    expect(prepared.warnings).toEqual([
      expect.objectContaining({ code: "branch-field-missing", branch, workUnit: "member" }),
    ]);

    const residue = await deriveInFlight({
      exec: makeExec(common),
      branches: [branch],
      identity: null,
      teamMode: false,
      readMarker: async () => await readMarker(),
    });

    expect(residue.residue).toEqual([{
      branch,
      slug: "decompose-origin",
      reason: "no-record-or-meta",
    }]);
    expect(residue.warnings).toEqual([
      expect.objectContaining({ code: "branch-residue", branch }),
    ]);
  });

  it("surfaces an errand record whose branch no longer exists", async () => {
    const exec = makeExec({ liveBranches: [] });

    const { entries, residue, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map([["chore/closed-record", "closed-record"]]),
    });

    expect(entries).toEqual([]);
    expect(residue).toEqual([
      {
        branch: "chore/closed-record",
        slug: "closed-record",
        reason: "errand-record-without-branch",
      },
    ]);
    expect(warnings).toEqual([
      expect.objectContaining({
        code: "errand-record-branch-missing",
        branch: "chore/closed-record",
      }),
    ]);
  });

  it("keeps a missing errand-record branch indeterminate without a cleanup warning when the remote is unreachable", async () => {
    const exec = makeExec({ liveBranches: "unreachable" });

    const { reachable, residue, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map([["chore/offline-record", "offline-record"]]),
    });

    expect(reachable).toBe(false);
    expect(residue).toEqual([
      {
        branch: "chore/offline-record",
        slug: "offline-record",
        reason: "errand-record-without-branch",
        marks: ["degraded", "indeterminate"],
      },
    ]);
    expect(warnings).not.toContainEqual(
      expect.objectContaining({ code: "errand-record-branch-missing", branch: "chore/offline-record" }),
    );
  });

  it("keeps branch residue visible and degraded when errand records could not be read", async () => {
    const exec = makeExec({});

    const { residue, warnings } = await deriveInFlight({
      exec,
      branches: ["chore/read-failed"],
      identity: null,
      teamMode: false,
      errandRecordsComplete: false,
    });

    expect(residue).toEqual([
      {
        branch: "chore/read-failed",
        slug: "read-failed",
        reason: "classification-unavailable",
        marks: ["degraded"],
      },
    ]);
    expect(warnings).toEqual([
      expect.objectContaining({ code: "errand-record-read-failed" }),
    ]);
  });

  it("keeps locally observed branch residue visible and degraded when the remote read fails", async () => {
    const exec = makeExec({
      localRefs: ["chore/offline-residue"],
      liveBranches: "unreachable",
    });

    const { reachable, residue, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(reachable).toBe(false);
    expect(residue).toEqual([
      {
        branch: "chore/offline-residue",
        slug: "offline-residue",
        reason: "no-record-or-meta",
        marks: ["degraded"],
      },
    ]);
    expect(warnings).toEqual([
      expect.objectContaining({ code: "branch-residue", branch: "chore/offline-residue" }),
    ]);
  });

  it("treats a single meta whose Branch points elsewhere as a stale-location candidate, not an entry", async () => {
    const exec = makeExec({
      metas: {
        "origin/plan/renamed:.arc/active/meta-renamed.md": metaContent({
          branch: "feat/renamed",
        }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      branches: ["plan/renamed"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toEqual([]);
    expect(warnings).toMatchObject([
      {
        code: "stale-location-dropped",
        branch: "plan/renamed",
        workUnit: "renamed",
      },
    ]);
  });

  it("keeps a degraded entry when a meta has no usable Branch field", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/no-branch:.arc/active/meta-no-branch.md": metaContent({
          branch: "[none]",
        }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      branches: ["feat/no-branch"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      name: "no-branch",
      branch: "feat/no-branch",
      marks: ["degraded"],
    });
    expect(warnings).toMatchObject([
      {
        code: "branch-field-missing",
        branch: "feat/no-branch",
        workUnit: "no-branch",
      },
    ]);
  });

  it("marks an unrecognized State value instead of silently dropping the work unit", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/odd-state:.arc/active/meta-odd-state.md": metaContent({
          state: "Paused",
          branch: "feat/odd-state",
        }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      branches: ["feat/odd-state"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      name: "odd-state",
      state: "unknown",
      marks: ["degraded"],
    });
    expect(warnings).toMatchObject([
      {
        code: "state-unrecognized",
        branch: "feat/odd-state",
        workUnit: "odd-state",
      },
    ]);
  });

  it("resolves a multi-meta ref by Branch field match and warns on unmatched metas", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/live:.arc/active/meta-live.md": metaContent({
          branch: "feat/live",
        }),
        "origin/feat/live:.arc/active/meta-shadow.md": metaContent({
          branch: "feat/shadow",
        }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      branches: ["feat/live"],
      identity: null,
      teamMode: false,
    });

    expect(entries.map((entry) => entry.kind === "work-unit" ? entry.name : entry.slug)).toEqual(["live"]);
    expect(warnings).toMatchObject([
      {
        code: "stale-location-shadow",
        branch: "feat/live",
        workUnit: "shadow",
      },
    ]);
  });

  it("classifies a branch carrying an errand record as an in-flight errand (slug from the record)", async () => {
    const exec = makeExec({ metas: {} });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["chore/fix-typo"],
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map([["chore/fix-typo", "fix-typo"]]),
    });

    expect(entries).toEqual([
      { kind: "errand", branch: "chore/fix-typo", slug: "fix-typo", remoteOnly: true },
    ]);
  });

  it("classifies an unpushed local errand branch with no worktree as local in-flight work", async () => {
    const sha = "2".repeat(40);
    const refs = { localHeads: { "chore/local-errand": sha } };
    const exec = makeExec({
      refSnapshots: [refs, refs],
      liveBranches: [],
    });

    const { entries, residue } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map([["chore/local-errand", "local-errand"]]),
    });

    expect(entries).toEqual([
      { kind: "errand", branch: "chore/local-errand", slug: "local-errand", remoteOnly: false },
    ]);
    expect(residue).toEqual([]);
  });

  it("keeps errand-record identity authoritative even when the branch carries a meta", async () => {
    const exec = makeExec({
      metas: {
        "origin/chore/fix-typo:.arc/active/meta-fix-typo.md": metaContent(),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["chore/fix-typo"],
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map([["chore/fix-typo", "fix-typo"]]),
    });

    expect(entries).toEqual([
      { kind: "errand", branch: "chore/fix-typo", slug: "fix-typo", remoteOnly: true },
    ]);
  });

  it("classifies a nature-typed branch (fix/, refactor/) with a record as an errand, not a work unit", async () => {
    const exec = makeExec({ metas: {} });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["fix/login-bug", "refactor/extract-helper"],
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map([
        ["fix/login-bug", "login-bug"],
        ["refactor/extract-helper", "extract-helper"],
      ]),
    });

    expect(entries).toEqual([
      { kind: "errand", branch: "fix/login-bug", slug: "login-bug", remoteOnly: true },
      { kind: "errand", branch: "refactor/extract-helper", slug: "extract-helper", remoteOnly: true },
    ]);
  });

  it("classifies a record-less branch with a backing meta as a work unit (a promoted errand → WU)", async () => {
    const exec = makeExec({
      metas: {
        "origin/chore/promoted:.arc/active/meta-promoted.md": metaContent({ owner: "andrew" }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["chore/promoted"],
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map(),
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      branch: "chore/promoted",
      name: "promoted",
      state: "Active",
      owner: "andrew",
      remoteOnly: true,
      dependsOn: [],
    });
  });

  it("keeps a branch with neither record nor meta out of entries while surfacing residue", async () => {
    const exec = makeExec({ metas: {} });

    const { entries, residue } = await deriveInFlight({
      exec,
      branches: ["chore/orphan"],
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map(),
    });

    expect(entries).toEqual([]);
    expect(residue).toEqual([
      {
        branch: "chore/orphan",
        slug: "orphan",
        reason: "no-record-or-meta",
      },
    ]);
  });

  it("filters to the current identity (owner-matched), passing through unattributed entries", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/mine:.arc/active/meta-mine.md": metaContent({ owner: "andrew" }),
        "origin/feat/theirs:.arc/active/meta-theirs.md": metaContent({ owner: "blair" }),
        // chore/loose has no meta → an unattributed errand.
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/mine", "feat/theirs", "chore/loose"],
      identity: "andrew",
      teamMode: true,
      errandSlugByBranch: new Map([["chore/loose", "loose"]]),
    });

    expect(entries.map((e) => e.branch)).toEqual(["feat/mine", "chore/loose"]);
  });

  it("resolves the worktree path live for a locally-checked-out WU and omits it for a remote-only WU", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repos/local", branch: "feat/local" }],
      metas: {
        "feat/local:.arc/active/meta-local.md": metaContent({ branch: "feat/local" }),
        "origin/feat/local:.arc/active/meta-local.md": metaContent(),
        "origin/feat/remote:.arc/active/meta-remote.md": metaContent(),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/local", "feat/remote"],
      identity: null,
      teamMode: false,
    });

    const local = entries.find((e) => e.branch === "feat/local");
    const remote = entries.find((e) => e.branch === "feat/remote");
    expect(local).toMatchObject({ worktreePath: "/repos/local", remoteOnly: false });
    expect(remote?.worktreePath).toBeUndefined();
    expect(remote?.remoteOnly).toBe(true);
  });

  it("produces a refs-only view when no PR adapter is injected", async () => {
    const exec = makeExec({
      metas: { "origin/feat/x:.arc/active/meta-x.md": metaContent() },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).not.toHaveProperty("pr");
  });

  it("enriches in-flight entries with open-PR state when an adapter is present", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/has-pr:.arc/active/meta-has-pr.md": metaContent(),
        "origin/feat/no-pr:.arc/active/meta-no-pr.md": metaContent(),
      },
    });
    const prSource = vi.fn(async (branches: readonly string[]) => {
      expect(branches).toContain("feat/has-pr");
      return new Map([["feat/has-pr", { number: 42, url: "https://example/pr/42" }]]);
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/has-pr", "feat/no-pr"],
      identity: null,
      teamMode: false,
      prSource,
    });

    const hasPr = entries.find((e) => e.branch === "feat/has-pr");
    const noPr = entries.find((e) => e.branch === "feat/no-pr");
    expect(hasPr?.pr).toEqual({ number: 42, url: "https://example/pr/42" });
    expect(noPr).not.toHaveProperty("pr");
  });

  it("degrades to refs-only without throwing when the PR adapter errors", async () => {
    const exec = makeExec({
      metas: { "origin/feat/x:.arc/active/meta-x.md": metaContent() },
    });
    const prSource = vi.fn(async () => {
      throw new Error("gh: rate limited");
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
      prSource,
    });

    expect(prSource).toHaveBeenCalled();
    expect(entries).toHaveLength(1);
    expect(entries[0]).not.toHaveProperty("pr");
  });

  it("surfaces Priority and a parsed Depends On list from the meta", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": metaContent({
          priority: "P1",
          dependsOn: "alpha, bravo",
        }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
    });

    expect(entries[0]).toMatchObject({ priority: "P1", dependsOn: ["alpha", "bravo"] });
  });

  it("carries Design as the WU's stated scope when the meta sets it", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": metaContent({ design: "spec-x.md" }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
    });

    expect(entries[0]).toMatchObject({ design: "spec-x.md" });
  });

  it("omits Design when the meta leaves it unset (`[none]`)", async () => {
    const exec = makeExec({
      metas: { "origin/feat/x:.arc/active/meta-x.md": metaContent() },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
    });

    expect(entries[0]).not.toHaveProperty("design");
  });

  it("tolerates a two-value Design (per-element render form) as the comma-joined scope string", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": metaContent({ design: "`spec-a.md`, `spec-b.md`" }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
    });

    // The single-string reader carries two refs unchanged — parse strips the
    // per-element backticks globally, leaving the comma-joined value for display.
    expect(entries[0]).toMatchObject({ design: "spec-a.md, spec-b.md" });
  });

  it("omits Priority and yields an empty Depends On for an all-default meta", async () => {
    const exec = makeExec({
      metas: { "origin/feat/x:.arc/active/meta-x.md": metaContent() },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
    });

    expect(entries[0]).not.toHaveProperty("priority");
    expect(entries[0]).toMatchObject({ dependsOn: [] });
  });

  it("flags remote-only in-flight WUs as the materialize-candidate signal", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repos/here", branch: "feat/here" }],
      metas: {
        "origin/feat/here:.arc/active/meta-here.md": metaContent(),
        "origin/feat/elsewhere:.arc/active/meta-elsewhere.md": metaContent(),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/here", "feat/elsewhere"],
      identity: null,
      teamMode: false,
    });

    const materializable = entries.filter((e) => e.kind === "work-unit" && e.remoteOnly);
    expect(materializable.map((e) => e.branch)).toEqual(["feat/elsewhere"]);
  });
});

describe("deriveInFlight input union", () => {
  it("derives a local worktree branch that is absent from the remote", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repo.local-only", branch: "feat/local-only" }],
      localRefs: [],
      liveBranches: [],
      metas: {
        "feat/local-only:.arc/active/meta-local-only.md": metaContent({
          branch: "feat/local-only",
        }),
      },
    });

    const { entries, reachable } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(reachable).toBe(true);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      branch: "feat/local-only",
      name: "local-only",
      state: "Active",
      owner: "andrew",
      worktreePath: "/repo.local-only",
      remoteOnly: false,
      dependsOn: [],
    });
  });

  it("derives a branch present in both sources once", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repo.x", branch: "feat/x" }],
      localRefs: ["feat/x"],
      liveBranches: ["feat/x"],
      metas: {
        "feat/x:.arc/active/meta-x.md": metaContent({ branch: "feat/x" }),
        "origin/feat/x:.arc/active/meta-x.md": metaContent({ branch: "feat/x" }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      branch: "feat/x",
      worktreePath: "/repo.x",
      remoteOnly: false,
    });
  });

  it("replaces a stale same-branch remote meta with checked-out branch residue", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repo.done", branch: "feat/done" }],
      localRefs: ["feat/done"],
      liveBranches: ["feat/done"],
      metas: {
        "origin/feat/done:.arc/active/meta-done.md": metaContent({ branch: "feat/done" }),
      },
    });

    const { entries, residue, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries).toEqual([]);
    expect(residue).toEqual([
      {
        branch: "feat/done",
        slug: "done",
        reason: "no-record-or-meta",
      },
    ]);
    expect(warnings).toEqual([
      expect.objectContaining({ code: "branch-residue", branch: "feat/done" }),
    ]);
  });

  it("treats an unoccupied local branch as local rather than remote-only", async () => {
    const sha = "1".repeat(40);
    const refs = {
      remoteTracking: { "feat/local-head": sha },
      localHeads: { "feat/local-head": sha },
    };
    const exec = makeExec({
      refSnapshots: [refs, refs],
      liveBranches: ["feat/local-head"],
      metas: {
        "feat/local-head:.arc/active/meta-local-head.md": metaContent({
          branch: "feat/local-head",
        }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      branch: "feat/local-head",
      remoteOnly: false,
    });
    expect(entries[0]).not.toHaveProperty("worktreePath");
  });

  it("uses a fresher tracking tip without misreporting an unoccupied local branch as remote-only", async () => {
    const branch = "feat/local-head";
    const localSha = "1".repeat(40);
    const remoteSha = "2".repeat(40);
    const refs = {
      remoteTracking: { [branch]: remoteSha },
      localHeads: { [branch]: localSha },
    };
    const exec = makeExec({
      refSnapshots: [refs, refs],
      liveBranches: [branch],
      ancestors: [[branch, `origin/${branch}`]],
      metas: {
        [`${branch}:.arc/active/meta-local-head.md`]: metaContent({ state: "Active", branch }),
        [`origin/${branch}:.arc/active/meta-local-head.md`]: metaContent({ state: "Integrating", branch }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      branch,
      state: "Integrating",
      remoteOnly: false,
    });
    expect(entries[0]).not.toHaveProperty("worktreePath");
    expect(warnings).toEqual([]);
  });

  it("keeps a fresher unoccupied local tip ahead of its stale tracking twin", async () => {
    const branch = "feat/local-ahead";
    const localSha = "3".repeat(40);
    const remoteSha = "2".repeat(40);
    const refs = {
      remoteTracking: { [branch]: remoteSha },
      localHeads: { [branch]: localSha },
    };
    const exec = makeExec({
      refSnapshots: [refs, refs],
      liveBranches: [branch],
      ancestors: [[`origin/${branch}`, branch]],
      metas: {
        [`${branch}:.arc/active/meta-local-ahead.md`]: metaContent({ state: "Integrating", branch }),
        [`origin/${branch}:.arc/active/meta-local-ahead.md`]: metaContent({ state: "Active", branch }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ state: "Integrating", remoteOnly: false });
    expect(warnings).toEqual([]);
  });

  it("dedupes an errand observed through matching local and tracking refs", async () => {
    const branch = "chore/local-errand";
    const sha = "4".repeat(40);
    const refs = {
      remoteTracking: { [branch]: sha },
      localHeads: { [branch]: sha },
    };
    const exec = makeExec({
      refSnapshots: [refs, refs],
      liveBranches: [branch],
    });

    const { entries, residue } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map([[branch, "local-errand"]]),
    });

    expect(entries).toEqual([
      expect.objectContaining({ kind: "errand", branch, slug: "local-errand", remoteOnly: false }),
    ]);
    expect(residue).toEqual([]);
  });

  it("does not refresh a known errand when its live tip is ahead of remote tracking", async () => {
    const branch = "fix/local-errand";
    const staleSha = "4".repeat(40);
    const refs = {
      remoteTracking: { [branch]: staleSha },
      localHeads: { [branch]: LIVE_REMOTE_TIP },
    };
    const exec = makeExec({
      refSnapshots: [refs, refs],
      liveBranches: [branch],
      worktrees: [{ path: "/repo", branch }],
    });

    const { entries, residue, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      expandLiveOnly: true,
      identity: null,
      teamMode: false,
      errandSlugByBranch: new Map([[branch, "local-errand"]]),
    });

    expect(entries).toEqual([
      expect.objectContaining({ kind: "errand", branch, slug: "local-errand", remoteOnly: false }),
    ]);
    expect(residue).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it("keeps remote-only behavior for refs with no local worktree or local branch", async () => {
    const exec = makeExec({
      localRefs: ["feat/remote"],
      liveBranches: ["feat/remote"],
      metas: {
        "origin/feat/remote:.arc/active/meta-remote.md": metaContent({
          branch: "feat/remote",
        }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      branch: "feat/remote",
      remoteOnly: true,
    });
  });

  it("classifies a preserved parked branch through the injected parked slug set", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repo.shelved", branch: "feat/shelved" }],
      metas: {
        "feat/shelved:.arc/active/meta-shelved.md": metaContent({
          state: "Active",
          branch: "feat/shelved",
        }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      localOnly: true,
      identity: null,
      teamMode: false,
      parkedSlugs: new Set(["shelved"]),
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      name: "shelved",
      scheduling: "parked",
      remoteOnly: false,
    });
  });
});

describe("deriveInFlight candidate dedupe", () => {
  it.each([
    { landed: true, staleBranch: "recovery/old", remedy: "`git branch -d -- 'recovery/old'`" },
    {
      landed: true,
      staleBranch: "recovery/odd'$(touch)",
      remedy: "`git branch -d -- 'recovery/odd'\"'\"'$(touch)'`",
    },
    { landed: false, staleBranch: "recovery/old", remedy: "Not proven merged; surfaced, not removable." },
  ])("names the safe cleanup posture for $staleBranch (landed: $landed)", async ({ landed, staleBranch, remedy }) => {
    const currentBranch = "feat/current";
    const exec = makeExec({
      refSnapshots: [{ localHeads: { [staleBranch]: "0".repeat(40), [currentBranch]: "0".repeat(40) } }],
      worktrees: [{ path: "/repo.current", branch: currentBranch }],
      landedBranches: landed ? [staleBranch] : [],
      metas: {
        [`${staleBranch}:.arc/active/meta-current.md`]: metaContent({ branch: currentBranch }),
        [`${currentBranch}:.arc/active/meta-current.md`]: metaContent({ branch: currentBranch }),
      },
    });

    const { warnings } = await deriveInFlight({
      exec,
      localOnly: true,
      identity: null,
      teamMode: false,
      derivedRoster: [],
    });

    const warning = warnings.find((item) => item.code === "stale-location-shadow" && item.branch === staleBranch);
    expect(warning?.rendered).toContain(remedy);
    if (landed) {
      expect(warning?.rendered).toContain("No patch-unique commits against base.");
      expect(warning?.rendered).toContain("Git may refuse unless its upstream or HEAD contains the branch.");
      expect(warning?.rendered).toContain("Retain it if refused.");
    } else {
      expect(warning?.rendered).not.toContain("git branch -d");
    }
    expect(exec).toHaveBeenCalledWith("git", ["cherry", "origin/main", staleBranch]);
  });

  it("omits the cleanup offer without complete ownership evidence", async () => {
    const staleBranch = "recovery/old";
    const currentBranch = "feat/current";
    const exec = makeExec({
      refSnapshots: [{ localHeads: { [staleBranch]: "0".repeat(40), [currentBranch]: "0".repeat(40) } }],
      worktrees: [{ path: "/repo.current", branch: currentBranch }],
      metas: {
        [`${staleBranch}:.arc/active/meta-current.md`]: metaContent({ branch: currentBranch }),
        [`${currentBranch}:.arc/active/meta-current.md`]: metaContent({ branch: currentBranch }),
      },
    });

    const { warnings } = await deriveInFlight({
      exec,
      localOnly: true,
      identity: null,
      teamMode: false,
      derivedRoster: null,
    });

    const warning = warnings.find((item) => item.code === "stale-location-shadow" && item.branch === staleBranch);
    expect(warning?.rendered).toBe(
      "Meta `.arc/active/meta-current.md` at `recovery/old` points to `feat/current`; shadowed by location match.",
    );
    expect(exec).not.toHaveBeenCalledWith("git", ["cherry", "origin/main", staleBranch]);
  });

  it("prefers a location-consistent local worktree over a stale remote ref with provenance", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repo.renamed", branch: "chore/renamed" }],
      localRefs: ["plan/renamed"],
      liveBranches: ["plan/renamed"],
      metas: {
        "origin/plan/renamed:.arc/active/meta-renamed.md": metaContent({
          branch: "chore/renamed",
        }),
        "chore/renamed:.arc/active/meta-renamed.md": metaContent({
          branch: "chore/renamed",
        }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    const entry = expectWorkUnit(entries, "renamed");
    expect(entry).toMatchObject({
      branch: "chore/renamed",
      worktreePath: "/repo.renamed",
      remoteOnly: false,
      provenance: [
        {
          branch: "plan/renamed",
          ref: "origin/plan/renamed",
          source: "remote-live",
          relation: "stale",
          selected: false,
        },
        {
          branch: "chore/renamed",
          ref: "chore/renamed",
          source: "worktree",
          relation: "consistent",
          selected: true,
        },
      ],
    });
    expect(warnings).toMatchObject([
      {
        code: "stale-location-shadow",
        branch: "plan/renamed",
        workUnit: "renamed",
      },
    ]);
    expect(warnings[0]?.rendered).not.toContain("git branch -d");
    expect(exec).not.toHaveBeenCalledWith("git", ["cherry", "origin/main", "plan/renamed"]);
  });

  it("dedupes two live remote refs for the same WU and warns on the shadowed ref", async () => {
    const exec = makeExec({
      localRefs: ["feat/old", "feat/new"],
      liveBranches: ["feat/old", "feat/new"],
      commitTimes: {
        "origin/feat/old": 10,
        "origin/feat/new": 20,
      },
      metas: {
        "origin/feat/old:.arc/active/meta-widget.md": metaContent({ branch: "feat/old" }),
        "origin/feat/new:.arc/active/meta-widget.md": metaContent({ branch: "feat/new" }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    const entry = expectWorkUnit(entries, "widget");
    expect(entry.branch).toBe("feat/new");
    expect(entry.provenance?.map((candidate) => ({
      branch: candidate.branch,
      source: candidate.source,
      selected: candidate.selected,
    }))).toEqual([
      { branch: "feat/old", source: "remote-live", selected: false },
      { branch: "feat/new", source: "remote-live", selected: true },
    ]);
    expect(warnings).toMatchObject([
      {
        code: "candidate-shadowed",
        branch: "feat/old",
        workUnit: "widget",
      },
    ]);
  });

  it("uses worktree content without warning when a branch is present in both sources", async () => {
    const exec = makeExec({
      worktrees: [{ path: "/repo.x", branch: "feat/x" }],
      localRefs: ["feat/x"],
      liveBranches: ["feat/x"],
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": metaContent({
          state: "Planning",
          branch: "feat/x",
          owner: "remote-owner",
        }),
        "feat/x:.arc/active/meta-x.md": metaContent({
          state: "Active",
          branch: "feat/x",
          owner: "local-owner",
        }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    const entry = expectWorkUnit(entries, "x");
    expect(entry).toMatchObject({
      kind: "work-unit",
      branch: "feat/x",
      state: "Active",
      owner: "local-owner",
      worktreePath: "/repo.x",
      remoteOnly: false,
    });
    expect(entry.provenance?.map((candidate) => ({
      branch: candidate.branch,
      source: candidate.source,
      selected: candidate.selected,
    }))).toEqual([
      { branch: "feat/x", source: "remote-live", selected: false },
      { branch: "feat/x", source: "worktree", selected: true },
    ]);
    expect(warnings).toEqual([]);
  });

  it("keeps distinct WUs on similarly named branches as separate entries", async () => {
    const exec = makeExec({
      localRefs: ["feat/shared", "plan/shared"],
      liveBranches: ["feat/shared", "plan/shared"],
      metas: {
        "origin/feat/shared:.arc/active/meta-alpha.md": metaContent({ branch: "feat/shared" }),
        "origin/plan/shared:.arc/active/meta-beta.md": metaContent({ branch: "plan/shared" }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(entries.map((entry) => entry.kind === "work-unit" ? entry.name : entry.slug)).toEqual([
      "alpha",
      "beta",
    ]);
  });
});

describe("deriveInFlight offline candidate collapse", () => {
  it("prefers a descendant tip before State and marks the survivor location-ambiguous", async () => {
    const exec = makeExec({
      localRefs: ["feat/widget", "plan/widget"],
      liveBranches: "unreachable",
      ancestors: [["origin/feat/widget", "origin/plan/widget"]],
      metas: {
        "origin/feat/widget:.arc/active/meta-widget.md": metaContent({
          state: "Active",
          branch: "feat/widget",
        }),
        "origin/plan/widget:.arc/active/meta-widget.md": metaContent({
          state: "Planning",
          branch: "plan/widget",
        }),
      },
    });

    const { entries, warnings, reachable } = await deriveInFlight({
      exec,
      localOnly: false,
      identity: null,
      teamMode: false,
    });

    expect(reachable).toBe(false);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      branch: "plan/widget",
      state: "Planning",
      marks: ["location-ambiguous"],
    });
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "location-ambiguous",
          branch: "plan/widget",
          workUnit: "widget",
        }),
      ]),
    );
  });

  it("uses furthest-along State for genuine offline forks", async () => {
    const exec = makeExec({
      localRefs: ["plan/widget", "feat/widget"],
      liveBranches: "unreachable",
      metas: {
        "origin/plan/widget:.arc/active/meta-widget.md": metaContent({
          state: "Planning",
          branch: "plan/widget",
        }),
        "origin/feat/widget:.arc/active/meta-widget.md": metaContent({
          state: "Active",
          branch: "feat/widget",
        }),
      },
    });

    const { entries } = await deriveInFlight({
      localOnly: false,
      exec,
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "work-unit", branch: "feat/widget", state: "Active" });
  });

  it("breaks full offline ties by newest commit and then lexicographic branch name", async () => {
    const exec = makeExec({
      localRefs: ["feat/older", "feat/newer", "feat/zulu", "feat/alpha"],
      liveBranches: "unreachable",
      commitTimes: {
        "origin/feat/older": 10,
        "origin/feat/newer": 20,
        "origin/feat/zulu": 30,
        "origin/feat/alpha": 30,
      },
      metas: {
        "origin/feat/older:.arc/active/meta-clock.md": metaContent({ branch: "feat/older" }),
        "origin/feat/newer:.arc/active/meta-clock.md": metaContent({ branch: "feat/newer" }),
        "origin/feat/zulu:.arc/active/meta-name.md": metaContent({ branch: "feat/zulu" }),
        "origin/feat/alpha:.arc/active/meta-name.md": metaContent({ branch: "feat/alpha" }),
      },
    });

    const { entries } = await deriveInFlight({
      localOnly: false,
      exec,
      identity: null,
      teamMode: false,
    });

    const byName = new Map(entries.map((entry) => [entry.kind === "work-unit" ? entry.name : entry.slug, entry]));
    expect(byName.get("clock")).toMatchObject({ branch: "feat/newer" });
    expect(byName.get("name")).toMatchObject({ branch: "feat/alpha" });
  });
});

describe("deriveInFlight degradation warnings", () => {
  it("marks entries degraded when the worktree list cannot be read", async () => {
    const exec = makeExec({
      worktreeError: true,
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": metaContent({ branch: "feat/x" }),
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      name: "x",
      marks: ["degraded"],
    });
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "worktree-list-failed",
        }),
      ]),
    );
  });

  it("retries a failed meta read once before degrading the entry", async () => {
    const target = "origin/feat/flaky:.arc/active/meta-flaky.md";
    const exec = makeExec({
      metas: {
        [target]: metaContent({ branch: "feat/flaky" }),
      },
      transientMetaReadFailures: {
        [target]: 1,
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      branches: ["feat/flaky"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).not.toHaveProperty("marks");
    expect(warnings).toEqual([]);
    const metaReads = vi.mocked(exec).mock.calls.filter(([, args]) => args[0] === "show" && args[1] === target);
    expect(metaReads).toHaveLength(2);
  });

  it("warns and marks an unreadable meta at a ref instead of dropping it", async () => {
    const exec = makeExec({
      listedPaths: {
        "origin/feat/broken": [".arc/active/meta-broken.md"],
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      branches: ["feat/broken"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      name: "broken",
      state: "unknown",
      marks: ["degraded"],
    });
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "meta-read-failed",
          branch: "feat/broken",
          workUnit: "broken",
        }),
      ]),
    );
  });
});

describe("deriveInFlight — shared-reader field recovery", () => {
  it("recovers fields from a table-rendered, backticked meta", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/x:.arc/active/meta-x.md": renderMetaProjectionFile("x", {
          State: "Active",
          Owner: "andrew",
          Branch: "feat/x",
          Cohort: "core/sub",
          Priority: "P1",
          Design: "spec-x.md",
        }),
      },
    });

    const { entries } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
    });

    expect(entries[0]).toMatchObject({
      name: "x",
      owner: "andrew",
      cohort: "core/sub",
      priority: "P1",
      design: "spec-x.md",
    });
  });

  it("warns and marks a malformed-core-table meta rather than dropping it", async () => {
    const exec = makeExec({
      metas: {
        "origin/feat/x:.arc/active/meta-x.md":
          "# Metadata: x\n\n| State | Owner | Branch | Class | Priority |\n| --- | --- | --- | --- | --- |\n| `Active` |\n",
      },
    });

    const { entries, warnings } = await deriveInFlight({
      exec,
      branches: ["feat/x"],
      identity: null,
      teamMode: false,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "work-unit",
      name: "x",
      state: "unknown",
      marks: ["degraded"],
    });
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "meta-malformed",
          branch: "feat/x",
          workUnit: "x",
        }),
      ]),
    );
  });
});
