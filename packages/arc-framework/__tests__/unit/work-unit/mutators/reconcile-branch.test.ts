import { describe, it, expect } from "vitest";

import {
  reconcileBranch,
  type ReconcileBranchContext,
} from "../../../../src/lib/work-unit/mutators/reconcile-branch.js";

/**
 * Build a {@link ReconcileBranchContext} recording every git invocation's args.
 * `failArg0` names a git subcommand (e.g. `push`) whose invocation should reject;
 * `failError` is the rejection value (defaulting to a generic failure) — pass a
 * git-shaped error carrying `stderr` to exercise the benign-vs-actionable split.
 */
function buildCtx(
  failArg0?: string,
  failError?: unknown,
  stdoutByArg0?: (args: string[]) => string,
): { ctx: ReconcileBranchContext; calls: string[][] } {
  const calls: string[][] = [];
  const ctx: ReconcileBranchContext = {
    exec: async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (failArg0 !== undefined && args[0] === failArg0) {
        throw failError ?? new Error(`git ${args.join(" ")} failed`);
      }
      return { stdout: stdoutByArg0?.(args) ?? "" };
    },
  };
  return { ctx, calls };
}

describe("reconcileBranch", () => {
  it("rotates plan/ → <type>/ at activate (local rename)", async () => {
    const { ctx, calls } = buildCtx(undefined, undefined, (args) =>
      args[0] === "for-each-ref" ? "refs/remotes/origin/plan/demo-wu\n" : "",
    );

    await reconcileBranch(ctx, {
      mutation: "rename",
      branch: "plan/demo-wu",
      toBranch: "feat/demo-wu",
    });

    expect(calls).toEqual([
      ["git", "branch", "-m", "plan/demo-wu", "feat/demo-wu"],
      ["git", "for-each-ref", "--format=%(upstream)", "refs/heads/feat/demo-wu"],
      ["git", "branch", "--unset-upstream", "feat/demo-wu"],
    ]);
  });

  it("rotates an untracked branch when there is no inherited upstream to clear", async () => {
    const { ctx, calls } = buildCtx();

    await expect(
      reconcileBranch(ctx, {
        mutation: "rename",
        branch: "plan/demo-wu",
        toBranch: "feat/demo-wu",
      }),
    ).resolves.toBeUndefined();

    expect(calls).toEqual([
      ["git", "branch", "-m", "plan/demo-wu", "feat/demo-wu"],
      ["git", "for-each-ref", "--format=%(upstream)", "refs/heads/feat/demo-wu"],
    ]);
  });

  it("skips a same-name rename", async () => {
    const { ctx, calls } = buildCtx();

    await reconcileBranch(ctx, {
      mutation: "rename",
      branch: "fix/demo-wu",
      toBranch: "fix/demo-wu",
    });

    expect(calls).toEqual([]);
  });

  it("preserves the branch without invoking Git", async () => {
    const { ctx, calls } = buildCtx();

    await reconcileBranch(ctx, { mutation: "preserve" });

    expect(calls).toEqual([]);
  });

  it("merged-safe delete removes a branch that has landed in base, without asking the host", async () => {
    // the host's delete-on-merge can have pruned the tracking ref; cherry shows all '-', so base has every patch
    const { ctx, calls } = buildCtx(undefined, undefined, (args) => args[0] === "cherry" ? "- abc123\n" : "");

    await reconcileBranch(ctx, { mutation: "delete-merged", branch: "feat/demo-wu", base: "main" });

    expect(calls).toEqual([
      ["git", "cherry", "main", "refs/heads/feat/demo-wu"],
      ["git", "rev-list", "--min-parents=2", "refs/heads/feat/demo-wu", "^main", "--no-commit-header", "--format=%T %P"],
      ["git", "branch", "-D", "feat/demo-wu"],
    ]);
  });

  it("merged-safe delete keeps a branch that has not landed, without looking for a copy on the host", async () => {
    const { ctx, calls } = buildCtx(undefined, undefined, (args) => args[0] === "cherry" ? "+ abc123\n" : "abc123\n");

    await expect(
      reconcileBranch(ctx, { mutation: "delete-merged", branch: "plan/demo-wu", base: "main" }),
    ).resolves.toBeUndefined();

    expect(calls).toEqual([["git", "cherry", "main", "refs/heads/plan/demo-wu"]]);
  });

  it("makes no git invocation for create (reconcile-work-unit-worktree owns branch creation)", async () => {
    const { ctx, calls } = buildCtx();

    await reconcileBranch(ctx, { mutation: "create" });

    expect(calls).toEqual([]);
  });
});
