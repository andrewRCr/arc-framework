/**
 * Unit tests for the session-init recommended-action helper.
 *
 * Covers recommendations across worktree states, pull policies, and dirty-tree states.
 */

import { describe, it, expect } from "vitest";

import {
  inferBaseBranchSync,
  inferBaseDistance,
  inferSessionInitRecommendations,
  type BaseBranchSyncPullPolicy,
  type RecommendationInput,
  type WorktreePullPolicy,
} from "../../../src/lib/session-init/recommended-action.js";
import type { DirtyStateResult } from "../../../src/lib/git/dirty-state.js";
import type { WorktreeSyncStatusResult } from "../../../src/lib/git/worktree-sync.js";
import type { BaseDistanceStatusResult } from "../../../src/lib/git/base-distance.js";
import {
  BaseBranchSyncStatusResultSchema,
  type BaseBranchSnapshotAnalysisResult,
  type BaseBranchSyncStatusResult,
} from "../../../src/lib/git/base-branch-sync.js";

function baseDistance(
  overrides: Partial<Extract<BaseDistanceStatusResult, { verdict: "clean" | "reconcile" }>> = {},
): BaseDistanceStatusResult {
  return {
    mode: "advisory", verdict: "clean", state: "clean", ahead: 0, behind: 0,
    base: "main", baseOid: "a".repeat(40),
    movement: "disjoint",
    integrationEvidence: {
      coverage: "complete", scannedCommitCount: 0, events: [],
      unclassifiedCommitCount: 0, truncated: false, limitations: [],
    },
    overlap: { status: "available", substantivePaths: [], regenerablePaths: [] },
    register: null,
    ...overrides,
    headOid: overrides.headOid ?? "b".repeat(40),
  };
}

function skippedBaseDistance(): BaseDistanceStatusResult {
  return {
    mode: "advisory", verdict: "skipped", state: "skipped", ahead: 0, behind: 0,
    base: "main", baseOid: null, headOid: null,
    integrationEvidence: null, overlap: null, register: null,
  };
}

function unavailableBaseDistance(): BaseDistanceStatusResult {
  return {
    mode: "advisory", verdict: "unavailable", state: "remote-unavailable", ahead: 0, behind: 0,
    base: "main", baseOid: null, headOid: null,
    integrationEvidence: null, overlap: null, register: null,
    unavailableReason: "distance-read-failed",
    detail: "Base-distance evidence is unavailable.",
    coordinates: { base: "main", baseOid: null, headOid: null },
    continuation: {
      kind: "terminal-explanation",
      terminalExplanation: "Refresh base evidence before relying on this advisory.",
    },
  };
}

// --- Fixtures ---

function worktree(
  overrides: Partial<WorktreeSyncStatusResult> = {},
): WorktreeSyncStatusResult {
  return { state: "clean", ahead: 0, behind: 0, branch: "main", ...overrides };
}

function dirty(state: "clean" | "dirty" = "clean"): DirtyStateResult {
  return { state, fileCount: state === "dirty" ? 1 : 0 };
}

function input(overrides: Partial<RecommendationInput> = {}): RecommendationInput {
  return {
    worktree: worktree(),
    worktreePullPolicy: "prompt" as WorktreePullPolicy,
    dirty: dirty(),
    supersession: null,
    ...overrides,
  };
}

// --- Worktree channel ---

describe("inferSessionInitRecommendations — worktree channel", () => {
  it("remote-ahead + prompt → action=prompt; prompt text names channel and includes count", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "remote-ahead", behind: 3 }),
      }),
    );
    expect(result.worktree.recommendedAction).toBe("prompt");
    expect(result.worktree.recommendedPromptText).toContain("Worktree");
    expect(result.worktree.recommendedPromptText).toContain("3");
    expect(result.worktree.recommendedPromptText).toContain("Pull?");
  });

  it("remote-ahead + manual → action=surface; prompt text empty", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "remote-ahead", behind: 2 }),
        worktreePullPolicy: "manual",
      }),
    );
    expect(result.worktree.recommendedAction).toBe("surface");
    expect(result.worktree.recommendedPromptText).toBe("");
  });

  it("remote-ahead + prompt + dirty tree → prompt text carries the stash-or-commit warning", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "remote-ahead", behind: 1 }),
        dirty: dirty("dirty"),
      }),
    );
    expect(result.worktree.recommendedAction).toBe("prompt");
    expect(result.worktree.recommendedPromptText).toContain(
      "Working tree dirty — stash or commit before accepting.",
    );
  });

  it.each([
    ["clean"],
    ["no-upstream"],
    ["detached-head"],
    ["no-remote"],
    ["skipped"],
  ] as const)("%s → action=skip", (state) => {
    const result = inferSessionInitRecommendations(input({ worktree: worktree({ state }) }));
    expect(result.worktree.recommendedAction).toBe("skip");
    expect(result.worktree.recommendedPromptText).toBe("");
  });

  it("local-ahead → action=surface (informational, not skipped)", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "local-ahead", ahead: 2 }),
      }),
    );
    expect(result.worktree.recommendedAction).toBe("surface");
  });

  it("diverged → action=surface (Reconcile required); no supersession → prompt text empty", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "diverged", ahead: 1, behind: 2 }),
      }),
    );
    expect(result.worktree.recommendedAction).toBe("surface");
    expect(result.worktree.recommendedPromptText).toBe("");
  });

  it("diverged + patch-equal supersession → action=surface; prompt text offers the lossless reset", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "diverged", ahead: 2, behind: 3, branch: "feat/x" }),
        supersession: { superseded: true, supersededCommits: ["a", "b"], novelCommits: [] },
      }),
    );
    expect(result.worktree.recommendedAction).toBe("surface");
    expect(result.worktree.recommendedPromptText).toContain("superseded");
    expect(result.worktree.recommendedPromptText).toContain("git reset --hard origin/feat/x");
  });

  it("diverged + genuine divergence (not superseded) → action=surface; prompt text empty (generic reconcile)", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "diverged", ahead: 2, behind: 3, branch: "feat/x" }),
        supersession: { superseded: false, supersededCommits: [], novelCommits: ["a", "b"] },
      }),
    );
    expect(result.worktree.recommendedAction).toBe("surface");
    expect(result.worktree.recommendedPromptText).toBe("");
  });

  it("remote-unavailable → action=surface", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "remote-unavailable", failureReason: "timeout" }),
      }),
    );
    expect(result.worktree.recommendedAction).toBe("surface");
  });

  it("branch-gone → action=surface (recovery is a state-keyed workflow arm, no prompt text)", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "branch-gone" }),
      }),
    );
    expect(result.worktree.recommendedAction).toBe("surface");
    expect(result.worktree.recommendedPromptText).toBe("");
  });
});

describe("worktree pull recommendations", () => {
  it("offers a pull when the worktree falls three commits behind", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "remote-ahead", behind: 3 }),
      }),
    );
    expect(result.worktree.recommendedAction).toBe("prompt");
  });

  it("offers a pull when the worktree falls one commit behind", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "remote-ahead", behind: 1 }),
      }),
    );
    expect(result.worktree.recommendedAction).toBe("prompt");
  });

  it("surfaces the worktree under manual policy", () => {
    const result = inferSessionInitRecommendations(
      input({
        worktree: worktree({ state: "remote-ahead", behind: 1 }),
        worktreePullPolicy: "manual",
      }),
    );
    expect(result.worktree.recommendedAction).toBe("surface");
  });
});

describe("inferBaseDistance — analyzer-owned advisory", () => {
  it("passes a reconcile register through verbatim", () => {
    const text = "Precomposed analyzer guidance.";
    const result = inferBaseDistance(baseDistance({
      verdict: "reconcile",
      state: "diverged",
      behind: 4,
      register: { kind: "attention", text },
    }));
    expect(result).toEqual({ recommendedAction: "surface", recommendedPromptText: text });
  });

  it("clean (at parity with the base) → skip, no prompt text", () => {
    const result = inferBaseDistance(baseDistance({ state: "clean" }));
    expect(result.recommendedAction).toBe("skip");
    expect(result.recommendedPromptText).toBe("");
  });

  it("clean, skipped, and unavailable verdicts skip", () => {
    for (const result of [baseDistance(), skippedBaseDistance(), unavailableBaseDistance()]) {
      expect(inferBaseDistance(result).recommendedAction).toBe("skip");
    }
  });

  it("null slot (probe failed) → skip", () => {
    expect(inferBaseDistance(null).recommendedAction).toBe("skip");
  });

});

describe("inferBaseBranchSync — config-gated base-ref freshen", () => {
  function baseBranchSync(
    overrides: Record<string, unknown> = {},
  ): BaseBranchSyncStatusResult {
    return BaseBranchSyncStatusResultSchema.parse({
      state: "clean",
      ahead: 0,
      behind: 0,
      base: "main",
      checkout: { kind: "not-checked-out" },
      ...overrides,
    });
  }

  const policy = (p: BaseBranchSyncPullPolicy): BaseBranchSyncPullPolicy => p;

  it("offers only the base-sync remedy while advertised base objects are pending", () => {
    const pending: BaseBranchSnapshotAnalysisResult = {
      state: "remote-unavailable",
      ahead: 0,
      behind: 0,
      base: "main",
      checkout: { kind: "not-checked-out" },
      unavailableReason: "base-object-pending-fetch",
      refreshRemedy: {
        text: "Materialize and synchronize the local main branch.",
        argv: ["arc", "base", "sync", "--json"],
      },
      guidance: null,
      remoteEvidence: "pending-fetch",
    };

    expect(inferBaseBranchSync(pending, policy("prompt"))).toEqual({
      recommendedAction: "surface",
      recommendedPromptText: "Materialize and synchronize the local main branch. Run `arc base sync`.",
    });
    // The always policy does not convert the guarded remedy into a fetch-into-ref either.
    expect(inferBaseBranchSync(pending, policy("always"))).toEqual({
      recommendedAction: "surface",
      recommendedPromptText: "Materialize and synchronize the local main branch. Run `arc base sync`.",
    });
  });

  it("surfaces unreachable evidence as local-safe guidance without a refresh offer", () => {
    const unreachable: BaseBranchSnapshotAnalysisResult = {
      state: "remote-unavailable",
      ahead: 0,
      behind: 0,
      base: "main",
      checkout: { kind: "not-checked-out" },
      refreshRemedy: null,
      guidance: "Remote base evidence is unavailable (auth).",
      remoteEvidence: "unreachable",
      failureReason: "auth",
    };

    expect(inferBaseBranchSync(unreachable, policy("always"))).toEqual({
      recommendedAction: "surface",
      recommendedPromptText: "Remote base evidence is unavailable (auth).",
    });
  });

  it("always + behind & fast-forwardable → pull, no prompt text", () => {
    const result = inferBaseBranchSync(baseBranchSync({ state: "remote-ahead", behind: 3 }), policy("always"));
    expect(result.recommendedAction).toBe("pull");
    expect(result.recommendedPromptText).toBe("");
  });

  it("prompt + behind & fast-forwardable → prompt with the fast-forward offer", () => {
    const result = inferBaseBranchSync(baseBranchSync({ state: "remote-ahead", behind: 3 }), policy("prompt"));
    expect(result.recommendedAction).toBe("prompt");
    expect(result.recommendedPromptText).toContain("Local base `main` is behind `origin/main` by 3 commit(s)");
    expect(result.recommendedPromptText).toContain("Fast-forward base?");
  });

  it("manual + behind → surface only (advisory, no offer)", () => {
    const result = inferBaseBranchSync(baseBranchSync({ state: "remote-ahead", behind: 2 }), policy("manual"));
    expect(result.recommendedAction).toBe("surface");
    expect(result.recommendedPromptText).not.toContain("Fast-forward base?");
  });

  it("diverged → surface + refuse, regardless of policy", () => {
    for (const p of ["manual", "prompt", "always"] as const) {
      const result = inferBaseBranchSync(baseBranchSync({ state: "diverged", ahead: 1, behind: 4 }), policy(p));
      expect(result.recommendedAction).toBe("surface");
      expect(result.recommendedPromptText).toContain("not fast-forwardable");
    }
  });

  it("current-worktree dirt is irrelevant — not-checked-out base still pulls under always", () => {
    // Current dirty used to refuse this channel; fetch-into-ref does not touch
    // the current tree, so a non-checked-out base stays auto-pullable.
    const result = inferBaseBranchSync(
      baseBranchSync({ state: "remote-ahead", behind: 3, checkout: { kind: "not-checked-out" } }),
      policy("always"),
    );
    expect(result.recommendedAction).toBe("pull");
    expect(result.recommendedPromptText).toBe("");
  });

  it("base checked out elsewhere → surface (never pull/prompt), primary-aware text", () => {
    for (const p of ["always", "prompt"] as const) {
      const result = inferBaseBranchSync(
        baseBranchSync({
          state: "remote-ahead",
          behind: 3,
          checkout: { kind: "elsewhere", path: "/repo", primary: true },
        }),
        policy(p),
      );
      expect(result.recommendedAction).toBe("surface");
      expect(result.recommendedPromptText).toContain("behind `origin/main` by 3 commit(s)");
      expect(result.recommendedPromptText).toContain("checked out at `/repo` (primary worktree)");
      expect(result.recommendedPromptText).toContain("arc base sync");
      expect(result.recommendedPromptText).not.toContain("Fast-forward base?");
    }
  });

  it("base checked out elsewhere in a non-primary worktree → path without primary note", () => {
    const result = inferBaseBranchSync(
      baseBranchSync({
        state: "remote-ahead",
        behind: 2,
        checkout: { kind: "elsewhere", path: "/linked", primary: false },
      }),
      policy("always"),
    );
    expect(result.recommendedAction).toBe("surface");
    expect(result.recommendedPromptText).toContain("checked out at `/linked`");
    expect(result.recommendedPromptText).not.toContain("primary worktree");
  });

  it("base checked out here → skip (worktree channel owns pull)", () => {
    for (const p of ["always", "prompt", "manual"] as const) {
      const result = inferBaseBranchSync(
        baseBranchSync({
          state: "remote-ahead",
          behind: 3,
          checkout: { kind: "current", path: "/repo", primary: true },
        }),
        policy(p),
      );
      expect(result.recommendedAction).toBe("skip");
      expect(result.recommendedPromptText).toBe("");
    }
  });

  it("base checkout locus unknown → surface with arc base sync guidance under always/prompt", () => {
    const result = inferBaseBranchSync(
      baseBranchSync({ state: "remote-ahead", behind: 1, checkout: { kind: "unknown" } }),
      policy("always"),
    );
    expect(result.recommendedAction).toBe("surface");
    expect(result.recommendedPromptText).toContain("Base checkout locus unknown");
    expect(result.recommendedPromptText).toContain("arc base sync");
  });

  it("clean (base at parity) → skip", () => {
    const result = inferBaseBranchSync(baseBranchSync({ state: "clean" }), policy("prompt"));
    expect(result.recommendedAction).toBe("skip");
    expect(result.recommendedPromptText).toBe("");
  });

  it("local-ahead (local base carries unpushed commits) → skip", () => {
    const result = inferBaseBranchSync(baseBranchSync({ state: "local-ahead", ahead: 2 }), policy("always"));
    expect(result.recommendedAction).toBe("skip");
  });

  it("degraded states (no-remote / skipped / remote-unavailable) → skip", () => {
    for (const state of ["no-remote", "skipped", "remote-unavailable"] as const) {
      expect(
        inferBaseBranchSync(
          baseBranchSync({ state, ...(state === "remote-unavailable" ? { failureReason: "error" } : {}) }),
          policy("always"),
        ).recommendedAction,
      ).toBe("skip");
    }
  });

  it("null slot (probe failed) → skip", () => {
    expect(inferBaseBranchSync(null, policy("prompt")).recommendedAction).toBe("skip");
  });
});
