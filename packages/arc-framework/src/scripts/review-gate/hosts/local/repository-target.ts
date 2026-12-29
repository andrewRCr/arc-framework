/** Canonical local Git target derivation for review preparation. */

import { boundedGitInvocation, gitConfigGet, type GitExec } from "../../../../lib/git/exec.js";
import { DEFAULT_NETWORK_TIMEOUT_MS } from "../../../../lib/git/remote-ref-reader.js";
import { resolveSoleMergeBase } from "../../../../lib/git/base-overlap.js";
import { isGitObjectId } from "../../../../lib/git/object-id.js";
import { resolveReviewMergeBase } from "../../../../lib/git/review-merge-base.js";
import type { DeliveryMemberBinding } from "../../core/delivery-member-lookup.js";
import { createReviewTarget } from "../../core/gate-contract-v2.js";
import {
  ReviewTargetSchema,
  type ReviewTarget,
} from "../../core/gate-contract-v2-schema.js";
import {
  ReviewTargetCoordinatesSchema,
  type ReviewTargetCoordinates,
} from "../../core/review-target-coordinates.js";

export type LocalTargetInvalidReason =
  | "ambiguous-merge-base"
  | "dirty-worktree"
  | "invalid-base"
  | "merge-base-unavailable"
  | "no-merge-base"
  | "non-commit-head"
  | "unborn-repository"
  | "unresolved-base"
  | "unavailable-base-tip";

/** Stable invalid-input failure emitted while deriving trusted local Git facts. */
export class LocalTargetDerivationError extends Error {
  readonly code = "invalid-input" as const;

  /**
   * @param reason - The stable precondition the boundary reports and routes on.
   * @param detail - Where the precondition was observed, when the reason alone does not locate it.
   */
  constructor(public readonly reason: LocalTargetInvalidReason, detail: string = reason) {
    super(detail);
    this.name = "LocalTargetDerivationError";
  }
}

/** The two commits delivery recorded for one member: its own head and its predecessor's. */
export interface DeliveryMemberCoordinates {
  headSha: string;
  diffBaseSha: string;
}

export interface LocalTargetDerivationInput {
  exec: GitExec;
  cwd: string;
  baseRef: string;
  repositoryId: string;
  observedBaseTipSha?: string;
  readObservedBaseTip?: () => Promise<string>;
  /** Supplied together or not at all; their presence selects the `delivery-member` kind. */
  memberCoordinates?: DeliveryMemberCoordinates;
}

interface DerivedCoordinates {
  diffBaseSha: string;
  diffBaseTree: string;
  headSha: string;
  headTree: string;
}

export type LocalTargetConfirmation =
  | { state: "current"; target: ReviewTarget }
  | {
      state: "stale-target";
      attemptedTarget: ReviewTarget;
      currentTarget: ReviewTarget;
    };

export type LocalCorrectionTargetConfirmation =
  | { state: "current"; target: ReviewTarget; dirtyPaths: readonly string[] }
  | { state: "stale-head"; attemptedTarget: ReviewTarget; currentHeadSha: string }
  | { state: "unexpected-dirty-paths"; target: ReviewTarget; unexpectedPaths: readonly string[] };

interface GitBoundary {
  exec: GitExec;
  cwd: string;
}

function repositoryGit(input: GitBoundary): GitExec {
  return (command, args, options) => input.exec(command, args, { ...options, cwd: input.cwd });
}

/** retain the first base-tip observation for one operation */
export function bindReviewBaseTip(read: () => Promise<string>): () => Promise<string> {
  let tip: Promise<string> | undefined;
  return () => tip ??= read();
}

/** the remote the base branch tracks, which its reviews are compared against */
async function reviewBaseRemote(exec: GitExec, baseRef: string): Promise<string> {
  const remote = await gitConfigGet(exec, `branch.${baseRef}.remote`) ?? "origin";
  if (remote === "" || remote === ".") throw new Error("The base must track a Git remote.");
  return remote;
}

/**
 * read the base tip the remote holds now, for a command that publishes. the first read fetches the base branch, so a
 * landing made elsewhere counts, and later reads take the fetched ref again. a failed fetch leaves the tip unavailable
 * instead of answering from the last fetch.
 */
export function observeReviewBaseTip(input: GitBoundary & { baseRef: string }): () => Promise<string> {
  let fetched: Promise<void> | undefined;
  return async () => {
    await (fetched ??= fetchReviewBase(input));
    return readLocalReviewBaseTip(input);
  };
}

async function fetchReviewBase(input: GitBoundary & { baseRef: string }): Promise<void> {
  const { baseRef } = input;
  const exec = repositoryGit(input);
  try {
    const remote = await reviewBaseRemote(exec, baseRef);
    const fetched = await boundedGitInvocation(exec, ["fetch", "--no-tags", remote,
      `+refs/heads/${baseRef}:refs/remotes/${remote}/${baseRef}`], DEFAULT_NETWORK_TIMEOUT_MS);
    if (fetched.outcome === "ok") return;
  } catch {
    // report the same retry route for an untracked base and a failed fetch
  }
  throw new LocalTargetDerivationError("unavailable-base-tip",
    `Could not fetch ${baseRef} from its remote. Check the connection and the base branch's remote configuration, and retry.`);
}

/** pin the configured remote's base commit from the local tracking ref */
export async function readLocalReviewBaseTip(input: GitBoundary & { baseRef: string }): Promise<string> {
  const exec = repositoryGit(input);
  let ref = `the remote-tracking ref for ${input.baseRef}`;
  try {
    const remote = await reviewBaseRemote(exec, input.baseRef);
    ref = `refs/remotes/${remote}/${input.baseRef}`;
    const tip = (await exec("git", ["rev-parse", "--verify", `${ref}^{commit}`], { objectAccess: "local-only" })).stdout.trim();
    if (isGitObjectId(tip)) return tip;
  } catch {
    // report the same retry route for a missing ref, missing commit or failed read
  }
  throw new LocalTargetDerivationError("unavailable-base-tip",
    `Could not read ${ref} as a local commit. Check the base branch's remote configuration, fetch its base branch, and retry.`);
}

/** resolve the review diff base against an exact tip already observed by the caller */
export async function resolveObservedReviewDiffBase(input: GitBoundary & {
  headSha: string;
  baseTipSha: string;
}): Promise<string> {
  const base = await resolveReviewMergeBase(repositoryGit(input), input.baseTipSha, input.headSha);
  switch (base.status) {
    case "resolved": return base.mergeBase;
    case "ambiguous":
      throw new LocalTargetDerivationError("ambiguous-merge-base", `${base.detail} Reconcile the base into the branch and retry.`);
    case "unrelated":
      throw new LocalTargetDerivationError("no-merge-base", `${base.detail} Confirm the branch's configured base and retry.`);
    case "incomplete-history":
    case "unavailable":
    case "unverified-endpoints":
      throw new LocalTargetDerivationError("merge-base-unavailable", `${base.detail} Fetch the complete base and head history and retry.`);
  }
}

async function readGit(
  input: GitBoundary,
  args: string[],
  reason: LocalTargetInvalidReason,
  options: { preserveStdout?: boolean } = {},
): Promise<string> {
  try {
    const stdout = (await input.exec("git", args, { cwd: input.cwd })).stdout;
    return options.preserveStdout === true ? stdout : stdout.trim();
  } catch {
    throw new LocalTargetDerivationError(reason);
  }
}

async function resolveObject(
  input: GitBoundary,
  revision: string,
  reason: LocalTargetInvalidReason,
): Promise<{ oid: string; type: string }> {
  const oid = await readGit(input, ["rev-parse", "--verify", revision], reason);
  const type = await readGit(input, ["cat-file", "-t", oid], reason);
  return { oid, type };
}

/** Derive the change set from the checkout: its HEAD, its working tree, and the base's merge base. */
async function deriveFromCheckout(
  input: Omit<LocalTargetDerivationInput, "repositoryId">,
  baseRef: string,
  resolveDiffBase = resolveCheckoutReviewDiffBase,
): Promise<DerivedCoordinates> {
  const head = await resolveObject(input, "HEAD", "unborn-repository");
  if (head.type !== "commit") throw new LocalTargetDerivationError("non-commit-head");

  const status = await readGit(
    input,
    ["status", "--porcelain=v2", "--untracked-files=normal"],
    "dirty-worktree",
  );
  if (status !== "") throw new LocalTargetDerivationError("dirty-worktree");

  const diffBaseSha = await resolveDiffBase({ ...input, baseRef, headSha: head.oid });
  const [diffBaseTree, headTree] = await Promise.all([
    readGit(input, ["rev-parse", `${diffBaseSha}^{tree}`], "no-merge-base"),
    readGit(input, ["rev-parse", `${head.oid}^{tree}`], "non-commit-head"),
  ]);
  return { diffBaseSha, diffBaseTree, headSha: head.oid, headTree };
}

async function resolveCheckoutReviewDiffBase(input: Omit<LocalTargetDerivationInput, "repositoryId"> & { headSha: string }) {
  const baseTipSha = input.observedBaseTipSha ?? await (input.readObservedBaseTip?.() ?? readLocalReviewBaseTip(input));
  return resolveObservedReviewDiffBase({ ...input, baseTipSha });
}

async function resolveHostedCheckoutDiffBase(input: GitBoundary & { baseRef: string; headSha: string }) {
  const base = await resolveObject(input, `refs/heads/${input.baseRef}`, "unresolved-base");
  if (base.type !== "commit") throw new LocalTargetDerivationError("unresolved-base");
  const sole = await resolveSoleMergeBase({ exec: repositoryGit(input), leftRevision: base.oid, rightRevision: input.headSha });
  if (sole.status === "ambiguous") throw new LocalTargetDerivationError("ambiguous-merge-base");
  if (sole.status !== "resolved") throw new LocalTargetDerivationError("no-merge-base");
  return sole.mergeBase;
}

/** resolve the existing hosted checkout route, including an implicit final delivery member */
export async function deriveHostedCheckoutTarget(input: GitBoundary & { baseRef: string; repositoryId: string }): Promise<ReviewTarget> {
  const baseRef = await checkedBaseRef(input);
  const coordinates = await deriveFromCheckout(input, baseRef, resolveHostedCheckoutDiffBase);
  return createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: input.repositoryId, baseRef, ...coordinates });
}

/** Verify that both recorded commits are present and are commits, reusing the derivation reasons. */
async function verifyMemberCommits(
  input: GitBoundary,
  coordinates: DeliveryMemberCoordinates,
): Promise<{ head: string; base: string }> {
  const head = await resolveObject(input, coordinates.headSha, "non-commit-head");
  if (head.type !== "commit") throw new LocalTargetDerivationError("non-commit-head");

  const base = await resolveObject(input, coordinates.diffBaseSha, "unresolved-base");
  if (base.type !== "commit") throw new LocalTargetDerivationError("unresolved-base");

  return { head: head.oid, base: base.oid };
}

/** Resolve the two supplied commits and their trees, reading neither HEAD nor the working tree. */
async function resolveMemberCoordinates(
  input: GitBoundary,
  coordinates: DeliveryMemberCoordinates,
): Promise<DerivedCoordinates> {
  const { head, base } = await verifyMemberCommits(input, coordinates);

  const [diffBaseTree, headTree] = await Promise.all([
    readGit(input, ["rev-parse", `${base}^{tree}`], "unresolved-base"),
    readGit(input, ["rev-parse", `${head}^{tree}`], "non-commit-head"),
  ]);
  return { diffBaseSha: base, diffBaseTree, headSha: head, headTree };
}

/** Derive a canonical target from exact caller-held commits and repository-local identity. */
export async function deriveLocalReviewTargetFromCoordinates(input: {
  exec: GitExec;
  cwd: string;
  repositoryId: string;
  coordinates: ReviewTargetCoordinates;
}): Promise<ReviewTarget> {
  const coordinates = ReviewTargetCoordinatesSchema.parse(input.coordinates);
  const baseRef = coordinates.baseRef.trim();
  await readGit(input, ["check-ref-format", `refs/heads/${baseRef}`], "invalid-base");
  const derived = await resolveMemberCoordinates(input, coordinates);
  return createReviewTarget({
    schemaVersion: 2,
    semanticsVersion: "review-gate/v2",
    kind: coordinates.kind,
    repositoryId: input.repositoryId,
    baseRef,
    ...derived,
  });
}

/** Observe the exact shared endpoint commits once for this step of a stack review. */
export async function readDeliveryReviewTargets(input: GitBoundary & {
  repositoryId: string;
  baseRef: string;
  members: readonly DeliveryMemberCoordinates[];
}): Promise<readonly ReviewTarget[]> {
  const baseRef = input.baseRef.trim();
  await readGit(input, ["check-ref-format", `refs/heads/${baseRef}`], "invalid-base");
  const endpoints = new Map<string, string>();
  for (const member of input.members) {
    for (const [oid, reason] of [[member.headSha, "non-commit-head"], [member.diffBaseSha, "unresolved-base"]] as const) {
      if (endpoints.has(oid)) continue;
      const commit = await resolveObject(input, oid, reason);
      if (commit.type !== "commit") throw new LocalTargetDerivationError(reason);
      endpoints.set(oid, await readGit(input, ["rev-parse", `${commit.oid}^{tree}`], reason));
    }
  }
  return input.members.map(({ headSha, diffBaseSha }) => {
    const headTree = endpoints.get(headSha), diffBaseTree = endpoints.get(diffBaseSha);
    if (headTree === undefined || diffBaseTree === undefined) throw new Error("A delivery review endpoint was not observed.");
    return createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "delivery-member",
      repositoryId: input.repositoryId, baseRef, headSha, diffBaseSha, headTree, diffBaseTree });
  });
}

/**
 * Derives an exact review target from clean repository state, or from supplied member coordinates.
 *
 * Without `memberCoordinates` the target is the checkout's own change set against the base ref's
 * merge base, and a dirty working tree refuses. With them the two recorded commits are the target
 * verbatim: no merge base is computed, the base ref's object is never resolved, and neither HEAD
 * nor the working tree is read — a member is reviewed while its successor is authored on the same
 * checkout. The base ref is written into the target unchanged either way.
 *
 * @param input - Repository-local Git boundary, trusted repository/base facts, and optional
 *   recorded member coordinates.
 * @returns The canonical target and its domain-separated identity.
 */
export async function deriveLocalReviewTarget(
  input: LocalTargetDerivationInput,
): Promise<ReviewTarget> {
  return createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2",
    repositoryId: input.repositoryId, ...await deriveLocalReviewTargetFacts(input) });
}

/** Read exact Git coordinates without minting a repository identity or persisting a target. */
export async function deriveLocalReviewTargetFacts(
  input: Omit<LocalTargetDerivationInput, "repositoryId">,
): Promise<DerivedCoordinates & { baseRef: string; kind: "change-set" | "delivery-member" }> {
  const baseRef = await checkedBaseRef(input);
  const coordinates = input.memberCoordinates;
  const derived = coordinates === undefined
    ? await deriveFromCheckout(input, baseRef) : await resolveMemberCoordinates(input, coordinates);
  return { kind: coordinates === undefined ? "change-set" : "delivery-member", baseRef, ...derived };
}

async function checkedBaseRef(input: GitBoundary & { baseRef: string }): Promise<string> {
  const baseRef = input.baseRef.trim();
  if (baseRef === "") throw new LocalTargetDerivationError("invalid-base");
  await readGit(input, ["check-ref-format", `refs/heads/${baseRef}`], "invalid-base");
  return baseRef;
}

/**
 * Composes the review target for one resolved delivery member.
 *
 * The member's recorded base is its predecessor's head, which is the diff base for this review —
 * not the merge base of the head and `baseRef`. `baseRef` carries the base the stack lands to;
 * exactness rides the two commits. No member ref reaches derivation, so the plan's ref naming and
 * namespace stay outside this lane entirely.
 *
 * @param input - Repository-local Git boundary, the configured base ref, the composition root's
 *   repository identity, and the resolved member whose coordinates the target pins.
 * @returns The canonical member target and its domain-separated identity.
 */
export async function composeDeliveryMemberTarget(input: {
  exec: GitExec;
  cwd: string;
  baseRef: string;
  repositoryId: string;
  member: Pick<DeliveryMemberBinding, "base" | "head">;
}): Promise<ReviewTarget> {
  return deriveLocalReviewTarget({
    exec: input.exec,
    cwd: input.cwd,
    baseRef: input.baseRef,
    repositoryId: input.repositoryId,
    memberCoordinates: { headSha: input.member.head, diffBaseSha: input.member.base },
  });
}

/**
 * confirm the observed head commit and tree against the admitted target.
 *
 * A `delivery-member` target is verified rather than re-derived: its pinned commits must still
 * resolve, and nothing about the checkout is read. Re-deriving one would produce the control
 * branch's own change set and report every member operation stale. The recorded trees are not
 * re-checked against those commits — they were resolved from exactly these commits when the target
 * was composed, and the operation record is local state this lane already trusts.
 *
 * a stale checkout observation carries the observed head with the admitted diff base. fresh
 * preparation determines its own diff base.
 *
 * @param input - The attempted target plus the same Git boundary used to derive it.
 * @returns The unchanged target or an attempted/current stale pair.
 */
export async function confirmLocalReviewTarget(input: {
  exec: GitExec;
  cwd: string;
  attemptedTarget: ReviewTarget;
  confirmed?: ReviewTarget;
}): Promise<LocalTargetConfirmation> {
  const attemptedTarget = ReviewTargetSchema.parse(input.attemptedTarget);
  if (attemptedTarget.kind === "delivery-member") {
    if (input.confirmed?.targetId === attemptedTarget.targetId) return { state: "current", target: attemptedTarget };
    await verifyMemberCommits(input, {
      headSha: attemptedTarget.headSha,
      diffBaseSha: attemptedTarget.diffBaseSha,
    });
    return { state: "current", target: attemptedTarget };
  }
  const headSha = await readGit(input, ["rev-parse", "--verify", "HEAD"], "unborn-repository");
  const headTree = input.confirmed?.headSha === headSha ? input.confirmed.headTree : await readHeadCommitTree(input, headSha);
  if (headSha === attemptedTarget.headSha && headTree === attemptedTarget.headTree) {
    return { state: "current", target: attemptedTarget };
  }
  const { targetId: admittedId, ...admitted } = attemptedTarget;
  void admittedId;
  return { state: "stale-target", attemptedTarget,
    currentTarget: createReviewTarget({ ...admitted, headSha, headTree }) };
}

async function readHeadCommitTree(input: GitBoundary, headSha: string): Promise<string> {
  const type = await readGit(input, ["cat-file", "-t", headSha], "unborn-repository");
  if (type !== "commit") throw new LocalTargetDerivationError("non-commit-head");
  return readGit(input, ["rev-parse", `${headSha}^{tree}`], "non-commit-head");
}

function parsePorcelainPaths(stdout: string): string[] {
  const records = stdout.split("\0").filter(Boolean);
  const paths: string[] = [];
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (record === undefined || record.length < 4) continue;
    const status = record.slice(0, 2);
    paths.push(record.slice(3));
    if (status.includes("R") || status.includes("C")) {
      const source = records[index + 1];
      if (source === undefined) {
        throw new LocalTargetDerivationError("dirty-worktree", "rename/copy status lacks its source path");
      }
      paths.push(source);
      index += 1;
    }
  }
  return [...new Set(paths)].sort();
}

/**
 * Confirm an unchanged reviewed head while allowing only named uncommitted fix paths.
 *
 * @param input - Git boundary, reviewed target, and authorized dirty path set.
 * @returns Current target evidence or a typed head/dirt refusal.
 */
export async function confirmLocalReviewCorrectionTarget(input: {
  exec: GitExec;
  cwd: string;
  attemptedTarget: ReviewTarget;
  expectedFixPaths: readonly string[];
}): Promise<LocalCorrectionTargetConfirmation> {
  const attemptedTarget = ReviewTargetSchema.parse(input.attemptedTarget);
  const currentHeadSha = await readGit(input, ["rev-parse", "--verify", "HEAD"], "unborn-repository");
  if (currentHeadSha !== attemptedTarget.headSha) {
    return { state: "stale-head", attemptedTarget, currentHeadSha };
  }
  const status = await readGit(
    input,
    ["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    "dirty-worktree",
    { preserveStdout: true },
  );
  const dirtyPaths = parsePorcelainPaths(status);
  const expected = new Set(input.expectedFixPaths);
  const unexpectedPaths = dirtyPaths.filter((path) => !expected.has(path));
  return unexpectedPaths.length === 0
    ? { state: "current", target: attemptedTarget, dirtyPaths }
    : { state: "unexpected-dirty-paths", target: attemptedTarget, unexpectedPaths };
}
