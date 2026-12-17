/**
 * Ordered work-unit rename orchestration over evidence, tracked sweep, and
 * machine-local identity legs.
 *
 * The tracked rename commits atomically before any branch, notes, remote,
 * marker, or worktree identity changes. Re-entry under the new slug skips that
 * committed phase and converges the remaining legs through their own state
 * checks.
 *
 * @module
 */
import { runStoreRename, type StoreRenameContext } from "./rename-store.js";
import { usesOffBranchState } from "../../store/lifecycle-write.js";
import type { LifecycleRollbackRecovery } from "../store-transition-types.js";
import type { Remedy, StoreRefusal } from "../../store/refusal.js";
import type { Store } from "../../store/contract.js";
import type { RecordReference } from "../../store/identity.js";
import type { UnboundHoldingCheckout } from "../locus-ports.js";
import { emptyRenameReport, type RenameReport } from "../rename-report.js";


import type { RenameRemoteBranchResult } from "../rename-identity.js";
import type {
  RenameWorktreeMoveResolution,
  ReconcileWorkUnitWorktreeResult,
} from "../mutators/reconcile-work-unit-worktree.js";
import type { RenameWorktreeTransactionOutcome } from "../rename-worktree-transaction.js";
import type {
  RenameRetirementContext,
  RenameTransitionSourceEvidence,
} from "../direct-retirement-driver.js";
import { validateManagedPath } from "../../kernel/canonical/managed-path.js";
import type { TerminalTransitionRecordWriter } from "../terminal-transition-record-writer.js";
import { LineageRecordSchema, type LineageRecord } from "../../store/kinds/lineage/index.js";
import { resolveTransitionRecordRelativePath } from "../transition-record-store.js";

/** Subject shapes with distinct identity-leg applicability. */
export type RenameSubjectShape = "spawned" | "in-place" | "stub" | "archived";

/** Fully guarded rename plan returned before any mutation. */
export interface RenamePlan {
  shape: RenameSubjectShape;
  sourceSlug: string;
  targetSlug: string;
  resolvedSlug: string;
  resuming: boolean;
  sourceDir: string;
  resultDir: string;
  expectedBranch: string | null;
  oldBranch: string | null;
  newBranch: string | null;
  oldRemoteOid: string | null;
  additionalPaths: readonly string[];
  worktreePath: string | null;
  baseBranch: string;
  coordinationAdvisories: readonly string[];
}

/** Result of the tracked commit plus applicable identity legs. */
export type RunRenameResult = (
  | ({
      status: "renamed";
      trackedCommit?: "created" | "existing";
      recordBatch?: "applied" | "existing";
      report: RenameReport;
      pendingIntegration: boolean;
      advisories: readonly string[];
      remote?: RenameRemoteBranchResult;
      worktree?: RenameWorktreeMoveResolution | ReconcileWorkUnitWorktreeResult;
      checkout?: RenameWorktreeTransactionOutcome;
    } & ({ shape: RenameSubjectShape } | { shape: "cohort"; sourceSlug: string; targetSlug: string }))
  | { status: "rejected"; reason: string; refusal?: StoreRefusal; remedy?: Remedy; recovery?: LifecycleRollbackRecovery; unbound?: UnboundHoldingCheckout }
  | { status: "partial"; reason: string; remedy?: Remedy; report: RenameReport })
  & { /** Exact operational subject; tracked results have no store reference. */ reference?: RecordReference };

/** Machine output preserves landed outcomes and explicitly identifies an unavailable store reference. */
export type RenameResultEnvelope =
  | (Omit<Extract<RunRenameResult, { status: "renamed" }>, "reference"> & { reference: RecordReference | null })
  | (Omit<Extract<RunRenameResult, { status: "partial" }>, "reference"> & { reference: RecordReference | null });

/** Checkout identity report plus any physical move the transaction performed. */
export interface RenameCheckoutReport {
  checkout: RenameWorktreeTransactionOutcome;
  worktree?: ReconcileWorkUnitWorktreeResult;
}

/** Injected operations driven by {@link runRename}. */
export interface RunRenameContext {
  /** Optional operational store injected by the lifecycle caller. */
  store?: Store;
  retirement: RenameRetirementContext;
  transitionWriter: TerminalTransitionRecordWriter;
  preflight(params: { sourceSlug: string; targetSlug: string }): Promise<RenamePlan>;
  onPrepared?(plan: RenamePlan): Promise<void>;
  mutateTracked(plan: RenamePlan): Promise<void>;
  regenerateReadiness(plan: RenamePlan): Promise<string | undefined>;
  commitTracked(plan: RenamePlan): Promise<void>;
  withStubBranch<T>(plan: RenamePlan, operation: () => Promise<T>): Promise<T>;
  renameLocalBranch(plan: RenamePlan): Promise<void>;
  renameUserWorkspace(plan: RenamePlan): Promise<void>;
  renameRemoteBranch(plan: RenamePlan): Promise<RenameRemoteBranchResult>;
  resolveWorktreeMove(plan: RenamePlan): Promise<RenameWorktreeMoveResolution>;
  /** Rename marker and optional physical path in one topology-bound transaction. */
  renameCheckout(plan: RenamePlan, move: RenameWorktreeMoveResolution): Promise<RenameCheckoutReport>;
}

/**
 * Rename one work unit through the tracked evidence commit and applicable
 * identity legs.
 *
 * @param ctx - Guard, authority, mutation, and identity seams
 * @param params - Explicit old and new slugs
 * @returns Complete, refused, or resumable-partial outcome
 */
export async function runRename(
  ctx: RunRenameContext | StoreRenameContext,
  params: { sourceSlug: string; targetSlug: string; cohort?: boolean },
): Promise<RunRenameResult> {
  if (usesOffBranchState(ctx.store)) {
    if (!("exec" in ctx)) return { status: "rejected", reason: "Store rename requires its bound checkout and Git adapters." };
    return runStoreRename(ctx, { operand: params.sourceSlug, targetSlug: params.targetSlug, cohort: params.cohort });
  }
  if ("exec" in ctx) return { status: "rejected", reason: "Store rename is unsupported before the storage flip." };
  let plan: RenamePlan;
  try {
    plan = await ctx.preflight(params);
    await ctx.onPrepared?.(plan);
  } catch (error) {
    return { status: "rejected", reason: errorMessage(error) };
  }

  let advisories: string[] = [];
  const runTracked = async (): Promise<"created" | "existing"> => {
    if (plan.resuming) return "existing";
    const tracked = await runTrackedRename(ctx, plan);
    if (tracked.status === "rejected") throw new RenameTrackedRefusal(tracked.reason);
    advisories = [...tracked.advisories];
    return "created";
  };

  let trackedCommit: "created" | "existing";
  try {
    trackedCommit = plan.shape === "stub"
      ? await ctx.withStubBranch(plan, runTracked)
      : await runTracked();
  } catch (error) {
    return { status: "rejected", reason: errorMessage(error) };
  }

  if (plan.shape === "stub") {
    return {
      status: "renamed",
      shape: plan.shape,
      trackedCommit,
      pendingIntegration: true,
      report: emptyRenameReport(),
      advisories,
    };
  }

  try {
    await ctx.renameLocalBranch(plan);
    await ctx.renameUserWorkspace(plan);
    const remote = await ctx.renameRemoteBranch(plan);
    if (remote.status === "stale") {
      return {
        status: "partial",
        reason: `old remote head moved from ${remote.expectedOid} to ${remote.actualOid ?? "[absent]"}`,
        report: emptyRenameReport(),
      };
    }

    const move: RenameWorktreeMoveResolution = plan.shape === "spawned"
      ? await ctx.resolveWorktreeMove(plan)
      : { status: "in-place" };
    const rename = await ctx.renameCheckout(plan, move);
    if (rename.checkout.kind === "refused") {
      return { status: "partial", reason: `checkout rename refused: ${rename.checkout.condition ?? rename.checkout.reason}`, report: emptyRenameReport() };
    }
    const worktree = plan.shape === "spawned" ? rename.worktree ?? move : undefined;
    return {
      status: "renamed",
      shape: plan.shape,
      trackedCommit,
      pendingIntegration: false,
      report: emptyRenameReport(),
      advisories,
      remote,
      ...(worktree === undefined ? {} : { worktree }),
      checkout: rename.checkout,
    };
  } catch (error) {
    return { status: "partial", reason: errorMessage(error), report: emptyRenameReport() };
  }
}

class RenameTrackedRefusal extends Error {}

async function runTrackedRename(
  ctx: RunRenameContext,
  plan: RenamePlan,
): Promise<{ status: "ok"; advisories: readonly string[] } | { status: "rejected"; reason: string; refusal?: StoreRefusal; remedy?: Remedy; recovery?: LifecycleRollbackRecovery }> {
  let source: RenameTransitionSourceEvidence;
  try {
    source = await ctx.retirement.captureSource({
      name: plan.sourceSlug,
      targetSlug: plan.targetSlug,
      sourceDir: plan.sourceDir,
      resultDir: plan.resultDir,
      expectedBranch: plan.expectedBranch,
      additionalPaths: plan.additionalPaths,
    });
  } catch (error) {
    return { status: "rejected", reason: `rename evidence capture failed: ${errorMessage(error)}` };
  }

  const snapshot = await ctx.retirement.authority.readSnapshot(source.scope);
  if (snapshot.status === "refused") {
    return { status: "rejected", reason: `rename authority snapshot refused: ${snapshot.diagnostic ?? snapshot.reason}` };
  }

  let readinessAdvisory: string | undefined;
  try {
    await ctx.mutateTracked(plan);
    await ctx.retirement.stageTransition(source);
    readinessAdvisory = await ctx.regenerateReadiness(plan);
  } catch (error) {
    try {
      await ctx.retirement.rollbackTransition(source);
    } catch (rollbackError) {
      return {
        status: "rejected",
        reason: `rename conservation failed: ${errorMessage(error)}; rollback failed: ${errorMessage(rollbackError)}`,
      };
    }
    return { status: "rejected", reason: `rename conservation failed: ${errorMessage(error)}` };
  }

  const transitionRecord: LineageRecord = LineageRecordSchema.parse({
    schemaVersion: 2,
    origin: { name: plan.sourceSlug },
    kind: "rename",
    successors: [{ name: plan.targetSlug }],
    incoming: [],
  });
  const transitionRecorded = await ctx.transitionWriter.record(transitionRecord);
  if (transitionRecorded.status !== "recorded") {
    const rollback = await ctx.retirement.rollbackRefusedCommit(source);
    return {
      status: "rejected",
      reason: `rename transition recording refused: ${transitionRecorded.status}`
        + (transitionRecorded.status === "unavailable" ? `; ${transitionRecorded.diagnostic}` : "")
        + (rollback.status === "rolled-back" ? "" : `; ${rollback.diagnostic}`),
    };
  }

  const completed = await ctx.retirement.completeTransition(
    source,
    snapshot.snapshot.authorityVersion,
    [validateManagedPath(resolveTransitionRecordRelativePath(plan.sourceSlug))],
  );
  if (completed.status === "refused") {
    const transitionRollback = await ctx.transitionWriter.rollback(transitionRecord);
    const rollback = await ctx.retirement.rollbackRefusedCommit(source);
    return {
      status: "rejected",
      reason: `rename completion refused: ${completed.reason}`
        + (completed.diagnostic === undefined ? "" : `; ${completed.diagnostic}`)
        + (rollback.status === "rolled-back" ? "" : `; ${rollback.diagnostic}`)
        + (transitionRollback.status === "rolled-back" ? "" : `; ${transitionRollback.diagnostic}`),
    };
  }

  try {
    await ctx.commitTracked(plan);
  } catch (error) {
    const transitionRollback = await ctx.transitionWriter.rollback(transitionRecord);
    const rollback = await ctx.retirement.rollbackRefusedCommit(source);
    return {
      status: "rejected",
      reason: `rename commit refused: ${errorMessage(error)}`
        + (rollback.status === "rolled-back" ? "" : `; ${rollback.diagnostic}`)
        + (transitionRollback.status === "rolled-back" ? "" : `; ${transitionRollback.diagnostic}`),
    };
  }
  return {
    status: "ok",
    advisories: readinessAdvisory === undefined ? [] : [readinessAdvisory],
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
