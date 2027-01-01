/** production ports for exact ordinary-v3 Errand completion */
import { writeDebugErrorStack } from "../errors.js";
import { describeErrandBranchOccupant, findErrandBranchOccupant } from "./branch-occupancy.js";
import type { StoreRecord } from "../store/read.js";
import type { OwnerIdentity } from "../store/identity.js";
import { cleanTerminalErrandReview, type ErrandTerminalReviewOptions } from "./terminal-review.js";
import { readRuntimeErrand, transitionRuntimeErrand, type ErrandRuntimeStorageOptions } from "../store/errand-runtime-transactions.js";

import { retireRun, type ErrandEnd, type RetiredRun, type RunEndNews } from "../autonomy/run-end.js";
import type { RawGitExec } from "../git/exec.js";
import { readCloseLandingCommit } from "./close-store-landing.js";
import { guardCloseSubjectBranch } from "./close-subject-branch.js";
import type { ProjectionRemovalSlots } from "../git/worktree-removal.js";
import type { GitExec, GitExecInput } from "../git/exec.js";
import { scanRegisteredWorktrees } from "../git/worktree-roster.js";
import type { DerivedLocusFrame } from "../locus/derived-reader.js";
import {
  confirmedMergedLifecycle,
  createGhChangeRequestLifecyclePort,
  observeExactChangeRequest,
  resolveChangeRequestLifecycleConfiguration,
  type ChangeRequestLifecycleEvidence,
} from "./change-request-lifecycle.js";
import {
  resolveOptionalCommit,
  tearDownExactBranchGeneration,
} from "./exact-branch-generation.js";
import { pinRemoteBaseHead } from "./identity-claims.js";
import { recoverFinalizedErrandCloseHeadLock } from "./close-head-lock.js";
import {
  closeOrdinaryErrand,
  type CloseAuthorityGuard,
  type CloseInboxResult,
  type CloseLocusSettlementResult,
  type CloseOccupancyResult,
  type CloseOrdinaryErrandDependencies,
  type CloseRefCleanupResult,
  type CloseTarget,
  type CloseTargetResolution,
  type CloseTargetRetentionResult,
} from "./close-locus.js";
import { type OrdinaryErrandTransition, type OrdinaryErrandRecord } from "./identity-transitions.js";
import { authorizeErrandTerminal } from "./terminal-authority.js";
import { createTerminalOccupancyIO, settleTerminalOccupancy, type TerminalOccupancyIO } from "./terminal-occupancy.js";
import { deserializeTransientIdentityRecord, type TransientIdentityRecord } from "./identity-record.js";

export interface CloseOrdinaryErrandRuntimeOptions extends ErrandRuntimeStorageOptions, ErrandTerminalReviewOptions {
  readonly projectionRemovalSlots?: ProjectionRemovalSlots;
  readonly execRaw?: RawGitExec;
  readonly slug: string;
  readonly base: string;
  readonly protection: "full" | "partial";
  readonly identity: string;
  readonly exec: GitExec;
  readonly execInput: GitExecInput;
  readonly readFrame: () => Promise<DerivedLocusFrame>;
  readonly confirmForeignGeneration?: string;
  /**
   * the merged request the caller confirmed itself, taken as the host's truth in place of the close observing the host;
   * a bare close leaves it unset and reads the host
   */
  readonly landed?: ConfirmedCloseLanding;
  readonly onAuthority?: (authority: Awaited<ReturnType<typeof authorizeErrandTerminal>>) => void;
  /** what the close left for a person, apart from the prompt that also carries it */
  readonly onNotice?: (notice: string) => void;
  /** what a person has to hear of the run that ended with the Errand. the prompt leaves it out, so that its caller can fit it in last. */
  readonly onRunEnd?: (news: RunEndNews) => void;
  /** read-only inbox readiness after authority, before checkout or ref cleanup */
  readonly prepareInbox?: (parentCheckoutPath: string | null, primary: StoreRecord | null, primaryCheckoutPath: string) => Promise<
    { kind: "ready" } | Extract<CloseOccupancyResult, { entryRefusal: unknown }> | Extract<CloseInboxResult, { kind: "error" }>
  >;
  readonly removeInbox: (
    record: OrdinaryErrandRecord,
    parentCheckoutPath: string | null,
    settlementCheckoutPath: string | null,
  ) => Promise<CloseInboxResult>;
}

/** authoritative identity read outcome for close dispatch */
type CloseIdentityRuntimeRead =
  | { kind: "ready"; record: TransientIdentityRecord | null }
  | { kind: "refused"; reason: string }
  | { kind: "error"; message: string };

/** finalize an ordinary Errand from identity, completion evidence, and derived checkout authority */
export async function closeOrdinaryErrandAtRuntime(
  options: CloseOrdinaryErrandRuntimeOptions,
): ReturnType<typeof closeOrdinaryErrand> {
  let fallbackCwd: string | null = null;
  const exec: GitExec = (command, args, execOptions) => options.exec(command, args, {
    ...execOptions,
    ...(execOptions?.cwd === undefined && fallbackCwd !== null ? { cwd: fallbackCwd } : {}),
  });
  const execInput: GitExecInput = (args, input, execOptions) => options.execInput(args, input, {
    ...execOptions,
    ...(execOptions?.cwd === undefined && fallbackCwd !== null ? { cwd: fallbackCwd } : {}),
  });
  const runtimeOptions = { ...options, exec };
  const identityIO = { exec, execInput, identity: options.identity };
  let removalNotice: string | undefined;
  let retiredOwner: OwnerIdentity | undefined;
  let lockNotice: string | undefined;
  let run: RetiredRun | undefined;
  const occupancyIO = createTerminalOccupancyIO(exec, { restorePrimaryTo: options.base,
    onRemovalNotice: (text) => { removalNotice = text; } });
  const lifecyclePort = createGhChangeRequestLifecyclePort(exec, undefined, options.store?.capabilities.stateOffBranch);
  const remote = await configuredIdentityRemote(exec);
  const dependencies: CloseOrdinaryErrandDependencies = {
    readIdentity: () => readReconciledCloseIdentity(identityIO, options.slug, remote, options),
    resolveTarget: async (record) => await guardCloseSubjectBranch(runtimeOptions, record)
      ?? (options.landed === undefined ? resolveCloseChangeRequest(runtimeOptions, record)
        : resolveLandedChangeRequest(runtimeOptions, record, options.landed)),
    readLifecycle: async (target) => {
      if (target.kind !== "merged") throw new Error("An unchanged-base close has no change request lifecycle.");
      return options.landed === undefined ? lifecyclePort.read(target.changeRequest, target.changeRequest)
        : confirmedMergedLifecycle(target.changeRequest, options.landed);
    },
    readOccupancy: (target) => readCloseOccupancy(runtimeOptions, target, occupancyIO, (path) => { fallbackCwd = path; }),
    retainTarget: (target) => retainCloseTarget(identityIO, options.base, remote, target, options),
    cleanupRefs: (target, guard) => cleanupOrdinaryErrandRefs(exec, target, guard),
    removeInbox: options.removeInbox,
    retire: async (target, lifecycle) => {
      let transition: OrdinaryErrandTransition;
      if (target.kind === "unchanged-base") {
        transition = {
          kind: "retire",
          previous: target.record,
          reason: "close",
          authorization: "unchanged-base",
        };
      } else {
        if (lifecycle === null) {
          return { kind: "error", message: "Merged Errand close is missing lifecycle evidence." };
        }
        transition = {
          kind: "retire",
          previous: target.record,
          reason: "close",
          changeRequest: target.changeRequest,
          lifecycle,
          ...(target.recordedHeadAncestry === undefined
            ? {}
            : { recordedHeadAncestry: target.recordedHeadAncestry }),
        };
      }
      const landing = await readCloseLandingCommit({ ...options, exec }, target, lifecycle);
      if (landing.kind === "refused") return landing;
      if (options.store?.capabilities.stateOffBranch) run = retireRun(options.store, { end: describeClose(target, lifecycle), checkoutRoot: fallbackCwd,
        identity: options.identity, verb: options.landed === undefined ? "arc errand close" : "arc errand merge" });
      const result = await transitionRuntimeErrand({ ...options, planRetire: run?.planRetire, onRetired: owner => { retiredOwner = owner; } },
        identityIO, transition, `arc: finalize errand ${options.slug}`, remote, landing.capture);
      if (result.kind === "applied" || result.kind === "idempotent") {
        lockNotice = await recoverRetiredCloseHeadLock(exec, options.slug, target.record.claimId);
        return { kind: result.kind };
      }
      if (result.kind === "error") writeDebugErrorStack(result.error);
      return result.kind === "refused"
        ? { kind: "refused", reason: result.reason }
        : { kind: "error", message: result.message };
    },
  };
  const result = await closeOrdinaryErrand({
    slug: options.slug,
    protection: options.protection,
    dependencies,
  });
  const news = result.outcome === "applied" || result.outcome === "idempotent" ? run?.news() ?? null : null;
  if (news !== null) options.onRunEnd?.(news);
  const reviewNotice = await cleanTerminalErrandReview({ ...options, exec, outcome: result, operation: "close",
    primary: fallbackCwd, retiredOwner });
  const notices = [removalNotice, lockNotice, reviewNotice].filter((notice) => notice !== undefined);
  if (notices.length === 0) return result;
  options.onNotice?.(notices.join(" "));
  return { ...result, recommendedPromptText: [result.recommendedPromptText, ...notices].join(" ") };
}

/** say how a close ended the Errand, for the entry that closes its run's log */
function describeClose(target: CloseTarget, lifecycle: ChangeRequestLifecycleEvidence | null): ErrandEnd {
  if (target.kind === "unchanged-base") return { type: "close", end: "nothing-changed", proof: target.headSha };
  const { pullRequest, mergeCommitSha } = lifecycle ?? {};
  if (pullRequest === undefined || mergeCommitSha === undefined) throw new Error("The confirmed landing names no change request number or no merge commit.");
  return { type: "close", landed: { repository: target.changeRequest.repositoryRef, pullRequest, head: target.changeRequest.headSha, mergeCommit: mergeCommitSha } };
}

/**
 * remove lock receipts an earlier-build close of this Errand left when interrupted before it
 * retired the identity; once this close has retired it, they are as finalized as the receipts the
 * entry path recovers when it finds the identity gone
 */
async function recoverRetiredCloseHeadLock(exec: GitExec, slug: string, claimId: string): Promise<string | undefined> {
  let recovery: Awaited<ReturnType<typeof recoverFinalizedErrandCloseHeadLock>>;
  try {
    recovery = await recoverFinalizedErrandCloseHeadLock({ exec, slug, claimId });
  } catch (error) {
    recovery = { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
  if (recovery.kind === "blocked" || recovery.kind === "error") {
    return `A HEAD lock an interrupted earlier close of this Errand left behind remains: ${recovery.message} `
      + "Running the close again retries its removal.";
  }
  return recovery.kind === "recovered" ? "Removed the HEAD locks an interrupted earlier close of this Errand left behind." : undefined;
}

async function retainCloseTarget(
  io: { exec: GitExec; execInput: GitExecInput; identity: string },
  base: string,
  remote: "origin" | null,
  target: CloseTarget,
  options: ErrandRuntimeStorageOptions,
): Promise<CloseTargetRetentionResult> {
  if (target.kind === "unchanged-base" || target.record.state === "awaiting-merge") {
    return { kind: "idempotent", target };
  }
  const configured = await resolveChangeRequestLifecycleConfiguration(io.exec, base);
  if (configured === null) {
    return {
      kind: "refused",
      reason: "change-request-unverifiable",
      message: "Origin repository coordinates are unsupported.",
    };
  }
  const result = await transitionRuntimeErrand(options, io, {
      kind: "await-merge",
      previous: target.record,
      changeRequest: target.changeRequest,
      configured,
      observed: target.changeRequest,
      updatedAt: nextIdentityTimestamp(target.record.updatedAt),
    }, `arc: retain errand close target ${target.record.slug}`, remote);
  if (result.kind === "refused") {
    return { kind: "refused", reason: "identity-conflict", message: result.reason };
  }
  if (result.kind === "error") {
    writeDebugErrorStack(result.error);
    return { kind: "error", message: result.message };
  }
  if (result.value === null || result.value.state !== "awaiting-merge") {
    return { kind: "error", message: "Retained close evidence did not produce an awaiting-merge identity." };
  }
  return {
    kind: result.kind,
    target: { ...target, record: result.value },
  };
}

function nextIdentityTimestamp(previous: string): string {
  const previousTime = Date.parse(previous);
  const floor = Number.isFinite(previousTime) ? previousTime + 1 : Date.now();
  return new Date(Math.max(Date.now(), floor)).toISOString();
}

async function readReconciledCloseIdentity(
  io: { exec: GitExec; execInput: GitExecInput; identity: string },
  slug: string,
  remote: "origin" | null,
  options: ErrandRuntimeStorageOptions,
): Promise<CloseIdentityRuntimeRead> {
  const result = await readRuntimeErrand(options, io, slug, remote);
  if (result.kind === "applied" || result.kind === "idempotent") {
    if (result.value === null) {
      const selected = finalizedCloseClaim(options, slug);
      if (selected.kind === "refused") return selected;
      const recovery = await recoverFinalizedErrandCloseHeadLock({
        exec: io.exec,
        slug,
        claimId: selected.claimId,
      });
      if (recovery.kind === "blocked") return { kind: "refused", reason: recovery.message };
      if (recovery.kind === "error") return recovery;
    }
    return { kind: "ready", record: result.value };
  }
  if (result.kind === "error") writeDebugErrorStack(result.error);
  return result.kind === "refused"
    ? { kind: "refused", reason: result.reason }
    : { kind: "error", message: result.message };
}

function finalizedCloseClaim(options: ErrandRuntimeStorageOptions, slug: string):
  { kind: "ready"; claimId?: string } | Extract<CloseIdentityRuntimeRead, { kind: "refused" }> {
  if (options.selectedRecord === undefined) return { kind: "ready" };
  const selected = deserializeTransientIdentityRecord(options.selectedRecord.content, slug);
  return selected.kind !== "valid" || selected.record.kind !== "errand" || selected.record.purpose !== "errand"
    ? { kind: "refused", reason: "The selected Errand has no valid finalized claim. Repair its record before recovering close locks." }
    : { kind: "ready", claimId: selected.record.claimId };
}

async function readCloseOccupancy(
  options: CloseOrdinaryErrandRuntimeOptions,
  target: CloseTarget,
  io: TerminalOccupancyIO,
  setFallbackCwd: (path: string) => void,
): Promise<CloseOccupancyResult> {
  const frame = await options.readFrame();
  const authority = await authorizeErrandTerminal({
    store: options.store,
    frame,
    operation: "close",
    operand: options.operand,
    subject: { kind: "errand", slug: target.record.slug, claimId: target.record.claimId },
    confirmForeignGeneration: options.confirmForeignGeneration,
  });
  options.onAuthority?.(authority);
  if (authority.kind === "confirmation-required") {
    return { kind: "refused", reason: "role-conflict", message: authority.recommendedPromptText };
  }
  if (authority.kind === "refused") {
    return { kind: "refused", reason: "identity-conflict", message: authority.message };
  }
  if (authority.row !== null
    && (authority.row.checkout.branch !== target.record.branch
      || authority.row.checkout.head !== closeTargetHead(target))) {
    return { kind: "refused", reason: "preservation-unproven", message: "Errand branch or HEAD generation changed." };
  }
  const primaryCheckoutPath = primaryPath(frame);
  if (primaryCheckoutPath === null) {
    return { kind: "refused", reason: "checkout-missing", message: "Primary checkout is unavailable." };
  }
  const inbox = await options.prepareInbox?.(authority.parentCheckoutPath, authority.storePrimary ?? null, primaryCheckoutPath);
  if (inbox?.kind === "refused" || inbox?.kind === "error") return inbox;
  return {
    kind: "clear",
    settle: async (): Promise<CloseLocusSettlementResult> => {
      const settled = await settleTerminalOccupancy({
        projectionRemovalSlots: options.projectionRemovalSlots,
        authority,
        primaryCheckoutPath,
        io,
      });
      setFallbackCwd(primaryCheckoutPath);
      if (settled.kind === "refused") {
        return { kind: "refused", reason: "preservation-unproven", message: settled.message };
      }
      if (settled.kind === "error") return settled;
      return {
        kind: settled.kind,
        guard: createPostSettlementCloseGuard(options.exec, target, primaryCheckoutPath),
        parentCheckoutPath: settled.parentCheckoutPath,
      };
    },
  };
}

/** the merged request a caller confirmed, by its host coordinates and the head it landed */
export interface ConfirmedCloseLanding {
  readonly repository: string;
  readonly baseRef: string;
  readonly headRef: string;
  readonly headSha: string;
  /** the merged request's number on the host */
  readonly pullRequest: number;
  readonly mergeCommitSha: string | null;
}

/**
 * bind the caller's confirmed landing to this Errand's retained or local head, proving the head in local Git as the host
 * read would; a landing of any other request or head is refused
 */
async function resolveLandedChangeRequest(options: CloseOrdinaryErrandRuntimeOptions, record: OrdinaryErrandRecord,
  landed: ConfirmedCloseLanding): Promise<CloseTargetResolution> {
  const configured = await resolveChangeRequestLifecycleConfiguration(options.exec, options.base);
  const unverifiable = (message: string): CloseTargetResolution => ({ kind: "refused", reason: "change-request-unverifiable", message });
  if (configured === null) return unverifiable("Origin repository coordinates are unsupported.");
  if (configured.repositoryRef.toLowerCase() !== landed.repository.toLowerCase() || configured.baseRef !== landed.baseRef
    || landed.headRef !== record.branch) {
    return unverifiable("The merge landed a change request other than this Errand's.");
  }
  const changeRequest = { ...configured, headRef: record.branch, headSha: landed.headSha };
  if (record.state === "awaiting-merge") {
    if (record.changeRequest.headSha === landed.headSha) return { kind: "resolved", changeRequest: record.changeRequest };
    return await resolveMovedRecordedHead(options.exec, record.branch, record.changeRequest.headSha) === landed.headSha
      ? { kind: "resolved", changeRequest, recordedHeadAncestry: "locally-proven" }
      : unverifiable("The merge landed a head this Errand's retained request does not reach.");
  }
  const head = await resolveOptionalCommit(options.exec, `refs/heads/${record.branch}`);
  if (head.kind === "error") return { kind: "error", message: head.message };
  return head.kind === "present" && head.oid === landed.headSha ? { kind: "resolved", changeRequest }
    : { kind: "refused", reason: "preservation-unproven", message: "The Errand branch no longer holds the head the merge landed." };
}

/** resolve exact merged-change-request or unchanged-base completion evidence */
async function resolveCloseChangeRequest(
  options: CloseOrdinaryErrandRuntimeOptions,
  record: OrdinaryErrandRecord,
): Promise<CloseTargetResolution> {
  if (record.state === "awaiting-merge") {
    const configured = await resolveChangeRequestLifecycleConfiguration(options.exec, options.base);
    if (configured === null) {
      return { kind: "refused", reason: "change-request-unverifiable", message: "Origin repository coordinates are unsupported." };
    }
    if (configured.repositoryRef !== record.changeRequest.repositoryRef
      || configured.hostRef !== record.changeRequest.hostRef
      || configured.baseRef !== record.changeRequest.baseRef) {
      return {
        kind: "refused",
        reason: "change-request-unverifiable",
        message: "Configured repository coordinates do not match the retained change request.",
      };
    }
    const movedHead = await resolveMovedRecordedHead(options.exec, record.branch, record.changeRequest.headSha);
    if (movedHead !== null) {
      const observed = await observeExactChangeRequest(options.exec, record.branch, options.base, movedHead, "merged");
      if (observed.kind === "observed") {
        return { kind: "resolved", changeRequest: observed.changeRequest, recordedHeadAncestry: "locally-proven" };
      }
    }
    return { kind: "resolved", changeRequest: record.changeRequest };
  }
  const head = await resolveOptionalCommit(options.exec, `refs/heads/${record.branch}`);
  if (head.kind === "error") return { kind: "error", message: head.message };
  if (head.kind === "absent") {
    return {
      kind: "refused",
      reason: "preservation-unproven",
      message: "The Errand branch is absent locally, so its merged head cannot be proven.",
    };
  }
  const localBase = await resolveOptionalCommit(options.exec, `refs/heads/${options.base}`);
  if (localBase.kind === "present" && localBase.oid === head.oid) {
    const remoteBase = await pinRemoteBaseHead(options.exec, { remote: "origin", baseRef: options.base });
    if (remoteBase.kind === "pinned" && remoteBase.head === head.oid) {
      return { kind: "unchanged-base", headSha: head.oid };
    }
  }
  const observed = await observeExactChangeRequest(options.exec, record.branch, options.base, head.oid, "merged");
  return observed.kind === "observed"
    ? { kind: "resolved", changeRequest: observed.changeRequest }
    : { kind: "refused", reason: "change-request-unverifiable", message: observed.message };
}

/**
 * local tip of the errand branch when it strictly descends from the recorded change-request head.
 *
 * a post-leave push (a review fix) moves the change request's head past the recorded one, so the
 * merged request is still the recorded tail only when the recorded head is an ancestor of the
 * local tip — proven in local git, never taken from host data. any other relation, an absent
 * branch, or a read failure resolves to the recorded head unchanged.
 */
async function resolveMovedRecordedHead(
  exec: GitExec,
  branch: string,
  recordedHeadSha: string,
): Promise<string | null> {
  const head = await resolveOptionalCommit(exec, `refs/heads/${branch}`);
  if (head.kind !== "present" || head.oid === recordedHeadSha) return null;
  try {
    await exec("git", ["merge-base", "--is-ancestor", recordedHeadSha, head.oid]);
    return head.oid;
  } catch {
    return null;
  }
}

async function configuredIdentityRemote(exec: GitExec): Promise<"origin" | null> {
  try {
    return (await exec("git", ["remote", "get-url", "origin"])).stdout.trim() === "" ? null : "origin";
  } catch {
    return null;
  }
}

/** delete only local and remote refs still equal to the proven merged head */
export async function cleanupOrdinaryErrandRefs(
  exec: GitExec,
  target: CloseTarget,
  guard: CloseAuthorityGuard | null = null,
): Promise<CloseRefCleanupResult> {
  const local = { deleteAuthorized: false };
  const result = await tearDownExactBranchGeneration(exec, {
    branch: target.record.branch,
    expectedHead: closeTargetHead(target),
    subject: "Errand",
    temporaryRefNamespace: "refs/arc/tmp/errand-close",
    // like git branch -d, the roster read just before the delete is the occupancy check; a
    // checkout switching onto the branch after it is reported when the close finishes
    authorizeLocalDelete: async () => {
      const roster = await scanRegisteredWorktrees(exec);
      if (!roster.ok) {
        return { kind: "refused" as const, message: `Local Errand branch occupancy cannot be proven: ${roster.message}` };
      }
      const occupied = findErrandBranchOccupant(roster.worktrees, target.record.branch);
      if (occupied !== undefined) return { kind: "refused" as const, message: describeErrandBranchOccupant(occupied) };
      local.deleteAuthorized = true;
      return { kind: "authorized" as const };
    },
    ...(guard === null ? {} : {
      authorizeDelete: async () => {
        const authorization = await guard.revalidate();
        if (authorization.kind === "valid") return { kind: "authorized" };
        return authorization.kind === "refused"
          ? { kind: "refused", message: authorization.message }
          : authorization;
      },
    }),
  });
  if (result.kind === "authorization-refused") {
    return { kind: "refused", reason: "role-conflict", message: result.message };
  }
  if (result.kind === "refused") return { kind: "refused", reason: "preservation-unproven", message: result.message };
  // an applied teardown runs its local delete right after that delete's authorization
  return result.kind === "applied" && local.deleteAuthorized
    ? { kind: "applied", deletedLocalHead: closeTargetHead(target) }
    : result;
}

function closeTargetHead(target: CloseTarget): string {
  return target.kind === "merged" ? target.changeRequest.headSha : target.headSha;
}

function primaryPath(frame: DerivedLocusFrame): string | null {
  return frame.roster.find((row) => row.checkout.primary)?.checkout.path ?? null;
}

function createPostSettlementCloseGuard(
  exec: GitExec,
  target: CloseTarget,
  checkoutPath: string,
): CloseAuthorityGuard {
  const revalidate: CloseAuthorityGuard["revalidate"] = async () => {
    const roster = await scanRegisteredWorktrees(exec);
    if (!roster.ok) return { kind: "error", message: roster.message };
    const occupied = findErrandBranchOccupant(roster.worktrees, target.record.branch);
    if (occupied === undefined) return { kind: "valid" };
    const local = await resolveOptionalCommit(exec, `refs/heads/${target.record.branch}`);
    if (local.kind === "error") return { kind: "error", message: local.message };
    // with the local ref gone a refusal would keep nothing, so the close finishes and reports the checkout
    if (local.kind === "absent") return { kind: "valid", displacedCheckout: occupied.path };
    return { kind: "refused", reason: "role-conflict", message: describeErrandBranchOccupant(occupied) };
  };
  return { checkoutPath, revalidate };
}
