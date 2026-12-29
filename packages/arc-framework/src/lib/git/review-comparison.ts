/** compare the last reviewed change with what the current head would land */

import { classifyPathTreatment, type PathTreatmentContext } from "../evidence-applicability/path-treatment.js";
import { resolveSoleMergeBase } from "./base-overlap.js";
import type { GitExec, RawGitExec } from "./exec.js";
import { readHistoryCompleteness } from "./history-completeness.js";
import { readMergeTreeComposition } from "./merge-tree.js";
import { gitHelpLacksMergeTreeWriteTree, readMergeTreeWriteTreeCapability } from "./merge-tree-capability.js";
import { readObjectAvailability } from "./object-availability.js";
import { isGitObjectId } from "./object-id.js";
import { createExecaGitExec, createExecaRawGitExec } from "./process-executor.js";

/** the exact commits a concluded read or accepted stop described */
export interface ReviewStartingPoint {
  readonly diffBaseSha: string;
  readonly headSha: string;
}

/** inputs for a fresh comparison against one observed base tip */
export interface ReviewComparisonOptions {
  readonly startingPoint: ReviewStartingPoint;
  readonly baseTipSha: string;
  readonly currentHeadSha: string;
  readonly observedMergeBase?: { readonly baseTipSha: string; readonly headSha: string };
  readonly cwd: string;
  /** the owning work unit and its projected paths, when the caller has them */
  readonly treatmentContext?: PathTreatmentContext;
  /** caller confirmation that an unavailable commit of this starting point cannot be recovered */
  readonly confirmedLostStartingPoint?: true;
  readonly exec?: GitExec;
  readonly rawExec?: RawGitExec;
}

/** the trees and heads a fresh read must cover */
export interface ReviewReadDetails {
  readonly trees: readonly [reapplied: string, wouldLand: string];
  readonly conflictedPaths: readonly string[];
  readonly startingHeadSha: string;
  readonly currentHeadSha: string;
}

type RefusalReason = "unverified-endpoints" | "base-unrelated" | "ambiguous-merge-base" | "git-failure"
  | "merge-tree-write-tree-unsupported" | "incomplete-history" | "starting-point-lost";

interface ComparisonRefusal {
  readonly kind: "could-not-run";
  readonly reason: RefusalReason;
  readonly detail: string;
  readonly recovery: { readonly kind: "retry" | "repair" | "new-starting-point"; readonly remedy: string };
}

/** the evidence and next action from comparing the two would-land trees */
export type ReviewComparisonVerdict =
  | { readonly kind: "carries" }
  | (ReviewReadDetails & { readonly kind: "difference" })
  | (ReviewReadDetails & { readonly kind: "conflicted-reapplication" })
  | { readonly kind: "reconcile-first"; readonly detail: string; readonly remedy: string }
  | ComparisonRefusal;

function retry(detail: string): ComparisonRefusal {
  return { kind: "could-not-run", reason: "git-failure", detail, recovery: { kind: "retry", remedy: "Retry the comparison." } };
}

function repair(reason: RefusalReason, detail: string, remedy: string): ComparisonRefusal {
  return { kind: "could-not-run", reason, detail, recovery: { kind: "repair", remedy } };
}

function unsupportedGit(): ComparisonRefusal {
  return repair("merge-tree-write-tree-unsupported", "Git merge-tree write-tree capability is unavailable.",
    "Upgrade Git to a version supporting merge-tree --write-tree and --merge-base, then retry.");
}

function lostStartingPoint(detail: string): ComparisonRefusal {
  return {
    kind: "could-not-run",
    reason: "starting-point-lost",
    detail,
    recovery: { kind: "new-starting-point", remedy: "Open a new look or ask for an accepted stop at the current head." },
  };
}

async function verifyHistory(exec: GitExec): Promise<ComparisonRefusal | null> {
  const history = await readHistoryCompleteness({ exec });
  if (history.kind === "complete") return null;
  if (history.kind === "shallow") {
    return repair("incomplete-history", "The local repository is shallow.",
      "Fetch the complete history with git fetch --unshallow, then retry.");
  }
  // older Git may reject the history probe's local-only option before any graph check can run
  if (await gitHelpLacksMergeTreeWriteTree(exec)) return unsupportedGit();
  return retry("Git could not establish whether the local history is complete.");
}

async function verifyEndpoints(options: ReviewComparisonOptions, exec: GitExec): Promise<ComparisonRefusal | null> {
  const endpoints = [
    { label: "recorded diff base", sha: options.startingPoint.diffBaseSha },
    { label: "reviewed head", sha: options.startingPoint.headSha },
    { label: "observed base tip", sha: options.baseTipSha },
    { label: "current head", sha: options.currentHeadSha },
  ];
  const invalid = endpoints.find(({ sha }) => !isGitObjectId(sha));
  if (invalid !== undefined) {
    return repair("unverified-endpoints", `The ${invalid.label} must be an exact commit ID.`,
      "Observe the base tip and head again, verify the recorded pair, then retry with exact commit IDs.");
  }
  const availability = await readObjectAvailability({
    execInput: async (args, input, controls) => (await exec("git", args, { ...controls, input })).stdout,
    oids: endpoints.map(({ sha }) => sha),
  });
  if (availability.kind === "unavailable") return retry("Git could not verify the comparison commits.");
  const missing = endpoints.filter(({ sha }) => availability.commits[sha] !== true);
  if (missing.length === 0) return null;
  if (options.confirmedLostStartingPoint
    && missing.some(({ sha }) => sha === options.startingPoint.diffBaseSha || sha === options.startingPoint.headSha)) {
    return lostStartingPoint(`The recorded starting point (${options.startingPoint.diffBaseSha}, ${options.startingPoint.headSha}) cannot be recovered.`);
  }
  return repair("unverified-endpoints",
    `Git could not verify these local commits: ${missing.map(({ label, sha }) => `${label} ${sha}`).join(", ")}.`,
    "Fetch the missing commits or refresh the observed base tip and current head, then retry.");
}

async function verifyMergeBase(options: ReviewComparisonOptions, exec: GitExec): Promise<ComparisonRefusal | null> {
  const prior = options.observedMergeBase;
  if (prior?.baseTipSha === options.baseTipSha && prior.headSha === options.currentHeadSha) return null;
  const base = await resolveSoleMergeBase({
    exec: (cmd, args, controls) => exec(cmd, args, { ...controls, objectAccess: "local-only" }),
    leftRevision: options.baseTipSha,
    rightRevision: options.currentHeadSha,
  });
  switch (base.status) {
    case "resolved":
      return null;
    case "unrelated":
      return repair("base-unrelated", base.detail,
        `Confirm the branch's base, then give the histories a common ancestor with git merge --allow-unrelated-histories ${options.baseTipSha} and retry.`);
    case "ambiguous":
      return repair("ambiguous-merge-base", base.detail,
        `Run git merge ${options.baseTipSha}, resolve any conflicts, then retry.`);
    case "unavailable":
      return retry(base.detail);
  }
}

/** derive a verdict from the supplied commits and local Git */
export async function compareReviewToHead(options: ReviewComparisonOptions): Promise<ReviewComparisonVerdict> {
  const git = options.exec ?? createExecaGitExec();
  const exec: GitExec = (cmd, args, controls) => git(cmd, args, { ...controls, cwd: options.cwd });
  const history = await verifyHistory(exec);
  if (history !== null) return history;
  const endpoints = await verifyEndpoints(options, exec);
  if (endpoints !== null) return endpoints;
  const mergeBase = await verifyMergeBase(options, exec);
  if (mergeBase !== null) return mergeBase;
  const capability = await readMergeTreeWriteTreeCapability(exec, options.baseTipSha);
  if (capability === "unsupported") return unsupportedGit();
  if (capability === "unavailable") return retry("Git could not verify its merge-tree write-tree capability.");

  const rawGit = options.rawExec ?? createExecaRawGitExec(options.cwd);
  const rawExec: RawGitExec = (args, controls) => rawGit(args, { ...controls, cwd: options.cwd });
  return compareCompositions(options, rawExec, exec);
}

async function compareCompositions(
  options: ReviewComparisonOptions,
  rawExec: RawGitExec,
  exec: GitExec,
): Promise<ReviewComparisonVerdict> {
  const { baseTipSha, currentHeadSha, startingPoint } = options;
  const current = await readMergeTreeComposition({
    exec: rawExec, left: baseTipSha, right: currentHeadSha, writeTreeCapability: "supported",
  });
  if (current.state === "conflict") {
    return {
      kind: "reconcile-first",
      detail: "The current head conflicts with the observed base tip.",
      remedy: `Run git merge ${baseTipSha}, resolve the conflicts, then retry.`,
    };
  }
  if (current.state === "unavailable") return retry(`Could not compose the current head. ${current.detail}`);
  const reapplied = await readMergeTreeComposition({
    exec: rawExec, left: baseTipSha, right: startingPoint.headSha, mergeBase: startingPoint.diffBaseSha,
    writeTreeCapability: "supported",
  });
  if (reapplied.state === "unavailable") return retry(`Could not re-apply the reviewed change. ${reapplied.detail}`);
  const trees = [reapplied.tree, current.tree] as const;
  if (reapplied.state === "clean") {
    if (reapplied.tree === current.tree) return { kind: "carries" };
    const carry = await carryExemptDifference(exec, rawExec, trees, options.treatmentContext);
    if (carry !== null) return carry;
  }
  return {
    kind: reapplied.state === "conflict" ? "conflicted-reapplication" : "difference",
    trees,
    conflictedPaths: reapplied.state === "conflict" ? reapplied.paths : [],
    startingHeadSha: startingPoint.headSha,
    currentHeadSha,
  };
}

async function carryExemptDifference(
  exec: GitExec,
  rawExec: RawGitExec,
  trees: ReviewReadDetails["trees"],
  context: PathTreatmentContext | undefined,
): Promise<Extract<ReviewComparisonVerdict, { kind: "carries" | "could-not-run" }> | null> {
  const args = [
    "diff", "--name-only", "-z", "--no-renames", "--no-relative", "--no-ext-diff",
    "--ignore-submodules=none", ...trees, "--",
  ];
  try {
    const { stdout } = await exec("git", args, { objectAccess: "local-only", preserveOutput: true });
    // re-read the bytes when a literal replacement character could be mistaken for invalid UTF-8
    const listing = stdout.includes("\ufffd") ? await readExactPathListing(rawExec, args) : stdout;
    const paths = parseChangedTreePaths(listing);
    if (paths === null) return retry("Git returned a malformed path listing for the review trees.");
    return paths.every((path) => classifyPathTreatment(path, context) !== "reviewable")
      ? { kind: "carries" }
      : null;
  } catch {
    return retry("Could not list or classify the changed paths between the review trees.");
  }
}

async function readExactPathListing(exec: RawGitExec, args: string[]): Promise<string | null> {
  const { stdout } = await exec(args, { objectAccess: "local-only" });
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(stdout);
  } catch {
    return null;
  }
}

function parseChangedTreePaths(stdout: string | null): string[] | null {
  if (stdout === null || !stdout.endsWith("\0")) return null;
  const paths = stdout.slice(0, -1).split("\0");
  const invalid = paths.some((path) => path.split("/").some((part) => part === "" || part === "." || part === ".."));
  return invalid ? null : paths;
}
