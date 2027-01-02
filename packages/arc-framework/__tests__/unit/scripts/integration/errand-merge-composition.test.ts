/** Shared planner composition for Errand terminal merge evidence. */

import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { composeErrandFinalPlan, createErrandMergeDependencies, selectCurrentErrandMergeIdentity } from
  "../../../../src/scripts/integration/errand-merge-composition.js";
import { IntegrationBindingChangedError } from "../../../../src/scripts/integration/merge.js";
import type { GitExec } from "../../../../src/lib/git/exec.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";

const oid = (character: string): string => character.repeat(40);
const markerDigest = `sha256:${"d".repeat(64)}`;
const target = {
  repository: "owner/repo",
  pullRequest: 42,
  baseRef: "main",
  headRef: "chore/example",
  headSha: oid("c"),
};
const drift = {
  verdict: "clean" as const,
  baseOid: oid("b"),
  headOid: target.headSha,
  movement: "disjoint" as const,
  integrationEvidence: {
    coverage: "complete" as const,
    scannedCommitCount: 1,
    events: [],
    unclassifiedCommitCount: 0,
    truncated: false,
    limitations: [],
  },
  overlap: {
    status: "available" as const,
    substantivePaths: [],
    regenerablePaths: [],
  },
};
const admission = {
  state: "mergeable" as const,
  repository: target.repository,
  changeRequest: target.pullRequest,
  baseRef: target.baseRef,
  base: oid("b"),
  head: target.headSha,
};

describe("Errand final-plan composition", () => {
  it("fails closed when drift analyzed a different local head than the refreshed host target", () => {
    expect(composeErrandFinalPlan({
      drift: { ...drift, headOid: oid("d") },
      target,
      feasibility: { state: "clean", base: oid("b"), head: target.headSha },
      admission,
    })).toMatchObject({
      status: "unavailable",
      baseOid: oid("b"),
      detail: expect.stringContaining(oid("d")),
    });
  });

  it("proceeds for exact disjoint evidence", () => {
    expect(composeErrandFinalPlan({
      drift,
      target,
      feasibility: { state: "clean", base: oid("b"), head: target.headSha },
      admission,
    })).toMatchObject({
      status: "available",
      plan: { state: "proceed" },
    });
  });

  it.each([
    ["complete", { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" }],
    ["partial", { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" }],
  ] as const)("reconciles for a host that requires the current base with %s integration evidence", (coverage, plan) => {
    expect(composeErrandFinalPlan({
      drift: {
        ...drift,
        verdict: "reconcile",
        movement: "overlapping",
        overlap: {
          status: "available",
          substantivePaths: ["src/index.ts"],
          regenerablePaths: [],
        },
        integrationEvidence: { ...drift.integrationEvidence, coverage },
      },
      target,
      feasibility: { state: "clean", base: oid("b"), head: target.headSha },
      admission: {
        ...admission,
        state: "base-currentness-required",
        detail: "The host requires the current base.",
      },
    })).toMatchObject({
      status: "available",
      plan,
    });
  });

  it("blocks a substantive conflict", () => {
    expect(composeErrandFinalPlan({
      drift: {
        ...drift,
        verdict: "reconcile",
        movement: "overlapping",
        overlap: {
          status: "available",
          substantivePaths: ["src/index.ts"],
          regenerablePaths: [],
        },
      },
      target,
      feasibility: {
        state: "substantive-conflict",
        base: oid("b"),
        head: target.headSha,
        paths: ["src/index.ts"],
      },
      admission,
    })).toMatchObject({
      status: "available",
      plan: { state: "blocked", reason: "conflict", paths: ["src/index.ts"] },
    });
  });

  it("preserves the determinate regenerable reconcile arm", () => {
    expect(composeErrandFinalPlan({
      drift: {
        ...drift,
        verdict: "reconcile",
        movement: "overlapping",
        overlap: {
          status: "available",
          substantivePaths: ["src/index.ts"],
          regenerablePaths: [".arc/README.md"],
        },
      },
      target,
      feasibility: {
        state: "regenerable-conflict",
        base: oid("b"),
        head: target.headSha,
        paths: [".arc/README.md"],
      },
      admission,
    })).toMatchObject({
      status: "available",
      plan: { state: "reconcile", nextAction: "reconcile-regenerable", rule: "regenerable-conflict" },
    });
  });
});

type IdentityFrame = Parameters<typeof selectCurrentErrandMergeIdentity>[0];

function currentErrandFrame(): IdentityFrame {
  const claimId = "a".repeat(32);
  const row: IdentityFrame["roster"][number] = {
    kind: "transient",
    checkout: {
      folderPresent: true,
      path: "/repo/repair",
      head: oid("b"),
      branch: "chore/repair",
      detached: false,
      primary: false,
    },
    markerGeneration: markerDigest,
    parentCheckoutPath: "/repo",
    origin: null,
    identity: {
      kind: "errand",
      key: "repair",
      claimId,
      protection: "full",
      branch: "chore/repair",
      purpose: "errand",
      origin: "description",
      originEntry: null,
      state: "open",
      savedHead: null,
      changeRequest: null,
    },
    context: null,
    lifecycleLocation: null,
    diagnostics: [],
    subject: { kind: "errand", key: "repair", claimId },
  };
  return {
    roster: [row],
    entering: { kind: "selected", row },
    identityDiscovery: { kind: "complete", identities: [row.identity!], diagnostics: [] },
  };
}

describe("Errand terminal identity composition", () => {
  it("derives the logical Errand generation from one current claim with a live marker digest", () => {
    expect(selectCurrentErrandMergeIdentity(currentErrandFrame(), "repair")).toEqual({
      slug: "repair",
      claimId: "a".repeat(32),
      branch: "chore/repair",
      generation: `errand-v1/repair/${"a".repeat(32)}`,
    });
  });

  it("refuses a current claim without marker occupancy evidence", () => {
    const frame = currentErrandFrame();
    if (frame.entering.kind !== "selected") throw new Error("fixture must select an entering row");
    const row = { ...frame.entering.row, markerGeneration: null };
    expect(() => selectCurrentErrandMergeIdentity({
      ...frame,
      roster: [row],
      entering: { kind: "selected", row },
    }, "repair")).toThrow("no longer proves the exact current Errand generation");
  });

  it.each(["incomplete", "diagnostic", "duplicate"] as const)(
    "refuses %s shared identity authority before terminal merge",
    (fault) => {
      const frame = currentErrandFrame();
      const row = frame.roster[0]!;
      if (frame.identityDiscovery.kind !== "complete") throw new Error("fixture must have complete discovery");
      const ambiguous: IdentityFrame = {
        ...frame,
        ...(fault === "incomplete"
          ? { identityDiscovery: { kind: "error" as const, stage: "tree" as const, message: "unreadable identity root" } }
          : fault === "diagnostic"
            ? {
                identityDiscovery: {
                  ...frame.identityDiscovery,
                  diagnostics: [{ kind: "malformed" as const, key: "other", message: "bad JSON" }],
                },
              }
            : { roster: [row, { ...row, checkout: {
              ...row.checkout, path: "/repo/other",
            } }] }),
      };
      const select = () => selectCurrentErrandMergeIdentity(ambiguous, "repair");
      expect(select).toThrow(fault === "duplicate" ? "claimed by more than one checkout" : "identity basis is incomplete");
      // only the second claim shows a change; a basis that is incomplete says nothing of the Errand
      if (fault === "duplicate") expect(select).toThrow(IntegrationBindingChangedError);
      else expect(select).not.toThrow(IntegrationBindingChangedError);
    },
  );
});

describe("Errand merge dependencies", () => {
  it("composes without a bound work item, since an Errand merge settles no review response", () => {
    const { store } = createReviewHarness();
    expect(store.capabilities.stateOffBranch).toBe(true);
    const compose = () => createErrandMergeDependencies({ cwd: "/unavailable", exec: scriptGitExec([]).exec,
      identity: "test-user", slug: "example-errand", store });
    expect(compose).not.toThrow();
    expect(compose()).toMatchObject({ readCurrentIdentity: expect.any(Function), mergePinned: expect.any(Function) });
  });

  it.each([
    [true, true, "d".repeat(40)], [true, false, null], [false, true, "d".repeat(40)], [false, false, null],
  ] as const)(
    "confirms an already-merged Errand's landing commit (native store: %s, host answers: %s)", async (stateOffBranch, answers, providerMergeId) => {
    const { store } = createReviewHarness();
    Object.defineProperty(store, "capabilities", { value: { ...store.capabilities, stateOffBranch } });
    const target = { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "chore/repair", headSha: "c".repeat(40) };
    const calls: string[][] = [];
    const dependencies = createErrandMergeDependencies({ cwd: resolve("/unavailable"), exec: scriptGitExec([]).exec,
      identity: "test-user", slug: "example-errand", store,
      hostedRunner: { run: async args => {
        calls.push([...args]);
        if (!answers) throw new Error("host unavailable");
        return { stdout: JSON.stringify({ number: 42, merged: true, merge_commit_sha: "d".repeat(40), base: { ref: "main" },
          head: { ref: target.headRef, sha: target.headSha } }), stderr: "" };
      } },
      changeRequestPort: { resolveRepository: async () => target.repository,
        readHeadRef: async () => ({ local: target.headSha, remote: target.headSha }),
        listByHead: async () => [{ number: 42, url: "https://example.test/owner/repo/pull/42", state: "MERGED",
          baseRefName: "main", headRefName: target.headRef, headRefOid: target.headSha, isCrossRepository: false }],
        searchByHeadSha: async () => [], isAncestor: async () => false } });
    await expect(dependencies.readMerged(target)).resolves.toEqual({ merged: true, providerMergeId,
      ...(answers ? {} : { confirmationDetail: "Exact merged-state confirmation was unavailable: host unavailable" }) });
    expect(calls).toEqual([["api", "repos/owner/repo/pulls/42"]]);
  });

  const own = { number: 42, url: "https://github.com/owner/repo/pull/42", baseRefName: "main", headRefName: "chore/repair", headRefOid: "c".repeat(40), isCrossRepository: false };
  const fork = { ...own, number: 7, url: "https://github.com/owner/repo/pull/7", isCrossRepository: true };
  const asked = (pullRequest: number) => ({ repository: "owner/repo", pullRequest, baseRef: "main", headRef: "chore/repair", headSha: "c".repeat(40) });
  /** the merge's own reads, at a host that lists these requests for the branch's name */
  function listing(listed: readonly object[]) {
    const exec: GitExec = async (command, args) => {
      if (command === "gh") return Promise.resolve({ stdout: JSON.stringify(listed), stderr: "" });
      return Promise.resolve({ stdout: args[0] === "config" ? "https://github.com/owner/repo.git\n" : args[0] === "ls-remote" ? `${own.headRefOid}\trefs/heads/chore/repair\n` : `${own.headRefOid}\n`, stderr: "" });
    };
    return createErrandMergeDependencies({ cwd: resolve("/unavailable"), exec, identity: "test-user", slug: "example-errand", store: createReviewHarness().store, hostedRunner: { run: async ([, path = ""]) => {
      const number = Number(path.split("/").at(-1));
      return Promise.resolve({ stdout: JSON.stringify({ number, merged: true, merge_commit_sha: "d".repeat(40), base: { ref: "main" }, head: { ref: "chore/repair", sha: own.headRefOid } }), stderr: "" });
    } } });
  }
  it("takes its own request where a fork has one of the same branch name and base beside it, and never the fork's", async () => {
    const open = listing([{ ...fork, state: "OPEN" }, { ...own, state: "OPEN" }]);
    await expect(open.refreshTarget(asked(42))).resolves.toEqual(asked(42));
    await expect(open.refreshTarget(asked(7))).rejects.toThrow(IntegrationBindingChangedError);
  });
  it("finds its own request landed where a fork's is open beside it, and takes no landed one of a fork for its own", async () => {
    await expect(listing([{ ...fork, state: "OPEN" }, { ...own, state: "MERGED" }]).readMerged(asked(42))).resolves.toEqual({ merged: true, providerMergeId: "d".repeat(40) });
    await expect(listing([{ ...fork, state: "MERGED" }]).readMerged(asked(7))).resolves.toEqual({ merged: false, providerMergeId: null });
  });
});
