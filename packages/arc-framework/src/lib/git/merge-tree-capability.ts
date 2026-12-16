/** Shared capability probe for Git's write-tree merge forms. */

import type { GitExec, RawGitExec } from "./exec.js";
import { isGitObjectId } from "./object-id.js";
import { isCompletedGitFailure, normalizeGitRejection } from "./process-error.js";

/** Typed refusal shared by consumers that require in-core merge-tree support. */
export type MergeTreeCapabilityRefusalReason = "merge-tree-write-tree-unsupported";

/** whether both write-tree forms ran, or why support could not be established */
export type MergeTreeWriteTreeCapability = "supported" | "unsupported" | "unavailable";

/** check for missing write-tree options when Git could not run the local-history prerequisite */
export async function gitHelpLacksMergeTreeWriteTree(exec: GitExec): Promise<boolean> {
  const args = ["merge-tree", "-h"];
  try {
    await exec("git", args, { diagnosticLocale: "stable" });
  } catch (error) {
    const failure = normalizeGitRejection(error, { command: "git", args });
    if (isCompletedGitFailure(failure) && failure.exitCode === 129) {
      const usage = `${failure.stderr}\n${failure.stdout}`;
      if (/^usage: git merge-tree /mu.test(usage)) {
        return !/^[ \t]+--(?:\[no-\])?write-tree(?:[ \t=]|$)/mu.test(usage)
          || !/^[ \t]+--(?:\[no-\])?merge-base(?:[ \t=]|$)/mu.test(usage);
      }
    }
  }
  return false;
}

function canaryInvocations(canary: string): string[][] {
  return [
    ["merge-tree", "--write-tree", canary, canary],
    ["merge-tree", "--write-tree", "--merge-base", canary, canary, canary],
  ];
}

/** probe both write-tree forms at a verified commit, with a fresh result on each call */
export async function readMergeTreeWriteTreeCapability(
  exec: GitExec,
  verifiedCommit: string,
): Promise<MergeTreeWriteTreeCapability> {
  try {
    const results = await Promise.all(canaryInvocations(verifiedCommit).map((args) =>
      exec("git", args, { objectAccess: "local-only", diagnosticLocale: "stable" })));
    return results.every(({ stdout }) => isGitObjectId(stdout.trim())) ? "supported" : "unavailable";
  } catch (error) {
    const failure = normalizeGitRejection(error, { command: "git", args: ["merge-tree"] });
    if (isCompletedGitFailure(failure) && failure.exitCode === 129
      && /^error: unknown option [`'](?:--)?(?:write-tree|merge-base)'\s*$/mu.test(failure.stderr)) {
      return "unsupported";
    }
    return "unavailable";
  }
}

const objectId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const decoder = new TextDecoder("utf-8", { fatal: true });
const capabilityByExec = new WeakMap<RawGitExec, Promise<boolean>>();

function decodeObjectId(bytes: Uint8Array): string | null {
  try {
    const value = decoder.decode(bytes).trim();
    return objectId.test(value) ? value : null;
  } catch {
    return null;
  }
}

async function resolveCommit(exec: RawGitExec, expression: string): Promise<string | null> {
  try {
    const result = await exec(["rev-parse", "--verify", expression], {
      objectAccess: "local-only",
    });
    return decodeObjectId(result.stdout);
  } catch {
    return null;
  }
}

async function resolveCanary(exec: RawGitExec, fallbackCanary?: string): Promise<string | null> {
  const head = await resolveCommit(exec, "HEAD^{commit}");
  return head ?? (fallbackCanary === undefined
    ? null
    : resolveCommit(exec, `${fallbackCanary}^{commit}`));
}

async function probeMergeTreeWriteTree(exec: RawGitExec, fallbackCanary?: string): Promise<boolean> {
  const canary = await resolveCanary(exec, fallbackCanary);
  if (canary === null) {
    capabilityByExec.delete(exec);
    return false;
  }
  try {
    const results = await Promise.all(canaryInvocations(canary).map((args) => exec(args, { objectAccess: "local-only" })));
    return results.every(({ stdout }) => decodeObjectId(stdout) !== null);
  } catch {
    return false;
  }
}

/**
 * Establish whether one Git execution boundary supports the required merge-tree forms.
 *
 * @param exec - Git execution boundary whose capability is cached
 * @param fallbackCanary - Known commit to verify when the checkout HEAD is unusable
 * @returns Whether both required write-tree forms are supported
 */
export function supportsMergeTreeWriteTree(exec: RawGitExec, fallbackCanary?: string): Promise<boolean> {
  const cached = capabilityByExec.get(exec);
  if (cached !== undefined) return cached;
  const pending = probeMergeTreeWriteTree(exec, fallbackCanary);
  capabilityByExec.set(exec, pending);
  return pending;
}
