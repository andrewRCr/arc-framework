/**
 * Read-only landed transform and deferred rename projections for session entry.
 *
 * @module
 */

import { quoteShellArgument } from "../release/commit-message-retry.js";
import { digestBytes, type CanonicalDigest } from "../kernel/index.js";
import type { Store } from "../store/contract.js";
import { runStoreRetirementSweep } from "./store-retirement-sweep.js";
import type { SessionAction } from "./actions.js";
import type { WorktreeMarkerReadResult } from "../git/worktree-marker.js";
import { checkWorktreeRemoval, type ProjectionRemovalSlots, type RemovalCheck } from "../git/worktree-removal.js";
import type {
  RegisteredWorktree,
} from "../git/worktree-roster.js";
import type { GitExec } from "../git/exec.js";
import {
  classifyRenameMoveCheckout,
  describeRenameMoveCheckout,
  type RenameMoveCheckoutState,
} from "../work-unit/rename-move-checkout.js";
import { readRefTip } from "../git/ref-tree.js";
import type { ProtectionMode } from "../git/write-context.js";
import {
  projectSuccessorReadiness,
  type RetirementLifecycleResult,
} from "../work-unit/retirement-lifecycle-result.js";
import type {
  TeardownAuthorizationDecision,
  TeardownAuthorizationRequest,
} from "../work-unit/retirement-authority.js";
import {
  createTeardownRetirementAuthority,
  createTeardownRetirementAuthorityStrict,
  type TeardownBlobReader,
} from "../work-unit/teardown-retirement-driver.js";
import { resolveParkProofTarget, type ParkProofTarget } from "../work-unit/park-retirement-proof.js";
import {
  projectCleanupRemoteEvidence,
  type CleanupBaseEvidence,
  type CleanupRemoteEvidence,
} from "./cleanup-remote-evidence.js";

/** Structured outside-worktree action for one validated deferred rename move. */
export interface RenameMoveRemedy {
  argv: readonly ["git", "worktree", "move", "-f", "-f", string, string];
  text: string;
}

/** The settlement that records a completed checkout move. */
export interface RenameMoveReplay {
  argv: readonly ["arc", "rename", string, string] | readonly ["arc", "rename", string, string, "--settle-move", CanonicalDigest];
  text: string;
}

/** Validated path-lag projection surfaced by the session-entry sweep. */
interface RenameMoveFacts {
  oldSlug: string;
  newSlug: string;
  branch: string | null;
  head: string;
  from: string;
  to: string;
}

/** A pending rename move: the Git move then the settlement, only the settlement once the checkout already moved, or,
 * while the checkout no longer holds the recorded branch or commit, the repair with no action. */
export type RenameMoveResidue = RenameMoveFacts & ({ remedy: RenameMoveRemedy; actions: [RenameMoveRemedy, RenameMoveReplay] }
  | { remedy: RenameMoveReplay; actions: [RenameMoveReplay] } | { remedy: { text: string }; actions: [] });

/** Ordinary CLI action offered for one structurally proven landed retirement. */
export interface RetirementTeardownRemedy {
  argv: readonly ["arc", "teardown", string];
  text: string;
}

/** Landed branch residue, either actionable or preserved as blocked evidence. */
export type LandedRetirementResidue =
  | {
      status: "actionable";
      worktreePath: string;
      lifecycle: RetirementLifecycleResult;
      teardown: RetirementTeardownRemedy;
      actions?: SessionAction[];
    }
  | {
      status: "blocked";
      worktreePath: string;
      subject: { slug: string; branch: string };
      reason: string;
      repair?: string;
      actions?: SessionAction[];
    };

export type LandedRetirementSweepResult = CleanupRemoteEvidence & {
  retirements: LandedRetirementResidue[];
  warnings: string[];
};

export interface RunLandedRetirementSweepOptions {
  store?: Store;
  projectId?: () => Promise<string>;
  topology: readonly RegisteredWorktree[];
  markers: ReadonlyMap<string, WorktreeMarkerReadResult>;
  baseBranch: string;
  protection: ProtectionMode;
  exec: GitExec;
  readBlob: TeardownBlobReader;
  remote?: string;
  /** Supplied advertised-base prerequisites from session composition. */
  baseEvidence?: CleanupBaseEvidence;
  /** Compatibility acquisition seam for callers outside session composition. */
  fetchBase?: () => Promise<boolean>;
  authorize?: (request: TeardownAuthorizationRequest) => Promise<TeardownAuthorizationDecision>;
  /** Read-only removal observation seam. */
  checkRemoval?: (worktreePath: string) => Promise<RemovalCheck>;
  /** Projection policy for default removal observations. */
  projectionRemovalSlots?: ProjectionRemovalSlots;
}

/**
 * Validate one pending rename marker against the complete live registration.
 *
 * @param worktree - Registered worktree whose marker was read
 * @param marker - Validated marker read result
 * @param topology - Complete registered topology used to reject ambiguity and occupied targets
 * @param storeBacked - Whether rename selects work units by their store identity
 * @param checkout - How the checkout compares with the recorded branch or commit; without it, a detached checkout
 * holds its move only at the recorded commit
 * @returns An exact outside-worktree remedy, only the settlement when the checkout already moved, only the repair while
 * the checkout no longer holds the recorded branch or commit, or `null` when the marker or registration is stale
 */
export function projectRenameMoveRemedy(
  worktree: RegisteredWorktree,
  marker: WorktreeMarkerReadResult & { bytes?: Buffer },
  topology: readonly RegisteredWorktree[],
  storeBacked = false,
  checkout?: RenameMoveCheckoutState,
): RenameMoveResidue | null {
  if (marker.kind !== "present") return null;
  const pending = marker.marker.renameMovePending;
  if (pending === undefined) return null;
  if (
    marker.marker.createdFor?.kind !== "work-unit"
    || marker.marker.createdFor.name !== pending.newSlug
    || marker.marker.wuName !== pending.newSlug
  ) {
    return null;
  }
  const position = movePosition(worktree, pending, topology);
  if (position === null) return null;
  const moved = position === "destination";
  const repair = checkoutRepair(pending, worktree, checkout);
  if (repair !== null) return repair;
  const branchRegistrations = topology.filter((entry) => pending.branch === null ? entry.path === worktree.path : entry.branch === pending.branch);
  if (
    branchRegistrations.length !== 1
    || (!moved && topology.some((entry) => entry.path === pending.to))
  ) {
    return null;
  }
  const operand = storeBacked ? marker.marker.createdFor.uid : pending.oldSlug;
  if (operand === undefined || (storeBacked && marker.bytes === undefined)) return null;
  if (moved) {
    const settle = renameMoveReplay(operand, pending.newSlug, storeBacked ? marker.bytes : undefined);
    return { ...pending, remedy: { argv: settle.argv, text: `The checkout already moved; run ${settle.text} in ${quoteShellArgument(pending.to)} to settle the move.` },
      actions: [settle] };
  }
  const move: RenameMoveRemedy = {
    argv: ["git", "worktree", "move", "-f", "-f", pending.from, pending.to],
    text: `git worktree move -f -f ${quoteShellArgument(pending.from)} ${quoteShellArgument(pending.to)}`,
  };
  const replay = renameMoveReplay(operand, pending.newSlug, storeBacked ? marker.bytes : undefined);
  const remedy = { argv: move.argv, text: `Run ${move.text} from outside the checkout, then run ${replay.text} in ${quoteShellArgument(pending.to)} to settle the move.` };
  return { ...pending, remedy, actions: [move, replay] };
}

/** A session that ended after the Git move leaves the marker pending at the destination; only its settlement remains. */
function movePosition(worktree: RegisteredWorktree, pending: RenameMoveFacts,
  topology: readonly RegisteredWorktree[]): "source" | "destination" | null {
  if (worktree.path === pending.to && !topology.some((entry) => entry.path === pending.from)) return "destination";
  return worktree.path === pending.from ? "source" : null;
}

/** While the checkout no longer holds the recorded branch or commit, the move is listed with its repair and no action. */
function checkoutRepair(pending: RenameMoveFacts, worktree: RegisteredWorktree,
  checkout: RenameMoveCheckoutState | undefined): RenameMoveResidue | null {
  const state = checkout ?? classifyRenameMoveCheckout(pending, worktree);
  if (state.kind === "holds") return null;
  const condition = describeRenameMoveCheckout(pending, state, worktree.path);
  return { ...pending, remedy: { text: `${condition.charAt(0).toUpperCase()}${condition.slice(1)}.` }, actions: [] };
}

function renameMoveReplay(operand: string, target: string, bytes?: Buffer): RenameMoveReplay {
  const text = `arc rename ${quoteShellArgument(operand)} ${quoteShellArgument(target)}`;
  if (bytes === undefined) return { argv: ["arc", "rename", operand, target], text };
  const generation = digestBytes(bytes);
  return { argv: ["arc", "rename", operand, target, "--settle-move", generation],
    text: `${text} --settle-move ${generation}` };
}

/**
 * Discover still-branched retired worktrees from protection-aware base evidence.
 *
 * @param options - Registered topology, marker facts, and authority adapters
 * @returns Actionable and blocked retirement residue plus degraded-read warnings
 */
export async function runLandedRetirementSweep(
  options: RunLandedRetirementSweepOptions,
): Promise<LandedRetirementSweepResult> {
  if (options.store?.capabilities.stateOffBranch) return runStoreRetirementSweep({ ...options, store: options.store });
  const projectedEvidence = projectCleanupRemoteEvidence(options.baseBranch, options.baseEvidence);
  const candidates = options.topology.filter((entry) => {
    if (entry.detached || entry.branch === null) return false;
    const marker = options.markers.get(entry.path);
    return marker?.kind === "present"
      && marker.marker.spawnedByArc
      && marker.marker.createdFor?.kind === "work-unit"
      && marker.marker.wuName === marker.marker.createdFor.name
      && marker.marker.husk === undefined
      && marker.marker.renameMovePending === undefined;
  });
  if (candidates.length === 0) return { ...projectedEvidence, retirements: [], warnings: [] };

  const remote = options.remote ?? "origin";
  const baseRef = options.protection === "full" ? `${remote}/${options.baseBranch}` : options.baseBranch;
  let authorityExec = options.exec;
  let proofTarget: ParkProofTarget;
  if (options.baseEvidence !== undefined) {
    const baseEvidence = options.baseEvidence;
    if (!baseEvidence.remoteSyncEnabled || baseEvidence.snapshot.kind === "unreachable") {
      return blockedRetirements(projectedEvidence, candidates, options.markers);
    }
    const baseOid = baseEvidence.snapshot.tips[options.baseBranch];
    if (baseOid === undefined) {
      return blockedRetirements(projectedEvidence, candidates, options.markers);
    }
    if (baseEvidence.objectAvailability.kind !== "complete") {
      throw new Error("Advertised retirement object availability could not be inspected.");
    }
    const baseCommitIsLocal = baseEvidence.objectAvailability.commits[baseOid];
    if (baseCommitIsLocal === false) {
      return blockedRetirements(projectedEvidence, candidates, options.markers);
    }
    if (baseCommitIsLocal === undefined) {
      throw new Error("The advertised base commit has no local availability fact.");
    }
    if (baseEvidence.history.kind === "shallow") {
      return blockedRetirements(projectedEvidence, candidates, options.markers);
    }
    if (baseEvidence.history.kind !== "complete") {
      throw new Error("Local retirement history completeness could not be inspected.");
    }
    authorityExec = (command, args, execOptions) => options.exec(command, args, {
      ...execOptions,
      objectAccess: "local-only",
    });
    proofTarget = { ref: baseOid, head: baseOid };
  } else {
    try {
      proofTarget = await resolveParkProofTarget({
        refreshRemoteBase: async (remoteName, baseBranch) => {
          const fetched = options.fetchBase === undefined
            ? await fetchAuthorityBase(options.exec, remoteName, baseBranch)
            : await options.fetchBase();
          if (!fetched) throw new Error("remote base refresh failed");
          const head = await readRefTip(options.exec, `${remoteName}/${baseBranch}`);
          if (head === null) throw new Error("remote base read failed");
          return head;
        },
        readLocalBase: async (baseBranch) => {
          const head = await readRefTip(options.exec, baseBranch);
          if (head === null) throw new Error("local base read failed");
          return head;
        },
      }, {
        protection: options.protection,
        remote,
        baseBranch: options.baseBranch,
      });
    } catch {
      return {
        ...projectedEvidence,
        retirements: [],
        warnings: [`Could not resolve lifecycle authority ref \`${baseRef}\`; retirement cleanup remains manual.`],
      };
    }
  }

  const authority = options.authorize === undefined
    ? (options.baseEvidence === undefined
        ? createTeardownRetirementAuthority(authorityExec, proofTarget, options.readBlob)
        : createTeardownRetirementAuthorityStrict(authorityExec, proofTarget, options.readBlob)
      ).authorize
    : options.authorize;
  const checkRemoval = options.checkRemoval
    ?? ((checkoutPath: string) => checkWorktreeRemoval({ exec: options.exec, checkoutPath,
      disposition: "remove", check: options.projectionRemovalSlots?.check }));
  const projected = await Promise.all(candidates.map(async (
    candidate,
  ): Promise<LandedRetirementResidue | null> => {
    const marker = options.markers.get(candidate.path);
    if (marker?.kind !== "present" || marker.marker.createdFor?.kind !== "work-unit") return null;
    const slug = marker.marker.createdFor.name;
    if (candidate.branch === null) return null;
    const decision = await authority({
      subject: { kind: "work-unit", name: slug },
      branch: candidate.branch,
      head: candidate.head,
      remote,
      requestedMode: "abandoned",
    });
    if (decision.status !== "authorized") {
      if (decision.reason !== "evidence-missing" && decision.reason !== "unsupported-transition") {
        return {
          status: "blocked",
          worktreePath: candidate.path,
          subject: { slug, branch: candidate.branch },
          reason: decision.reason,
        };
      }
      return null;
    }
    const evidence = decision.evidence;
    if (evidence.kind !== "git-transition" || evidence.transition !== "abandon") return null;
    const removalCheck = await checkRemoval(candidate.path);
    if (removalCheck.kind === "missing") return null;
    if (removalCheck.kind === "refused") {
      return {
        status: "blocked",
        worktreePath: candidate.path,
        subject: { slug, branch: candidate.branch },
        reason: removalCheck.reason === "dirty" || removalCheck.reason === "persist-would-refuse"
          ? "uncommitted" : removalCheck.reason,
      };
    }
    const pending = { status: "pending" } as const;
    return {
      status: "actionable",
      worktreePath: candidate.path,
      lifecycle: {
        subject: { slug, branch: candidate.branch },
        transition: "abandon",
        cleanup: {
          branch: pending,
          worktree: pending,
          userWorkspace: pending,
        },
        successorReadiness: projectSuccessorReadiness([], true),
      },
      teardown: {
        argv: ["arc", "teardown", slug],
        text: `arc teardown ${slug}`,
      },
      actions: [{ text: `arc teardown ${slug}`, argv: ["arc", "teardown", slug] }],
    };
  }));
  const retirements = projected.filter((entry): entry is LandedRetirementResidue => entry !== null);
  return { ...projectedEvidence, retirements, warnings: [] };
}

function blockedRetirements(
  evidence: CleanupRemoteEvidence,
  candidates: readonly RegisteredWorktree[],
  markers: ReadonlyMap<string, WorktreeMarkerReadResult>,
): LandedRetirementSweepResult {
  return {
    ...evidence,
    retirements: candidates.flatMap((candidate): LandedRetirementResidue[] => {
      const marker = markers.get(candidate.path);
      return candidate.branch !== null
        && marker?.kind === "present"
        && marker.marker.createdFor?.kind === "work-unit"
        ? [{
            status: "blocked",
            worktreePath: candidate.path,
            subject: { slug: marker.marker.createdFor.name, branch: candidate.branch },
            reason: "evidence-unavailable",
          }]
        : [];
    }),
    warnings: [],
  };
}

async function fetchAuthorityBase(exec: GitExec, remote: string, baseBranch: string): Promise<boolean> {
  try {
    await exec("git", ["fetch", remote, baseBranch]);
    return true;
  } catch {
    return false;
  }
}
