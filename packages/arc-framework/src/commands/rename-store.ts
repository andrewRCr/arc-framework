/** Production checkout adapter for record-based rename. */
import type { RenameCommandContext } from "./rename.js";
import { createStore } from "../lib/store/create.js";
import { createDefaultStorePorts } from "../lib/store/default-store-ports.js";
import { createProjectionRemovalSlots } from "../lib/store/projection/removal-slots.js";
import type { ProjectionRemovalSlots } from "../lib/git/worktree-removal.js";
import type { ReconcileWorkUnitWorktreeContext } from "../lib/work-unit/mutators/reconcile-work-unit-worktree.js";
import { basename, resolve } from "node:path";
import { createNodeRenameWorktreeTransactionDriver, type RenameWorktreeMove, type RenameWorktreeTransactionOutcome } from "../lib/work-unit/rename-worktree-transaction.js";
import { readWorktreeMarkerGeneration, restoreWorktreeMarkerGeneration, type WorktreeMarkerGenerationReadResult } from "../lib/git/worktree-marker.js";
import { resolvePrimaryWorktreePath, scanRegisteredWorktrees } from "../lib/git/worktree-roster.js";
import { describeWorktreePreparationFailure } from "../lib/work-unit/incomplete-worktree-preparation.js";
import { readRenamePublication } from "../lib/work-unit/rename-identity.js";
import { reconcileWorkUnitWorktree, nodeReconcileWorkUnitWorktreeFs, resolveRenameWorktreeMove, type ReconcileWorkUnitWorktreeResult } from "../lib/work-unit/mutators/reconcile-work-unit-worktree.js";
import type { WorktreeRenameMovePending } from "../lib/git/worktree-marker.js";
import { readCheckoutBranch } from "../lib/work-unit/rename-move-checkout.js";
import { digestBytes } from "../lib/kernel/index.js";
import type { GitExec } from "../lib/git/exec.js";
import { quoteShellArgument } from "../lib/release/commit-message-retry.js";
import { usesOffBranchState } from "../lib/store/lifecycle-write.js";
import { emptyRenameReport } from "../lib/work-unit/rename-report.js";
import type { RunRenameResult } from "../lib/work-unit/verbs/rename.js";
import type { StoreRenameCheckoutReceipt, StoreRenameCheckoutRequest, StoreRenameContext } from "../lib/work-unit/verbs/rename-store.js";

type RenameCheckoutCommand = Pick<RenameCommandContext, "cwd" | "io" | "store" | "identity">;
type PresentMarkerGeneration = Extract<WorktreeMarkerGenerationReadResult, { kind: "present" }>;

/** Settle only the offered generation at its destination, without entering the logical rename. */
export async function settleStoreRenameMove(command: RenameCheckoutCommand, names: { sourceSlug: string; targetSlug: string },
  expectedGeneration: string): Promise<RunRenameResult> {
  if (!usesOffBranchState(command.store)) return settlementRefused("the offered settlement is unavailable in this checkout");
  try {
    const observed = await readWorktreeMarkerGeneration(command.cwd);
    if (observed.kind !== "present") return settlementRefused(`the checkout marker is ${observed.kind}`);
    if (digestBytes(observed.bytes) !== expectedGeneration) return settlementRefused("the checkout marker generation changed");
    const { createdFor, renameMovePending: pending } = observed.marker;
    if (pending === undefined || createdFor?.kind !== "work-unit" || createdFor.name !== names.targetSlug
      || (createdFor.uid ?? pending.oldSlug) !== names.sourceSlug || pending.newSlug !== names.targetSlug) {
      return settlementRefused("the checkout marker does not record that design unit's pending move");
    }
    if (resolve(pending.to) !== resolve(command.cwd)) return settlementRefused(`the move has not landed at ${pending.to}`);
    const exec: GitExec = (commandName, args, options) => command.io.exec(commandName, args, { cwd: command.cwd, ...options });
    const head = (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
    const checkout = await createNodeRenameWorktreeTransactionDriver({ exec }).rename({
      sourceCheckoutPath: command.cwd, targetCheckoutPath: command.cwd, sourceSlug: pending.oldSlug,
      targetSlug: pending.newSlug, expectedHead: head, expectedMarkerGeneration: expectedGeneration, renameMovePending: null,
      settlesMove: true,
    });
    if (checkout.kind === "refused") return settlementRefused(checkout.condition ?? checkout.reason);
    if (checkout.kind === "unmanaged") return settlementRefused("the checkout no longer has an ownership marker");
    return { status: "renamed", shape: "spawned", recordBatch: "existing", pendingIntegration: false,
      advisories: await unpublishedAdvisories(exec, pending, names), report: emptyRenameReport(), checkout };
  } catch (error) {
    return settlementRefused(describeWorktreePreparationFailure(error,
      ["arc", "rename", names.sourceSlug, names.targetSlug, "--settle-move", expectedGeneration]));
  }
}

/** the rename may have stopped at its push, and settling clears the record that would bring anyone back to it. it is
 * reported, not refused, so a move still settles offline */
async function unpublishedAdvisories(exec: GitExec, pending: WorktreeRenameMovePending,
  names: { sourceSlug: string; targetSlug: string }): Promise<string[]> {
  const { branch, oldSlug, newSlug } = pending;
  if (branch === null || !branch.endsWith(`/${newSlug}`)) return [];
  const oldBranch = `${branch.slice(0, -newSlug.length)}${oldSlug}`;
  const publication = await readRenamePublication(exec, "origin", { oldBranch, newBranch: branch });
  if (publication.status === "settled") return [];
  const finish = `arc rename ${quoteShellArgument(names.sourceSlug)} ${quoteShellArgument(names.targetSlug)}`;
  return [publication.status === "unpublished"
    ? `The renamed branch ${branch} is not on origin, which still has ${oldBranch}. Run ${finish} to publish it.`
    : `Could not check whether origin has the renamed branch ${branch} (${publication.reason}). If origin still has `
      + `${oldBranch} instead, run ${finish} to publish it.`];
}

function settlementRefused(condition: string): Extract<RunRenameResult, { status: "rejected" }> {
  return { status: "rejected", reason: `Checkout move settlement refused: ${condition}`,
    remedy: { text: "From the primary checkout, run arc agenda session-init --json and apply the current move instructions.",
      argv: ["arc", "agenda", "session-init", "--json"] } };
}

/** Bind the physical legs while the verb retains the record and transaction authority.
 * @param command - Resolved repository, identity, and production I/O.
 * @returns Before-batch checkout adapter.
 */
export function storeRenameAdapters(command: RenameCheckoutCommand):
  Pick<StoreRenameContext, "renameCheckout" | "readCheckoutMove"> {
  const store = command.store ?? createStore(createDefaultStorePorts({ checkoutRoot: command.cwd, exec: command.io.exec }));
  const projectionRemovalSlots = createProjectionRemovalSlots({ store, identity: command.identity });
  return {
    renameCheckout: (request, onPrepared) => renameCheckout({ ...command, store }, projectionRemovalSlots, request, onPrepared),
    readCheckoutMove: async (request) => {
      const move = await recordedMove(request);
      if (move === null) return null;
      if (!move.landed) {
        const occupant = await destinationOccupant(command.io.exec, move.pending.to);
        return { landed: false, to: move.pending.to, ...(occupant === undefined ? {} : { occupant }) };
      }
      return { landed: true,
        settle: (onPrepared) => renameCheckout({ ...command, store }, projectionRemovalSlots, request, onPrepared, move.generation) };
    },
  };
}
/** the worktree registered at a move's destination, whose registration a doubly forced move would drop when it is locked
 * and its folder is missing */
async function destinationOccupant(exec: GitExec, to: string): Promise<string | undefined> {
  const roster = await scanRegisteredWorktrees(exec);
  if (!roster.ok) throw new Error(`Could not check whether another worktree is registered at ${quoteShellArgument(to)}: ${roster.message}`);
  const occupant = roster.worktrees.find((entry) => resolve(entry.path) === resolve(to));
  if (occupant === undefined) return undefined;
  const holds = occupant.branch === null ? "with a detached HEAD" : `on branch ${quoteShellArgument(occupant.branch)}`;
  return `Another worktree, ${holds}, is registered at ${quoteShellArgument(to)}.`;
}
/** this rename's deferred move, which has landed once its checkout is registered at the recorded destination */
async function recordedMove(request: StoreRenameCheckoutRequest):
  Promise<{ generation: PresentMarkerGeneration; pending: WorktreeRenameMovePending; landed: boolean } | null> {
  const generation = await readWorktreeMarkerGeneration(request.checkoutPath);
  if (generation.kind !== "present") return null;
  const pending = generation.marker.renameMovePending;
  if (pending === undefined || pending.newSlug !== request.targetSlug) return null;
  return { generation, pending, landed: resolve(pending.to) === resolve(request.checkoutPath) };
}
async function renameCheckout(command: RenameCheckoutCommand, projectionRemovalSlots: ProjectionRemovalSlots, request: StoreRenameCheckoutRequest,
  onPrepared?: (receipt: StoreRenameCheckoutReceipt) => void, landed?: PresentMarkerGeneration): Promise<StoreRenameCheckoutReceipt> {
  const { cwd } = command, exec = command.io.exec;
  let currentCwd = cwd;
  const git: GitExec = (command, args, options) => exec(command, args, { cwd: currentCwd, ...options });
  const original = landed ?? await readWorktreeMarkerGeneration(request.checkoutPath);
  if (original.kind !== "present") throw new Error("The holding checkout has no readable ownership marker.");
  const primary = await resolvePrimaryWorktreePath(git);
  const leaf = basename(request.checkoutPath), offset = leaf.lastIndexOf(request.sourceSlug);
  const movable = landed === undefined && canMoveCheckout(original.marker.spawnedByArc, request.checkoutPath, primary, offset);
  const plan = movable ? await resolveRenameWorktreeMove(git, { worktreePath: request.checkoutPath,
    oldSlug: request.sourceSlug, newSlug: request.targetSlug, currentLocus: cwd, marker: original.marker }) : { status: "in-place" as const };
  const targetPath = plan.status === "move" ? plan.to : request.checkoutPath;
  const head = (await git("git", ["rev-parse", "HEAD"], { cwd: request.checkoutPath })).stdout.trim();
  const pending = plan.status === "deferred-self-move" ? await deferredMove(git, request, head, plan.to) : null;
  const occupant = pending === null ? undefined : await destinationOccupant(git, pending.to);
  let worktree: ReconcileWorkUnitWorktreeResult | undefined;
  const move = targetPath === request.checkoutPath ? undefined : checkoutMove({ exec: git, store: command.store, projectionRemovalSlots }, cwd, request.checkoutPath, targetPath, (result) => {
    worktree = result;
    if (result.mutation === "move" && result.locusHopped) currentCwd = result.to;
  });
  const driver = createNodeRenameWorktreeTransactionDriver({ exec: git });
  const outcome = await driver.rename({ sourceCheckoutPath: request.checkoutPath, targetCheckoutPath: targetPath,
    sourceSlug: request.sourceSlug, targetSlug: request.targetSlug, expectedHead: head, expectedMarkerGeneration: digestBytes(original.bytes),
    renameMovePending: pending, ...(landed === undefined ? {} : { settlesMove: true }), ...(move === undefined ? {} : { move }) });
  requireRenamedCheckout(outcome, landed !== undefined);
  if (pending !== null) worktree = deferredMoveNotice(pending, original.marker.createdFor, outcome.markerGeneration, occupant);
  const receipt: StoreRenameCheckoutReceipt = { report: { checkout: outcome, ...(worktree === undefined ? {} : { worktree }) },
    shape: original.marker.spawnedByArc && resolve(request.checkoutPath) !== resolve(primary ?? request.checkoutPath) ? "spawned" : "in-place",
    repositoryCwd: resolve(cwd) === resolve(request.checkoutPath) ? targetPath : cwd,
    rollback: async () => {
      const current = await readWorktreeMarkerGeneration(targetPath);
      if (current.kind !== "present" || digestBytes(current.bytes) !== outcome.markerGeneration) throw new Error("Checkout marker changed before rename rollback.");
      const inverse = await driver.rename({ sourceCheckoutPath: targetPath, targetCheckoutPath: request.checkoutPath,
        sourceSlug: request.targetSlug, targetSlug: request.sourceSlug, expectedHead: head, expectedMarkerGeneration: outcome.markerGeneration,
        renameMovePending: null,
        ...(move === undefined ? {} : { move: { apply: move.rollback, rollback: move.apply } }) });
      if (inverse.kind === "refused" || inverse.kind === "unmanaged") throw new Error("Checkout rename rollback refused its marker or topology.");
      const reverted = await readWorktreeMarkerGeneration(request.checkoutPath);
      if (reverted.kind !== "present" || digestBytes(reverted.bytes) !== inverse.markerGeneration) throw new Error("Checkout marker changed during rename rollback.");
      const restored = await restoreWorktreeMarkerGeneration(request.checkoutPath, reverted.bytes, original.bytes);
      if (restored.kind !== "replaced") throw new Error("Checkout rename rollback lost the original marker generation.");
    } };
  onPrepared?.(receipt);
  const renamed = await readWorktreeMarkerGeneration(targetPath);
  if (renamed.kind !== "present" || digestBytes(renamed.bytes) !== outcome.markerGeneration) throw new Error("Checkout marker changed after its rename transaction.");
  return receipt;
}
function requireRenamedCheckout(outcome: RenameWorktreeTransactionOutcome, settling: boolean):
  asserts outcome is Extract<RenameWorktreeTransactionOutcome, { kind: "renamed" | "idempotent" }> {
  if (outcome.kind === "refused" || outcome.kind === "unmanaged") {
    const reason = outcome.kind === "refused" ? outcome.condition ?? outcome.reason : "ownership unavailable";
    throw new Error(settling
      ? `Checkout move settlement refused: ${reason}. Run arc agenda session-init --json from the primary checkout to inspect the current move before retrying.`
      : `Checkout rename refused: ${reason}.`);
  }
}
function canMoveCheckout(spawned: boolean, checkout: string, primary: string | null, offset: number): boolean {
  return spawned && resolve(checkout) !== resolve(primary ?? checkout) && offset !== -1;
}
function deferredMoveNotice(pending: WorktreeRenameMovePending, subject: PresentMarkerGeneration["marker"]["createdFor"],
  generation: string, occupant: string | undefined): ReconcileWorkUnitWorktreeResult {
  const operand = subject?.kind === "work-unit" ? subject.uid ?? pending.oldSlug : pending.oldSlug;
  return {
    mutation: "move", from: pending.from, to: pending.to, locusHopped: false,
    followUpNotice: occupant !== undefined
      ? `${occupant} Move that other worktree elsewhere, restoring its folder first if it is missing, then run `
        + "arc agenda session-init --json from the primary checkout for this checkout's move"
      : `Move the worktree from outside the worktree: git worktree move -f -f ${quoteShellArgument(pending.from)} ${quoteShellArgument(pending.to)}, `
      + `then run arc rename ${operand} ${pending.newSlug} --settle-move ${generation} in ${quoteShellArgument(pending.to)} to settle the move`,
  };
}
async function deferredMove(exec: GitExec, request: StoreRenameCheckoutRequest, head: string, to: string): Promise<WorktreeRenameMovePending> {
  const branch = await readCheckoutBranch(exec, request.checkoutPath);
  return { oldSlug: request.sourceSlug, newSlug: request.targetSlug, branch, head, from: request.checkoutPath, to };
}
function checkoutMove(context: Pick<ReconcileWorkUnitWorktreeContext, "exec" | "store"> & { projectionRemovalSlots: ProjectionRemovalSlots }, cwd: string, from: string, to: string, remember: (result: ReconcileWorkUnitWorktreeResult) => void): RenameWorktreeMove {
  const move = async (source: string, target: string, locus: string): Promise<void> => {
    const result = await reconcileWorkUnitWorktree({ ...context, projectionRemovalSlots: context.projectionRemovalSlots,
      fs: nodeReconcileWorkUnitWorktreeFs, chdir: (path) => { process.chdir(path); } },
      { mutation: "move", from: source, to: target, currentLocus: locus });
    if (result.mutation === "move" && result.followUpNotice !== undefined) throw new Error(result.followUpNotice);
    remember(result);
  };
  return { apply: () => move(from, to, cwd), rollback: () => move(to, from, resolve(cwd) === resolve(from) ? to : cwd) };
}
