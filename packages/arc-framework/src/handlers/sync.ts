/**
 * Top-level `arc sync` orchestrator.
 *
 * Decides the worktree action from the configured push policy and worktree
 * evidence. Off-branch stores also run the state leg. In-repo stores run
 * the identity-scoped Errand reconcile leg after the branch leg.
 *
 * JSON output is a single envelope with the configured interlocks and the
 * outcomes of the legs that apply. A dry run reports the planned actions.
 *
 * @module
 */

import { formatPushDestination, type PushDestination } from "../lib/store/sync.js";
import { access } from "node:fs/promises";
import type { Store } from "../lib/store/contract.js";
import { restoreSyncProjection } from "../lib/store/projection/sync-materialization.js";
import { syncPersonalPromptSite, type SyncPersonalPorts } from "./sync-personal.js";
import { formatPersonalHeld } from "../lib/store/personal-report.js";

import type { UserIOContext } from "../commands/user.js";
import { reconcileErrandPush, type ErrandPushOutcome } from "../lib/errand/index.js";
import {
  resolveAllSettings,
  type PushInterlock,
  type SyncInterlock,
} from "../lib/config/resolved-settings.js";
import { formatError, UserFacingError } from "../lib/errors.js";
import { assertNever } from "../lib/kernel/index.js";
import {
  runPushabilityStatus,
  type PushabilityCondition,
} from "../lib/git/index.js";
import { executeInboundPull } from "../lib/git/inbound-pull.js";
import { StoreImportedError, storeImportedRefusal } from "../lib/store/store-imported.js";
import { preCutoverBuildSealed } from "./pre-cutover-seal.js";
import { pushWorktreeBranch, readPushTarget } from "../lib/git/push-worktree.js";
import type { ConfigSettings } from "../lib/config/schema.js";
import { isProtectedBranch } from "../lib/release/interlock-validation.js";
import { renderPullNotice } from "../lib/store/pull-consumption.js";
import { createPushGateId, readCheckoutPushGateRefusal, type PushGateRefusal } from "../lib/checks/push-gate-record.js";
import {
  DEFAULT_FETCH_TIMEOUT_MS,
  type WorktreeSyncState,
} from "../lib/git/worktree-sync.js";
import { inferRecommendedSummaryLine } from "../lib/handoff/recommended-summary-line.js";
import { createGitExec, createUserIOContext } from "../lib/io-context.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import {
  declareCliOptionSite,
  type CommandInputDeclaration,
} from "../lib/command-input/declaration.js";
import { resolveArcRoot } from "../lib/paths.js";
import type { ResolvedConfigOverride } from "../lib/config/resolve-override.js";
import { createSyncOutput, type SyncOutput } from "../lib/sync-output.js";
import { ARC_PROJECT_ROOT_ERROR, resolveUserIdentity } from "./shared.js";
import { inspectSyncWorktree, isDetachedPlanningAtBase } from "./sync-worktree-inspection.js";
import { writeSyncAuditEntry } from "./sync-audit.js";
import { syncStoreDesignationSite } from "../prompts/sync-store-designation.js";
import { runStateLeg, type StateLegOutcome } from "./sync-state-leg.js";
import { storeDesignationRunSite, type StoreDesignationPorts } from "./store-designation.js";
import type { HandoffTripwireReport } from "../lib/handoff/tripwires.js";

export interface SyncOptions {
  dryRun?: boolean;
  json?: boolean;
}

/** Input and interaction policies owned by the sync adapter. */
export const syncCommandInputPolicyDeclarations = [{
  commandPath: "sync",
  aliases: [],
  sites: [
    declareCliOptionSite("json", {
      acquisition: "machine-mode", schemaOwnership: "none", cancellation: "not-applicable",
      automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] },
      mutationBoundary: "output selection", subprocess: "none",
    }),
    syncStoreDesignationSite,
    syncPersonalPromptSite,
    storeDesignationRunSite,
  ],
}] satisfies readonly CommandInputDeclaration[];

/**
 * Snapshot of the configured interlocks at the moment `arc sync` ran. Reported
 * verbatim in the JSON envelope so downstream consumers (handoff workflow,
 * future wrapper audit log) can record the policy in effect without re-reading
 * config. Authorize-by-invocation: the orchestrator does not act on
 * `syncInterlock` — the field is informational for callers.
 *
 * Each entry carries `{ value, source }` provenance so audit-log consumers
 * can distinguish git-config overrides from yaml-configured defaults.
 */
export interface InterlockState {
  pushInterlock: ResolvedConfigOverride<PushInterlock>;
  syncInterlock: ResolvedConfigOverride<SyncInterlock>;
}

/** the checked-out branch, and the protected base that pushing it would update */
interface ProtectedPush { branch: string; base: string }

type WorktreeAction =
  | { kind: "skip-not-configured" }
  /** push nothing to a protected base: its changes reach origin through a pull request */
  | { kind: "skip-protected-base" } & ProtectedPush
  | {
    kind: "skip-blocked-worktree";
    reason: WorktreeSyncState;
    ahead: number;
    behind: number;
    branch: string | null;
    upstreamBranch: string | null;
  }
  | { kind: "push"; branch: string }
  /**
   * Push the branch with `-u` to publish + set upstream in one operation.
   * Emitted when `worktreeState === "no-upstream"` and `pushInterlock !==
   * "manual"` — the matrix surfaces no-upstream as `caller-resolvable`, and
   * sync's policy is "auto-resolve when push is authorized to cascade."
   */
  | { kind: "push-with-upstream-init"; branch: string }
  /**
   * Inbound fast-forward the worktree from origin. Emitted only when
   * `worktreeState === "remote-ahead"` and the inbound leg is authorized —
   * interactively (a TTY), or under a non-TTY when `sync.auto_pull` is set.
   * The fast-forward itself is ff-only and refuses a dirty tree at execution
   * (the `executeInboundPull` primitive decides), so this action is a routing
   * intent, not a guarantee.
   */
  | { kind: "inbound-ff-pull"; branch: string; remoteBranch: string };

interface MatrixDecision {
  /** Stable cell label for output / parser consumption. */
  cellName: string;
  worktree: WorktreeAction;
}

interface MatrixInput {
  pushInterlock: PushInterlock;
  worktreeState: WorktreeSyncState;
  worktreeAhead: number;
  worktreeBehind: number;
  branch: string | null;
  /** the branch on `origin` the worktree state was compared with; null when untracked */
  upstreamBranch: string | null;
  /** Interactive session — a TTY auto-fast-forwards a `remote-ahead` worktree. */
  isTty: boolean;
  /** `sync.auto_pull` — opts a non-TTY into the inbound fast-forward. */
  autoPull: boolean;
  /** null when a push would leave the protected base alone, or nothing is protected */
  protectedPush: ProtectedPush | null;
}

const WORKTREE_PUSH_BLOCK_STATES: ReadonlySet<WorktreeSyncState> = new Set([
  "diverged",
  "remote-ahead",
  // "no-upstream" is intentionally absent — sync auto-resolves it via
  // `push-with-upstream-init` when `pushInterlock !== "manual"`.
  "detached-head",
  "no-remote",
  "branch-gone",
  "remote-unavailable",
]);

/**
 * Decide the matrix cell from probed inputs. Pure — no I/O, deterministic.
 */
function decideMatrix(input: MatrixInput): MatrixDecision {
  const worktree = decideWorktree(input);
  return { cellName: cellNameFor(worktree), worktree };
}

function decideWorktree(input: MatrixInput): WorktreeAction {
  if (input.pushInterlock === "manual") {
    return { kind: "skip-not-configured" };
  }
  // Inbound leg: a `remote-ahead` worktree fast-forwards from origin instead of
  // surfacing as blocked — interactively, or under a non-TTY when opted in. The
  // ff-only / dirty-refuse / raced-block guards live in the execution primitive;
  // this routes the intent. Placed ahead of the block-state check so it
  // intercepts `remote-ahead` (which otherwise stays a blocked surface).
  if (
    input.worktreeState === "remote-ahead"
    && input.branch !== null
    && input.upstreamBranch !== null
    && (input.isTty || input.autoPull)
  ) {
    return { kind: "inbound-ff-pull", branch: input.branch, remoteBranch: input.upstreamBranch };
  }
  if (WORKTREE_PUSH_BLOCK_STATES.has(input.worktreeState) || input.branch === null) {
    return {
      kind: "skip-blocked-worktree",
      reason: input.branch === null ? "detached-head" : input.worktreeState,
      ahead: input.worktreeAhead,
      behind: input.worktreeBehind,
      branch: input.branch,
      upstreamBranch: input.upstreamBranch,
    };
  }
  if (input.protectedPush !== null) return { kind: "skip-protected-base", ...input.protectedPush };
  if (input.worktreeState === "no-upstream") {
    return { kind: "push-with-upstream-init", branch: input.branch };
  }
  return { kind: "push", branch: input.branch };
}

function cellNameFor(worktree: WorktreeAction): string {
  switch (worktree.kind) {
    case "push": return "worktree-only";
    case "push-with-upstream-init": return "worktree-only-with-upstream-init";
    case "inbound-ff-pull": return "inbound-pull";
    case "skip-blocked-worktree": return `blocked-${worktree.reason}`;
    case "skip-not-configured": case "skip-protected-base": return "noop";
  }
}

/** One leg's action and result, with the detail and push-gate refusal that explain a failure. */
export interface LegOutcomeRecord extends Partial<PushDestination> {
  action: string;
  result: "success" | "skipped" | "blocked" | "failed" | "noop";
  detail?: string;
  /** what a branch that sync left alone still has to publish */
  reason?: string;
  /** Why the push gate refused a failed worktree push, when the gate recorded a refusal for it. */
  gate?: PushGateRefusal;
}

/** Observable sync result, including the effective policy and individual leg outcomes. */
export interface SyncOutcome {
  cell: string;
  interlockState: InterlockState;
  worktree: LegOutcomeRecord;
  /** The state leg for a store that keeps state off the branch. */
  state?: StateLegOutcome;
  /** The state push's figures over their bounds, when any are. */
  tripwires?: HandoffTripwireReport;
  exitCode: number;
  reconcile?: { ahead: number; behind: number; branch: string };
  /**
   * Errand orphan-state-ref reconcile outcome — a cross-cutting leg that runs
   * on runtime in-repo syncs. Failures are reported separately from the branch
   * exit code. Omitted on dry-run and when the stdin git seam is unavailable.
   */
  errand?: LegOutcomeRecord;
  /**
   * top-of-Confirm-Handoff line. it names a diverged branch (`**Reconcile required:** ...`), each change the state leg
   * set aside (`**Set aside:** ...`), and any state published (`**State:** ...`). the workflow renders it verbatim above
   * `**Sync:**`.
   */
  recommendedSummaryLine: string | null;
  /**
   * Indicator field present only in `--dry-run` envelopes. Workflow consumers
   * can detect dry-run by presence; absence implies a runtime execution.
   * Schema is otherwise identical so consumers don't need branch logic on this
   * field to read leg outcomes.
   */
  mode?: "dry-run";
}

/**
 * Inner-function return shape — interlock state, summary line, and mode are
 * attached once at the `handleSync` boundary so per-cell builders stay focused
 * on leg outcomes.
 */
type ExecutedOutcome = Omit<
  SyncOutcome,
  "interlockState" | "recommendedSummaryLine" | "mode" | "errand"
>;

export async function handleSync(
  opts: SyncOptions = {},
  output: SyncOutput = createSyncOutput(opts.json === true),
  context: InteractionContext, store: Store, designationPorts: StoreDesignationPorts & SyncPersonalPorts = {},
): Promise<void> {
  output.intro("arc sync");

  let identity: string;
  try {
    identity = await resolveUserIdentity(createGitExec(context.subprocess));
  } catch (err) {
    if (err instanceof UserFacingError) {
      output.log.error(formatError(err));
      emitErrorEnvelope(opts, "identity-absent");
      return;
    }
    throw err;
  }

  const cwd = await prepareSyncRoot(opts, output, store);
  if (!cwd) return;

  const io = createUserIOContext(context.subprocess);
  const resolvedSettings = await resolveAllSettings({
    cwd,
    exec: io.exec,
    warn: (message) => { output.log.warn(message); },
  });
  const pushInterlock = resolvedSettings.resolved.pushInterlock.value;
  const syncInterlock = resolvedSettings.resolved.syncInterlock;

  const interlockState: InterlockState = {
    pushInterlock: resolvedSettings.resolved.pushInterlock,
    syncInterlock,
  };

  const stateOffBranch = store.capabilities.stateOffBranch;
  const worktree = await inspectSyncWorktree({ exec: io.exec, cwd, opts, output, identity, interlockState, stateOffBranch });
  if (worktree === null) return;
  const branch = worktree.branch;

  const isTty = context.terminal === "interactive";
  const autoPull = resolvedSettings.settings["sync.auto_pull"] === "true";

  const matrixInput: MatrixInput = {
    pushInterlock,
    worktreeState: worktree.state,
    worktreeAhead: worktree.ahead,
    worktreeBehind: worktree.behind,
    branch,
    upstreamBranch: worktree.upstreamBranch,
    isTty,
    autoPull,
    protectedPush: branch === null || pushInterlock === "manual" ? null
      : await readProtectedPush(io.exec, resolvedSettings.settings, branch),
  };

  const recommendedSummaryLine = inferRecommendedSummaryLine({
    context: "sync-ran",
    worktreeState: worktree.state,
    ahead: worktree.ahead,
    behind: worktree.behind,
    branch,
    upstreamBranch: worktree.upstreamBranch,
    unpushedN: 0,
  });

  if (stateOffBranch) {
    await finishStoreSync({ opts, store, interlockState, recommendedSummaryLine, worktreeAction: decideWorktree(matrixInput),
      baseBranch: resolvedSettings.settings["branch.base"], designationPorts,
      leg: { worktreeState: worktree.state, worktreeAhead: worktree.ahead, worktreeBehind: worktree.behind,
        branch, io, output, cwd, identity, interaction: context } });
    return;
  }
  const decision = decideMatrix(matrixInput);

  if (opts.dryRun) {
    const executed = buildDryRunOutcome(decision, branch);
    const outcome: SyncOutcome = {
      ...executed,
      interlockState,
      recommendedSummaryLine,
      mode: "dry-run",
    };
    if (opts.json === true) {
      process.stdout.write(`${JSON.stringify(outcome, null, 2)}\n`);
    } else {
      renderDryRunHuman(decision, output);
    }
    return;
  }

  const executed = await execute({
    decision,
    worktreeState: worktree.state,
    worktreeAhead: worktree.ahead,
    worktreeBehind: worktree.behind,
    branch,
    io,
    output,
    cwd,
    identity,
    interaction: context,
  });

  const errand = await reconcileErrandLeg(io, identity);

  const outcome: SyncOutcome = {
    ...executed,
    interlockState,
    recommendedSummaryLine,
    ...(errand ? { errand } : {}),
  };

  await writeSyncAuditEntry({ cwd, identity, outcome, interlockState });

  if (opts.json === true) {
    process.stdout.write(`${JSON.stringify(outcome, null, 2)}\n`);
  } else {
    renderErrandFailure(errand, output);
    output.outro("Done.");
  }
  if (outcome.exitCode !== 0) {
    process.exitCode = outcome.exitCode;
  }
}

/** A store that keeps state off the branch: what its sync needs once the worktree is inspected. */
interface StoreSyncRun {
  opts: SyncOptions;
  store: Store;
  interlockState: InterlockState;
  recommendedSummaryLine: string | null;
  worktreeAction: WorktreeAction;
  baseBranch: string;
  designationPorts: StoreDesignationPorts & SyncPersonalPorts;
  leg: BranchLegContext;
}

type StoreWorktreeAction = WorktreeAction | { kind: "skip-planning-base" };

async function decideStoreWorktree(run: StoreSyncRun): Promise<StoreWorktreeAction> {
  const { leg, store, baseBranch, worktreeAction } = run;
  if (worktreeAction.kind === "skip-blocked-worktree" && worktreeAction.reason === "detached-head"
    && await isDetachedPlanningAtBase({ exec: leg.io.exec, cwd: leg.cwd, store, baseBranch })
    && await detectRebaseBlock(leg) === null) return { kind: "skip-planning-base" };
  return worktreeAction;
}

/** Publish state first and alone, then take the branch leg. Either leg's failure
 * fails the sync, and a failed state leg still leaves the branch push to run. */
async function finishStoreSync(run: StoreSyncRun): Promise<void> {
  const { leg } = run;
  const state = run.opts.dryRun ? null
    : await runStateLeg({ store: run.store, cwd: leg.cwd, context: leg.interaction, output: leg.output }, run.designationPorts);
  const worktreeAction = await decideStoreWorktree(run);
  const cell = storeCellName(worktreeAction);
  const reconcile = worktreeAction.kind === "skip-blocked-worktree" && worktreeAction.reason === "diverged"
    ? { ahead: worktreeAction.ahead, behind: worktreeAction.behind, branch: worktreeAction.branch ?? leg.branch ?? "HEAD" }
    : undefined;
  const report = { interlockState: run.interlockState, recommendedSummaryLine: summarizeStoreSync(run.recommendedSummaryLine, state?.state),
    ...(reconcile === undefined ? {} : { reconcile }) };
  if (state === null) {
    const planned = (action: string): LegOutcomeRecord => ({ action, result: "skipped", detail: "dry-run" });
    leg.output.log.info(`Worktree: ${describeWorktreeAction(worktreeAction)}`);
    leg.output.log.info("State:    pull, then push");
    leg.output.log.info("dry-run: no pushes will fire.");
    emitStoreSyncOutcome(run, { cell, worktree: planned(dryRunWorktreeAction(worktreeAction)),
      state: { pull: planned("pull"), push: planned("push") }, exitCode: 0, ...report, mode: "dry-run" });
    return;
  }
  const branch = await executeBranchLeg(leg, worktreeAction);
  const outcome: SyncOutcome = { cell, worktree: branch.record, state: state.state, exitCode: state.failed || branch.failed ? 1 : 0,
    ...report,
    ...(state.tripwires === undefined ? {} : { tripwires: state.tripwires }) };
  await writeSyncAuditEntry({ cwd: leg.cwd, identity: leg.identity, outcome, interlockState: run.interlockState });
  emitStoreSyncOutcome(run, outcome);
}

/** add state publication and each set-aside change to the branch summary */
function summarizeStoreSync(branchLine: string | null, state: StateLegOutcome | undefined): string | null {
  const setAside = (state?.notices ?? []).filter(notice => notice.kind === "conflict-filed")
    .map(notice => `**Set aside:** ${renderPullNotice(notice)}`);
  const push = state?.push;
  const published = push?.remote && push.address
    ? [`**State:** published to ${formatPushDestination({ ...push, remote: push.remote })}.`] : [];
  const held = push?.personalHeld?.reason === "unanswered" ? [formatPersonalHeld(push.personalHeld, push.personalVisibility)] : [];
  const lines = [...branchLine === null ? [] : [branchLine], ...published, ...setAside, ...held];
  return lines.length === 0 ? null : lines.join(" ");
}

function emitStoreSyncOutcome(run: StoreSyncRun, outcome: SyncOutcome): void {
  if (run.opts.json === true) process.stdout.write(`${JSON.stringify(outcome, null, 2)}\n`);
  else run.leg.output.outro("Done.");
  if (outcome.exitCode !== 0) process.exitCode = outcome.exitCode;
}

/** The branch leg alone, as the worktree decision directs it. */
async function executeBranchLeg(ctx: BranchLegContext, worktree: StoreWorktreeAction): Promise<{ record: LegOutcomeRecord; failed: boolean }> {
  if (isBranchMove(worktree) && await detectRebaseBlock(ctx) !== null) {
    ctx.output.log.warn("Branch leg skipped: rebase in progress; complete or abort the rebase, then run `arc sync` again.");
    return { record: rebaseWorktreeRecord(worktree), failed: true };
  }
  switch (worktree.kind) {
    case "skip-planning-base":
      return { record: { action: "skip", result: "noop", detail: "detached-planning-at-base" }, failed: false };
    case "push": case "push-with-upstream-init": return pushBranch(ctx, worktree);
    case "inbound-ff-pull": {
      const pulled = await pullBranchInbound(ctx, worktree);
      return { record: pulled.record, failed: !pulled.current };
    }
    case "skip-blocked-worktree":
      ctx.output.log.warn(worktreeBlockGuidance(worktree));
      return { record: { action: "skip", result: "blocked", detail: worktree.reason }, failed: true };
    case "skip-not-configured":
      return { record: skipUnconfiguredPush(ctx), failed: false };
    case "skip-protected-base":
      return { record: skipProtectedBase(ctx, worktree), failed: false };
  }
}

/** leave the branch alone, and say what it still has to publish */
function skipUnconfiguredPush(ctx: BranchLegContext): LegOutcomeRecord {
  const record: LegOutcomeRecord = { action: "skip", result: "skipped", detail: "not-configured" };
  const reason = ctx.branch === null ? undefined
    : ctx.worktreeState === "local-ahead" ? `${ctx.worktreeAhead} unpushed commit(s) on \`${ctx.branch}\`.`
    : ctx.worktreeState === "no-upstream" ? `\`${ctx.branch}\` has no upstream branch, so it may never have been pushed.` : undefined;
  if (reason === undefined) return record;
  ctx.output.log.info(`Worktree: ${reason}`);
  return { ...record, reason };
}

/** the protected base that pushing this branch would update, whatever the branch is called; null for any other push */
async function readProtectedPush(exec: UserIOContext["exec"], settings: ConfigSettings, pushed: string): Promise<ProtectedPush | null> {
  const base = settings["branch.base"];
  if (!isProtectedBranch(settings, base)) return null;
  const { branch, destination } = await readPushTarget(exec, pushed);
  return isProtectedBranch(settings, destination) ? { branch, base } : null;
}

/** leave the protected base alone, and when the branch holds something origin may lack, say how that gets there */
function skipProtectedBase(ctx: BranchLegContext, push: ProtectedPush): LegOutcomeRecord {
  const record: LegOutcomeRecord = { action: "skip", result: "skipped", detail: "protected-base" };
  if (ctx.worktreeState !== "local-ahead" && ctx.worktreeState !== "no-upstream") return record;
  const reason = protectedPushGuidance(ctx, push);
  ctx.output.log.warn(`Worktree: ${reason}`);
  return { ...record, reason };
}

function protectedPushGuidance(ctx: BranchLegContext, { branch, base }: ProtectedPush): string {
  if (branch !== base) {
    return `Git is set to push \`${branch}\` to \`${base}\`, which is protected, so sync did not push it. `
      + `Run \`git push -u origin refs/heads/${branch}:refs/heads/${branch}\` to push it under its own name, then open a pull request.`;
  }
  if (ctx.worktreeState === "local-ahead") {
    return `\`${base}\` is protected, so sync did not push its ${ctx.worktreeAhead} unpushed commit(s). Run \`git switch -c <name>\` and `
      + "`arc sync` to push them on a branch of their own, then open a pull request.";
  }
  // Git lengthens the branch's name when another ref shares it, and then no upstream can be read
  if (ctx.branch !== branch) {
    return `\`${base}\` is protected, so sync did not push it. A tag or another ref is also named \`${base}\`, which hides the `
      + "branch's upstream. Rename that ref, then run `arc sync` again.";
  }
  return `\`${base}\` is protected, so sync did not publish it. If origin has no \`${base}\` yet, run \`git push -u origin ${base}\` once. `
    + `If it does, run \`git fetch origin\` and \`git branch -u origin/${base}\`, then \`arc sync\` again.`;
}

/** The cell a store sync reports: the state leg beside the worktree's own decision. */
function storeCellName(worktree: StoreWorktreeAction): string {
  switch (worktree.kind) {
    case "push": return "state+worktree";
    case "push-with-upstream-init": return "state+worktree-with-upstream-init";
    case "inbound-ff-pull": return "state+inbound-pull";
    case "skip-blocked-worktree": return `state+blocked-${worktree.reason}`;
    case "skip-not-configured": case "skip-protected-base": case "skip-planning-base": return "state-only";
  }
}

/** Surface a failed Errand leg's recovery detail without changing the primary sync result. */
function renderErrandFailure(errand: LegOutcomeRecord | undefined, output: SyncOutput): void {
  if (errand?.result === "failed" && errand.detail !== undefined) {
    output.log.warn(`Errand sync failed: ${errand.detail}`);
  }
}

/** Reconcile identity-scoped Errand state and report failures independently of the branch leg. */
async function reconcileErrandLeg(
  io: UserIOContext,
  identity: string,
): Promise<LegOutcomeRecord | undefined> {
  if (!io.execInput) return undefined;

  try {
    const outcome = await reconcileErrandPush({
      exec: io.exec,
      execInput: io.execInput,
      identity,
    });
    switch (outcome.kind) {
      case "pushed":
      case "reconciled":
        return { action: "reconcile", result: "success" };
      case "noop":
        return { action: "reconcile", result: "noop" };
      case "no-remote":
      case "conflict":
      case "failed":
        return { action: "reconcile", result: "failed", detail: errandPartialPushDetail(outcome) };
      default:
        return assertNever(outcome);
    }
  } catch {
    return { action: "reconcile", result: "failed", detail: "error" };
  }
}

function errandPartialPushDetail(outcome: ErrandPushOutcome): string {
  return outcome.kind === "conflict"
    ? `conflict:slugs=${outcome.slugs.join(",")}:recovery=resolve the same-slug identity conflict before retrying`
    : outcome.kind === "failed" ? `failed:${outcome.error.message}` : outcome.kind;
}

interface ExecuteContext extends BranchLegContext {
  decision: MatrixDecision;
}

/** The worktree state and invocation I/O needed by the branch leg. */
interface BranchLegContext {
  worktreeState: WorktreeSyncState;
  worktreeAhead: number;
  worktreeBehind: number;
  branch: string | null;
  io: UserIOContext;
  output: SyncOutput;
  cwd: string;
  identity: string;
  interaction: InteractionContext;
}

async function execute(ctx: ExecuteContext): Promise<ExecutedOutcome> {
  const { decision } = ctx;

  // Only a scheduled push or fast-forward can collide with a rebase; a skip proceeds.
  if (isBranchMove(decision.worktree) && await detectRebaseBlock(ctx) !== null) {
    return executeRebaseBlocked(ctx, decision.worktree);
  }

  if (decision.worktree.kind === "skip-blocked-worktree") {
    return executeBlockedWorktree(ctx, decision.worktree);
  }

  if (decision.worktree.kind === "inbound-ff-pull") {
    return executeInboundFfPull(ctx, decision.worktree);
  }

  return executeSingleLeg(ctx);
}

async function detectRebaseBlock(
  ctx: BranchLegContext,
): Promise<PushabilityCondition | null> {
  const pushability = await runPushabilityStatus({
    exec: ctx.io.exec,
    access,
    worktreeSyncState: ctx.worktreeState,
  });
  return pushability.conditions.find((c) => c.kind === "rebase-in-progress") ?? null;
}

function executeRebaseBlocked(ctx: ExecuteContext, worktree: BranchMove): ExecutedOutcome {
  ctx.output.log.warn("Branch leg skipped: rebase in progress; complete or abort the rebase, then run `arc sync` again.");
  return {
    cell: ctx.decision.cellName,
    worktree: rebaseWorktreeRecord(worktree),
    exitCode: 1,
  };
}

/** A worktree action that moves the branch: a push, an upstream-initializing push, or an inbound fast-forward. */
type BranchMove = Extract<WorktreeAction, { kind: "push" | "push-with-upstream-init" | "inbound-ff-pull" }>;

type InboundPull = Extract<WorktreeAction, { kind: "inbound-ff-pull" }>;

function isBranchMove(worktree: StoreWorktreeAction): worktree is BranchMove {
  return worktree.kind === "push" || worktree.kind === "push-with-upstream-init" || worktree.kind === "inbound-ff-pull";
}

function rebaseWorktreeRecord(worktree: BranchMove): LegOutcomeRecord {
  return worktree.kind === "inbound-ff-pull"
    ? { action: "inbound-ff-pull", result: "blocked", detail: "rebase-in-progress" }
    : { action: "push", result: "blocked", detail: "rebase-in-progress" };
}

function executeBlockedWorktree(
  ctx: ExecuteContext,
  worktree: Extract<WorktreeAction, { kind: "skip-blocked-worktree" }>,
): ExecutedOutcome {
  ctx.output.log.warn(worktreeBlockGuidance(worktree));
  const branchLabel = worktree.branch ?? ctx.branch ?? "HEAD";
  return {
    cell: ctx.decision.cellName,
    worktree: { action: "skip", result: "blocked", detail: worktree.reason },
    exitCode: 1,
    ...(worktree.reason === "diverged"
      ? {
        reconcile: {
          ahead: worktree.ahead,
          behind: worktree.behind,
          branch: branchLabel,
        },
      }
      : {}),
  };
}

/** Replace a failed push's Git message with the push gate's refusal, when the gate recorded one for this push. */
function withGateRefusal(record: LegOutcomeRecord, gate: PushGateRefusal | null): LegOutcomeRecord {
  if (gate === null) return record;
  const detail = gate.error !== undefined
    ? `push gate could not run: ${gate.error}`
    : `push gate refused: ${gate.checks.map(check => `${check.id} ${check.outcome}`).join(", ") || "no check named"}`;
  return { ...record, detail, gate };
}

/** Render a failed worktree push, listing each refusing check with its log and retry command. */
function worktreePushFailure(record: LegOutcomeRecord): string {
  const checks = (record.gate?.checks ?? []).flatMap(check => {
    const reason = check.reason === undefined ? "" : ` (${check.reason})`;
    const log = check.logPath === undefined ? "" : `; log: ${check.logPath}`;
    return [`  ${check.id}: ${check.outcome}${reason}${log}`, ...(check.remedy === undefined ? [] : [`  Retry: ${check.remedy}`])];
  });
  return [`Worktree push failed: ${record.detail ?? "unknown failure"}`, ...checks].join("\n");
}

async function executeSingleLeg(ctx: ExecuteContext): Promise<ExecutedOutcome> {
  const { decision } = ctx;
  let worktreeRecord: LegOutcomeRecord;
  let worktreeFailed = false;

  if (decision.worktree.kind === "push" || decision.worktree.kind === "push-with-upstream-init") {
    const pushed = await pushBranch(ctx, decision.worktree);
    worktreeRecord = pushed.record;
    worktreeFailed = pushed.failed;
  } else if (decision.worktree.kind === "skip-protected-base") {
    worktreeRecord = skipProtectedBase(ctx, decision.worktree);
  } else {
    worktreeRecord = skipUnconfiguredPush(ctx);
  }

  return { cell: decision.cellName, worktree: worktreeRecord, exitCode: worktreeFailed ? 1 : 0 };
}

/** Push the worktree's branch, setting its upstream on the first push, and report a refusal with its push-gate record. */
async function pushBranch(ctx: BranchLegContext,
  worktree: Extract<WorktreeAction, { kind: "push" | "push-with-upstream-init" }>): Promise<{ record: LegOutcomeRecord; failed: boolean }> {
  const setUpstream = worktree.kind === "push-with-upstream-init";
  const pushGateId = createPushGateId();
  const result = await pushWorktreeBranch({ exec: ctx.io.exec, branch: worktree.branch, args: setUpstream ? ["-u"] : [], pushGateId });
  if (result.status === "success") {
    ctx.output.log.info(setUpstream ? `Worktree pushed with new upstream: \`${worktree.branch}\`` : `Worktree pushed: \`${worktree.branch}\``);
    return { record: { action: "push", result: "success" }, failed: false };
  }
  const gate = await readCheckoutPushGateRefusal({ git: ctx.io.exec, cwd: ctx.cwd, pushGateId });
  const record = withGateRefusal({ action: "push", result: "failed", detail: result.error.message }, gate);
  ctx.output.log.error(worktreePushFailure(record));
  return { record, failed: true };
}

async function executeInboundFfPull(
  ctx: ExecuteContext,
  worktree: InboundPull,
): Promise<ExecutedOutcome> {
  const pulled = await pullBranchInbound(ctx, worktree);
  return { cell: ctx.decision.cellName, worktree: pulled.record, exitCode: pulled.current ? 0 : 1 };
}

/** Fast-forward the worktree from origin, reporting whether it is current afterward. */
async function pullBranchInbound(ctx: BranchLegContext, worktree: InboundPull): Promise<{ record: LegOutcomeRecord; current: boolean }> {
  const { branch, remoteBranch } = worktree;
  const preHead = await resolveHeadSha(ctx.io.exec);
  const result = await executeInboundPull({ exec: ctx.io.exec, remoteBranch, policy: "always",
    isTty: ctx.interaction.terminal === "interactive", fetchTimeoutMs: DEFAULT_FETCH_TIMEOUT_MS });
  if (result.decision === "ff-pull" && result.fastForwarded) {
    await reportInboundFilesChanged(ctx, branch, result.behind, preHead);
    return { record: { action: "inbound-ff-pull", result: "success" }, current: true };
  }
  if (result.decision === "no-op") {
    ctx.output.log.info(`Worktree already current with origin/${remoteBranch}.`);
    return { record: { action: "inbound-ff-pull", result: "noop" }, current: true };
  }
  ctx.output.log.warn(inboundFailGuidance(result.decision, worktree));
  return { record: { action: "inbound-ff-pull", result: result.decision === "refuse" ? "failed" : "blocked", detail: result.decision },
    current: false };
}

/** Resolve the current HEAD sha for the post-fast-forward files-changed diff. */
async function resolveHeadSha(exec: UserIOContext["exec"]): Promise<string> {
  try {
    const { stdout } = await exec("git", ["rev-parse", "HEAD"]);
    return stdout.trim() || "HEAD";
  } catch {
    return "HEAD";
  }
}

/**
 * Emit the files-changed report after a successful inbound fast-forward so an
 * agent can re-sync its model of the working tree. The diff is best-effort: a
 * failure degrades to the commit-count headline alone.
 */
async function reportInboundFilesChanged(
  ctx: BranchLegContext,
  branch: string,
  behind: number,
  preHead: string,
): Promise<void> {
  ctx.output.log.info(`Fast-forwarded \`${branch}\` ${behind} commit(s) from origin.`);
  let files: string[];
  try {
    const { stdout } = await ctx.io.exec("git", ["diff", "--name-only", preHead, "HEAD"]);
    files = stdout.split("\n").map((line) => line.trim()).filter((line) => line !== "");
  } catch {
    return;
  }
  if (files.length > 0) {
    ctx.output.note(files.join("\n"), `${files.length} file(s) changed`);
  }
}

function inboundFailGuidance(decision: string, { branch, remoteBranch }: InboundPull): string {
  switch (decision) {
    case "refuse":
      return `Inbound fast-forward refused: working tree is dirty on \`${branch}\`. `
        + "Commit or stash before pulling.";
    case "block":
      return `Inbound fast-forward blocked: \`${branch}\` diverged from origin/${remoteBranch}. `
        + "Reconcile (rebase or merge) before pulling.";
    default:
      return `Inbound fast-forward skipped: origin/${remoteBranch} is unavailable. `
        + "Retry when the remote is reachable.";
  }
}

/** The ARC root sync runs in, or null once it has reported why sync cannot run here. */
async function prepareSyncRoot(opts: SyncOptions, output: SyncOutput, store: Store): Promise<string | null> {
  const cwd = resolveArcRoot(process.cwd());
  if (!cwd) {
    output.log.error(ARC_PROJECT_ROOT_ERROR);
    emitErrorEnvelope(opts, "no-arc-project");
    return null;
  }
  if (await preCutoverBuildSealed(cwd)) {
    output.log.error(formatError(new StoreImportedError()));
    emitErrorEnvelope(opts, "store-imported");
    return null;
  }
  await restoreSyncProjection(store, cwd, opts);
  return cwd;
}

/**
 * Emit the early-return envelope for handler paths where matrix execution
 * never started (identity unresolved, cwd not under an ARC project).
 *
 * `cell: "none"` signals the absence of a matrix decision; `reason` discriminates
 * the path. Under `--json`, writes a single JSON object to stdout to keep the
 * machine-readable contract intact (every return path emits an envelope). In
 * human mode, the upstream `output.log.error` already surfaced the diagnostic;
 * no envelope is written.
 *
 * `process.exitCode = 1` fires regardless of mode so callers detect the
 * non-zero status without parsing the envelope.
 */
function emitErrorEnvelope(
  opts: SyncOptions,
  reason: "identity-absent" | "no-arc-project" | "store-imported",
): void {
  process.exitCode = 1;
  if (opts.json === true) {
    const envelope = { cell: "none", reason, ...(reason === "store-imported" ? { refusal: storeImportedRefusal() } : {}) };
    process.stdout.write(`${JSON.stringify(envelope, null, 2)}\n`);
  }
}

/**
 * Build the dry-run envelope from the matrix decision alone — no I/O.
 *
 * Diverged cells carry the same reconcile record as runtime.
 *
 * Leg `result` is uniformly `"skipped"` with `detail: "dry-run"` since no leg
 * actually executes. Action labels are predicted from the decision so
 * consumers can read "what would have happened" without re-inspecting the
 * matrix decision.
 */
function buildDryRunOutcome(
  decision: MatrixDecision,
  branch: string | null,
): ExecutedOutcome {
  const worktreeAction = dryRunWorktreeAction(decision.worktree);
  const reconcile =
    decision.worktree.kind === "skip-blocked-worktree" && decision.worktree.reason === "diverged"
      ? {
        ahead: decision.worktree.ahead,
        behind: decision.worktree.behind,
        branch: decision.worktree.branch ?? branch ?? "HEAD",
      }
      : undefined;

  return {
    cell: decision.cellName,
    worktree: { action: worktreeAction, result: "skipped", detail: "dry-run" },
    exitCode: 0,
    ...(reconcile ? { reconcile } : {}),
  };
}

/** The worktree-leg `action` label a runtime execution would record. */
function dryRunWorktreeAction(worktree: StoreWorktreeAction): string {
  if (worktree.kind === "push" || worktree.kind === "push-with-upstream-init") return "push";
  return worktree.kind === "inbound-ff-pull" ? "inbound-ff-pull" : "skip";
}

function renderDryRunHuman(decision: MatrixDecision, output: SyncOutput): void {
  output.log.info(`Matrix decision: ${decision.cellName}`);
  output.log.info(`Worktree: ${describeWorktreeAction(decision.worktree)}`);
  output.log.info("dry-run: no pushes will fire.");
  output.outro("Done.");
}

function describeWorktreeAction(action: StoreWorktreeAction): string {
  switch (action.kind) {
    case "push":
      return `push origin ${action.branch}`;
    case "push-with-upstream-init":
      return `push -u origin ${action.branch}`;
    case "skip-not-configured":
      return "skip (push_interlock: manual)";
    case "skip-protected-base":
      return `skip (${action.base} is protected)`;
    case "skip-planning-base":
      return "skip (clean detached Planning checkout at base)";
    case "skip-blocked-worktree":
      return `skip (${action.reason}: ${action.ahead} ahead, ${action.behind} behind)`;
    case "inbound-ff-pull":
      return `inbound fast-forward origin/${action.remoteBranch}`;
  }
}

function worktreeBlockGuidance(
  action: Extract<WorktreeAction, { kind: "skip-blocked-worktree" }>,
): string {
  const branch = action.branch ?? "HEAD";
  const upstream = action.upstreamBranch ?? branch;
  switch (action.reason) {
    case "diverged":
      return `Reconcile required: \`${branch}\` diverged from origin/${upstream} `
        + `(${action.ahead} ahead, ${action.behind} behind). `
        + "Manual rebase or merge needed before pushing.";
    case "remote-ahead":
      return `Worktree push blocked: origin/${upstream} is ahead. `
        + "Fast-forward (`git pull --ff-only`) before pushing.";
    case "no-upstream":
      return `Worktree push blocked: set upstream first with \`git push -u origin ${branch}\`.`;
    case "detached-head":
      return "Worktree push blocked: HEAD is detached. Run `git switch -c <name>` to preserve HEAD, then retry `arc sync`.";
    case "no-remote":
      return "Worktree push blocked: no `origin` remote is configured.";
    case "remote-unavailable":
      return "Worktree push blocked: origin is unavailable. Retry when the remote is reachable.";
    case "branch-gone":
      return `Worktree push blocked: upstream branch deleted on origin. `
        + `Recreate the branch or remove the stale worktree before pushing.`;
    case "clean":
    case "skipped":
    case "local-ahead":
      return `Worktree push blocked: worktree state is ${action.reason}.`;
  }
}
