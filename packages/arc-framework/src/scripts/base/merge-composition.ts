/** Production Git composition for the exact-base merge procedure. */

import { boundedGitInvocation, type GitExec } from "../../lib/git/exec.js";
import { DEFAULT_NETWORK_TIMEOUT_MS } from "../../lib/git/remote-ref-reader.js";
import { isGitProcessError } from "../../lib/git/process-error.js";
import type { BaseMergePort } from "./merge.js";

async function resolveOid(exec: GitExec, cwd: string, ref: string): Promise<string> {
  const oid = (await exec("git", ["rev-parse", "--verify", ref], {
    cwd,
    objectAccess: "local-only",
  })).stdout.trim();
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(oid)) {
    throw new Error(`Git returned an invalid object ID for ${ref}.`);
  }
  return oid;
}

/** read whether a Git merge is in progress in this checkout */
export async function mergeInProgress(exec: GitExec, cwd: string): Promise<boolean> {
  try {
    await exec("git", ["rev-parse", "--verify", "MERGE_HEAD"], {
      cwd,
      objectAccess: "local-only",
    });
    return true;
  } catch {
    return false;
  }
}

async function readUnmergedEntries(exec: GitExec, cwd: string): Promise<string[]> {
  const stdout = (await exec("git", ["diff", "--name-only", "--diff-filter=U"], {
    cwd,
    objectAccess: "local-only",
  })).stdout.trim();
  return stdout === "" ? [] : [...new Set(stdout.split(/\r?\n/u).filter(Boolean))].sort();
}

/** read the parents recorded in one exact commit */
export async function resolveBaseMergeParents(exec: GitExec, cwd: string, commitOid: string): Promise<string[]> {
  const fields = (await exec("git", ["rev-list", "--parents", "-n", "1", commitOid], {
    cwd,
    objectAccess: "local-only",
    commitParents: "recorded",
  })).stdout.trim().split(/\s+/u);
  if (fields.shift() !== commitOid || fields.some((field) => !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(field))) {
    throw new Error("Git returned malformed merge-parent evidence.");
  }
  return fields;
}

type GitCheckout = { cwd: string; exec: GitExec };

async function retainedConflict(input: GitCheckout, baseOid: string, headOid: string, recordedPaths: readonly string[] = []) {
  const { cwd, exec } = input;
  const args = ["rev-parse", "--verify", "-q", "MERGE_HEAD"];
  let mergeHead: string;
  try {
    mergeHead = (await exec("git", args, { cwd, objectAccess: "local-only" })).stdout.trim();
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return null;
    throw error;
  }
  if (mergeHead !== baseOid || await resolveOid(exec, cwd, "HEAD") !== headOid) {
    throw new Error("Another merge is in progress. Finish or abort it before retrying this reconcile.");
  }
  const { stdout } = await exec("git", ["diff", "--name-only", "-z", "--diff-filter=U", "--no-relative"],
    { cwd, objectAccess: "local-only", preserveOutput: true });
  const conflictedPaths = [...new Set([...recordedPaths, ...stdout.split("\0").filter(Boolean)])].sort();
  if (conflictedPaths.length === 0) return null;
  return {
    status: "conflict" as const,
    detail: `Merge conflicts remain in: ${conflictedPaths.join(", ")}.`,
    conflictedPaths,
  };
}

/**
 * Bind one repository worktree and configured base branch to the merge reducer.
 *
 * @param input - Repository, configured branch, Git executor, and optional bounded-fetch timeout.
 * @returns A production base-merge port pinned to the explicit remote-tracking ref.
 */
export function createBaseMergePort(input: {
  cwd: string;
  baseBranch: string;
  exec: GitExec;
  fetchTimeoutMs?: number;
  conflictMode?: "preserve" | "require";
  recordedConflictPaths?: readonly string[];
  expectedBranch?: string;
  /** runs once nothing is left to check, right before a merge that commits. a failure here leaves the checkout as it was */
  beforeCommit?: () => Promise<void>;
}): BaseMergePort {
  const remoteBaseRef = `refs/remotes/origin/${input.baseBranch}`;
  return {
    refreshBase: async () => {
      await input.exec("git", ["check-ref-format", "--branch", input.baseBranch], {
        cwd: input.cwd,
        objectAccess: "local-only",
      });
      const fetched = await boundedGitInvocation(input.exec, [
        "fetch",
        "--no-tags",
        "origin",
        `+refs/heads/${input.baseBranch}:${remoteBaseRef}`,
      ], input.fetchTimeoutMs ?? DEFAULT_NETWORK_TIMEOUT_MS, { cwd: input.cwd });
      if (fetched.outcome !== "ok") {
        throw new Error(fetched.outcome === "timeout"
          ? "Fetching the configured base timed out."
          : "Fetching the configured base failed.", { cause: fetched.error });
      }
      return resolveOid(input.exec, input.cwd, `${remoteBaseRef}^{commit}`);
    },
    refreshHead: () => resolveOid(input.exec, input.cwd, "HEAD"),
    isAncestor: async (ancestorOid, descendantOid) => {
      try {
        await input.exec("git", ["merge-base", "--is-ancestor", ancestorOid, descendantOid], {
          cwd: input.cwd,
          objectAccess: "local-only",
        });
        return true;
      } catch (error) {
        if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return false;
        throw error;
      }
    },
    mergeAppendOnly: async (baseOid, headOid) => {
      if (input.conflictMode !== undefined) {
        const pending = await retainedConflict(input, baseOid, headOid, input.recordedConflictPaths);
        if (pending !== null) return pending;
        if (await mergeInProgress(input.exec, input.cwd)) {
          throw new Error("The merge is already staged for resolution. Use its original continuation, or abort it and retry.");
        }
      }
      const status = (await input.exec("git", ["status", "--porcelain=v1"], {
        cwd: input.cwd,
        objectAccess: "local-only",
      })).stdout;
      if (status !== "") throw new Error("The candidate worktree must be clean before merging its base.");
      const before = await resolveOid(input.exec, input.cwd, "HEAD");
      if (before !== headOid) return { status: "head-moved", actualHead: before };
      if (input.expectedBranch !== undefined) {
        const { stdout } = await input.exec("git", ["symbolic-ref", "--quiet", "HEAD"], { cwd: input.cwd });
        if (stdout.trim() !== `refs/heads/${input.expectedBranch}`) {
          throw new Error(`The checkout switched branches. Run the base merge in the checkout for ${input.expectedBranch}.`);
        }
      }
      if (input.conflictMode !== "require") await input.beforeCommit?.();
      try {
        await input.exec("git", [
          "-c", "merge.directoryRenames=false",
          ...(input.conflictMode === undefined ? [] : ["-c", "rerere.enabled=false"]),
          "merge", "--no-ff", "--no-edit", ...(input.conflictMode === "require" ? ["--no-commit"] : []), baseOid,
        ], { cwd: input.cwd });
        if (input.conflictMode === "require") {
          if (await mergeInProgress(input.exec, input.cwd)) {
            await input.exec("git", ["merge", "--abort"], { cwd: input.cwd });
          }
          throw new Error("Git did not reproduce the expected conflict. Recompose the Errand merge plan.");
        }
        const after = await resolveOid(input.exec, input.cwd, "HEAD");
        const parents = await resolveBaseMergeParents(input.exec, input.cwd, after);
        if (parents.length !== 2 || parents[0] !== headOid || parents[1] !== baseOid) {
          const failure = new Error("Git created a merge commit with unexpected parents.");
          const actualPredecessor = parents[0];
          if (parents.length !== 2
            || actualPredecessor !== headOid
            || await resolveOid(input.exec, input.cwd, "HEAD") !== after) throw failure;
          try {
            await input.exec("git", ["update-ref", "HEAD", headOid, after], { cwd: input.cwd });
            await input.exec("git", ["reset", "--hard", "HEAD"], { cwd: input.cwd });
            const [restored, clean, stillMerging] = await Promise.all([
              resolveOid(input.exec, input.cwd, "HEAD"),
              input.exec("git", ["status", "--porcelain=v1"], {
                cwd: input.cwd,
                objectAccess: "local-only",
              }).then(({ stdout }) => stdout === ""),
              mergeInProgress(input.exec, input.cwd),
            ]);
            if (restored !== headOid || !clean || stillMerging) {
              throw new Error("Git could not remove the unexpected merge commit.");
            }
          } catch (error) {
            throw new Error("Git could not remove the unexpected merge commit.", { cause: error });
          }
          throw failure;
        }
        return { status: "merged", headOid: after };
      } catch (error) {
        if (input.conflictMode !== undefined) {
          const pending = await retainedConflict(input, baseOid, headOid);
          if (pending !== null) return pending;
        }
        if (!await mergeInProgress(input.exec, input.cwd)) throw error;
        const conflictPaths = await readUnmergedEntries(input.exec, input.cwd);
        await input.exec("git", ["merge", "--abort"], { cwd: input.cwd });
        const [after, clean, stillMerging] = await Promise.all([
          resolveOid(input.exec, input.cwd, "HEAD"),
          input.exec("git", ["status", "--porcelain=v1"], {
            cwd: input.cwd,
            objectAccess: "local-only",
          }).then(({ stdout }) => stdout === ""),
          mergeInProgress(input.exec, input.cwd),
        ]);
        if (after !== before || !clean || stillMerging) {
          throw new Error("Git could not restore the pre-merge candidate state.", { cause: error });
        }
        if (conflictPaths.length === 0) throw error;
        return {
          status: "conflict",
          detail: `Merge conflicts remain in: ${conflictPaths.join(", ")}.`,
        };
      }
    },
    changedPaths: async (fromOid, toOid) => {
      const stdout = (await input.exec("git", ["diff", "--name-only", "-z", "--no-renames", fromOid, toOid], {
        cwd: input.cwd,
        objectAccess: "local-only",
      })).stdout;
      return stdout.split("\0").filter(Boolean);
    },
  };
}
