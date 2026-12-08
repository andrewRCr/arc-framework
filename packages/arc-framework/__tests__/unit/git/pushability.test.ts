import { describe, it, expect } from "vitest";

import { isRefusalCondition, runPushabilityStatus } from "../../../src/lib/git/pushability.js";
import type {
  ExecResult,
  GitExecOptions,
  PushabilityCondition,
} from "../../../src/lib/git/index.js";
import { makeGitProcessError, scriptGitExec, type GitExecCall } from "../../helpers/git-exec-fake.js";

type ResponseFn = (
  args: string[],
  options?: GitExecOptions,
) => ExecResult | Promise<ExecResult>;

function buildExec(
  responses: Record<string, ExecResult | ResponseFn>,
): ReturnType<typeof scriptGitExec> {
  return scriptGitExec(Object.entries(responses).map(([key, entry]) => ({
    match: { predicate: (args: readonly string[]) => key.split(" ").every((token, index) =>
      token === "*" || args[index] === token) },
    responses: [typeof entry === "function"
      ? ({ args, options }: GitExecCall) => entry(args, options)
      : entry],
  })));
}

/** Build an access function whose `present` paths resolve, others reject. */
function buildAccess(present: string[]): (path: string) => Promise<void> {
  const set = new Set(present);
  return async (path: string) => {
    if (!set.has(path)) {
      throw new Error(`ENOENT: no such file or directory, access '${path}'`);
    }
  };
}

const REBASE_MERGE_PATH = "rev-parse --git-path rebase-merge";
const REBASE_APPLY_PATH = "rev-parse --git-path rebase-apply";
const REV_PARSE_HEAD = "rev-parse --abbrev-ref HEAD";
const REV_PARSE_UPSTREAM = "rev-parse --abbrev-ref @{upstream}";

/** Common exec responses for a clean repository (no rebase, on branch 'main'). */
function cleanRepoResponses(): Record<string, ExecResult | ResponseFn> {
  return {
    [REBASE_MERGE_PATH]: { stdout: "/repo/.git/rebase-merge", stderr: "" },
    [REBASE_APPLY_PATH]: { stdout: "/repo/.git/rebase-apply", stderr: "" },
    [REV_PARSE_HEAD]: { stdout: "main", stderr: "" },
    [REV_PARSE_UPSTREAM]: { stdout: "origin/main", stderr: "" },
  };
}

describe("runPushabilityStatus", () => {
  it("happy path: no blocking conditions returns allowed for the worktree target", async () => {
    const { exec } = buildExec(cleanRepoResponses());
    const access = buildAccess([]);

    const result = await runPushabilityStatus({ exec, access, target: "worktree" });

    expect(result.allowed).toBe(true);
    expect(result.conditions).toEqual([]);
  });

  it("rebase-in-progress (rebase-merge form) blocks the worktree target", async () => {
    const { exec } = buildExec(cleanRepoResponses());
    const access = buildAccess(["/repo/.git/rebase-merge"]);

    const result = await runPushabilityStatus({ exec, access, target: "worktree" });

    expect(result.allowed).toBe(false);
    const rebase = result.conditions.find((c) => c.kind === "rebase-in-progress");
    expect(rebase?.rebaseForm).toBe("rebase-merge");
    expect(rebase?.disposition).toBe("block");
    expect(rebase?.guidance).toContain("git rebase --continue");
  });

  it("rebase-in-progress (rebase-apply form, e.g. `git am`) blocks the worktree target", async () => {
    const { exec } = buildExec(cleanRepoResponses());
    const access = buildAccess(["/repo/.git/rebase-apply"]);

    const result = await runPushabilityStatus({ exec, access, target: "worktree" });

    expect(result.allowed).toBe(false);
    const rebase = result.conditions.find((c) => c.kind === "rebase-in-progress");
    expect(rebase?.rebaseForm).toBe("rebase-apply");
    expect(rebase?.disposition).toBe("block");
    expect(rebase?.guidance).toContain("git am --continue");
  });

  it("detached HEAD blocks worktree target with guidance", async () => {
    const responses = cleanRepoResponses();
    responses[REV_PARSE_HEAD] = { stdout: "HEAD", stderr: "" };
    const { exec } = buildExec(responses);
    const access = buildAccess([]);

    const result = await runPushabilityStatus({ exec, access, target: "worktree" });

    expect(result.allowed).toBe(false);
    const detached = result.conditions.find((c) => c.kind === "detached-head");
    expect(detached?.disposition).toBe("block");
    expect(detached?.guidance).toContain("HEAD is detached");
  });

  it("worktree branch with no upstream surfaces caller-resolvable condition with -u guidance", async () => {
    const responses = cleanRepoResponses();
    responses[REV_PARSE_HEAD] = { stdout: "feature/x", stderr: "" };
    responses[REV_PARSE_UPSTREAM] = (args) => {
      throw makeGitProcessError({ command: "git", args, exitCode: 128,
        stderr: "fatal: no upstream configured for branch 'feature/x'" });
    };
    const { exec } = buildExec(responses);
    const access = buildAccess([]);

    const result = await runPushabilityStatus({ exec, access, target: "worktree" });

    expect(result.allowed).toBe(false);
    const noUpstream = result.conditions.find((c) => c.kind === "no-upstream-branch");
    expect(noUpstream?.disposition).toBe("caller-resolvable");
    expect(noUpstream?.branch).toBe("feature/x");
    expect(noUpstream?.guidance).toBe("Set upstream first: `git push -u origin feature/x`");
  });

  it("force-push required (diverged worktree) surfaces advisory condition", async () => {
    const { exec } = buildExec(cleanRepoResponses());
    const access = buildAccess([]);

    const result = await runPushabilityStatus({
      exec,
      access,
      target: "worktree",
      worktreeSyncState: "diverged",
    });

    expect(result.allowed).toBe(true);
    const force = result.conditions.find((c) => c.kind === "force-push-required");
    expect(force?.disposition).toBe("advisory");
    expect(force?.guidance).toContain("diverged");
  });

  describe("worktree-vs-origin alignment (worktree target)", () => {
    const REV_LIST_LEFT_RIGHT_PREFIX = "rev-list --left-right --count";

    function worktreeResponses(): Record<string, ExecResult | ResponseFn> {
      return {
        [REBASE_MERGE_PATH]: { stdout: "/repo/.git/rebase-merge", stderr: "" },
        [REBASE_APPLY_PATH]: { stdout: "/repo/.git/rebase-apply", stderr: "" },
        [REV_PARSE_HEAD]: { stdout: "feature/x", stderr: "" },
        [REV_PARSE_UPSTREAM]: { stdout: "origin/feature/x", stderr: "" },
      };
    }

    it("clean worktree (ahead=0, behind=0) → no alignment condition", async () => {
      const responses = worktreeResponses();
      responses[`${REV_LIST_LEFT_RIGHT_PREFIX} HEAD...origin/feature/x`] = {
        stdout: "0\t0\n",
        stderr: "",
      };
      const { exec } = buildExec(responses);
      const access = buildAccess([]);

      const result = await runPushabilityStatus({
        exec,
        access,
        target: "worktree",
        worktreeBranch: "feature/x",
      });

      expect(result.allowed).toBe(true);
      expect(
        result.conditions.find((c) => c.kind === "worktree-not-aligned-with-origin"),
      ).toBeUndefined();
    });

    it("local-ahead → allows single-leg worktree push", async () => {
      const responses = worktreeResponses();
      responses[`${REV_LIST_LEFT_RIGHT_PREFIX} HEAD...origin/feature/x`] = {
        stdout: "2\t0\n",
        stderr: "",
      };
      const { exec } = buildExec(responses);
      const access = buildAccess([]);

      const result = await runPushabilityStatus({
        exec,
        access,
        target: "worktree",
        worktreeBranch: "feature/x",
      });

      expect(result.allowed).toBe(true);
      expect(
        result.conditions.find((c) => c.kind === "worktree-not-aligned-with-origin"),
      ).toBeUndefined();
    });

    it("behind → blocks single-leg worktree push with behind-specific guidance", async () => {
      const responses = worktreeResponses();
      responses[`${REV_LIST_LEFT_RIGHT_PREFIX} HEAD...origin/feature/x`] = {
        stdout: "0\t3\n",
        stderr: "",
      };
      const { exec } = buildExec(responses);
      const access = buildAccess([]);

      const result = await runPushabilityStatus({
        exec,
        access,
        target: "worktree",
        worktreeBranch: "feature/x",
      });

      expect(result.allowed).toBe(false);
      const cond = result.conditions.find((c) => c.kind === "worktree-not-aligned-with-origin");
      expect(cond?.disposition).toBe("block");
      expect(cond?.worktreeAlignment).toEqual({ state: "behind", ahead: 0, behind: 3 });
    });

    it("diverged → blocks single-leg worktree push with diverged-specific guidance", async () => {
      const responses = worktreeResponses();
      responses[`${REV_LIST_LEFT_RIGHT_PREFIX} HEAD...origin/feature/x`] = {
        stdout: "2\t3\n",
        stderr: "",
      };
      const { exec } = buildExec(responses);
      const access = buildAccess([]);

      const result = await runPushabilityStatus({
        exec,
        access,
        target: "worktree",
        worktreeBranch: "feature/x",
      });

      expect(result.allowed).toBe(false);
      const cond = result.conditions.find((c) => c.kind === "worktree-not-aligned-with-origin");
      expect(cond?.disposition).toBe("block");
      expect(cond?.worktreeAlignment).toEqual({ state: "diverged", ahead: 2, behind: 3 });
    });

    it("worktreeBranch omitted on target='worktree' → no alignment probe, no condition", async () => {
      const responses = worktreeResponses();
      responses[`${REV_LIST_LEFT_RIGHT_PREFIX} HEAD...origin/feature/x`] = () => {
        throw new Error("rev-list should not run when worktreeBranch is omitted");
      };
      const { exec } = buildExec(responses);
      const access = buildAccess([]);

      const result = await runPushabilityStatus({ exec, access, target: "worktree" });

      expect(result.allowed).toBe(true);
      expect(
        result.conditions.find((c) => c.kind === "worktree-not-aligned-with-origin"),
      ).toBeUndefined();
    });

    it("probe failure (rev-list throws) → no condition; allow with no regression", async () => {
      const responses = worktreeResponses();
      responses[`${REV_LIST_LEFT_RIGHT_PREFIX} HEAD...origin/feature/x`] = (args) => {
        throw makeGitProcessError({ command: "git", args, exitCode: 128,
          stderr: "fatal: ambiguous argument 'origin/feature/x': unknown revision" });
      };
      const { exec } = buildExec(responses);
      const access = buildAccess([]);

      const result = await runPushabilityStatus({
        exec,
        access,
        target: "worktree",
        worktreeBranch: "feature/x",
      });

      expect(result.allowed).toBe(true);
      expect(
        result.conditions.find((c) => c.kind === "worktree-not-aligned-with-origin"),
      ).toBeUndefined();
    });

    it("worktree branch with no upstream blocks before alignment probe runs", async () => {
      const responses = worktreeResponses();
      responses[REV_PARSE_UPSTREAM] = (args) => {
        throw makeGitProcessError({ command: "git", args, exitCode: 128,
          stderr: "fatal: no upstream configured for branch 'feature/x'" });
      };
      responses[`${REV_LIST_LEFT_RIGHT_PREFIX} HEAD...origin/feature/x`] = () => {
        throw new Error("rev-list should not run when no-upstream blocks");
      };
      const { exec } = buildExec(responses);
      const access = buildAccess([]);

      const result = await runPushabilityStatus({
        exec,
        access,
        target: "worktree",
        worktreeBranch: "feature/x",
      });

      // Both no-upstream and the alignment probe-failure-fallback may surface;
      // no-upstream is the deterministic block. Alignment is non-blocking when
      // it cannot probe.
      expect(result.allowed).toBe(false);
      expect(result.conditions.find((c) => c.kind === "no-upstream-branch")).toBeDefined();
    });
  });
});

describe("isRefusalCondition", () => {
  function mkCondition(disposition: PushabilityCondition["disposition"]): PushabilityCondition {
    return {
      kind: "no-upstream-branch",
      disposition,
      branch: "feature/x",
      guidance: "—",
    };
  }

  it("returns true for block disposition", () => {
    expect(isRefusalCondition(mkCondition("block"))).toBe(true);
  });

  it("returns true for caller-resolvable disposition", () => {
    expect(isRefusalCondition(mkCondition("caller-resolvable"))).toBe(true);
  });

  it("returns false for advisory disposition", () => {
    expect(isRefusalCondition(mkCondition("advisory"))).toBe(false);
  });

  it("returns false for auto-fixed disposition", () => {
    expect(isRefusalCondition(mkCondition("auto-fixed"))).toBe(false);
  });
});
