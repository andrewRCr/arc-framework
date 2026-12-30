/**
 * Composite `arc status` orchestrators.
 *
 * Two entry points:
 *
 * - {@link runStatus} — full-mode composite (default rendering).
 * - {@link runSessionInitStatus} — session-init-scoped composite consumed
 *   by the harness. Replaces the standalone probe invocations + two
 *   `git config` reads with a single CLI call.
 *
 * Each entry point fans out independent fallible probes through
 * `Promise.all`, carries typed failures through derived stages, then adapts
 * every present slot to the public {@link Probe} union at final composition.
 * The envelope itself never rejects on an ordinary probe failure.
 *
 * Identity/role are resolved in the handler and passed in as pointers.
 * Config settings live in arc-config.yml, identity lives in git config.
 *
 * @module
 */

import { runPausedWork } from "../../lib/session-init/paused-work.js";
import { runInboundBackPressure } from "../../lib/session-init/inbound-back-pressure.js";
import type {
  HandoffPathSet,
  HandoffSurfacePaths,
  Probe,
  RunRecoverStatusOptions,
  RunSessionHandoffStatusOptions,
  RunSessionInitStatusOptions,
  RunStatusOptions,
  SessionRecoverProbeResult,
  SessionRecoverWorktreeValue,
  SessionHandoffResult,
  SessionHandoffWorktreeValue,
  SessionInitBaseBranchSyncValue,
  SessionInitBaseDistanceValue,
  SessionInitProbeResult,
  SessionInitProbes,
  SessionInitWorktreeValue,
  StatusIdentity,
  StatusResult,
  WorktreeIdentityReading,
} from "./types.js";
import {
  buildSessionRemoteContextSlot,
  composeSlot,
  failedSlot,
  mapSlot,
  resolvedSlot,
  gatedSlot,
  safeProbe,
  SessionIdentityMissingError,
  toProbe,
  userSlot,
  type SessionResult,
} from "./result-composition.js";
import type { ActiveSessionInitResult } from "../active/types.js";
import {
  inferBaseBranchSync,
  inferBaseDistance,
  inferBranchGoneRecovery,
  inferSessionInitRecommendations,
  type BaseBranchSyncPullPolicy,
  type WorktreePullPolicy,
} from "../../lib/session-init/recommended-action.js";
import { inferRecommendedSummaryLine } from "../../lib/handoff/recommended-summary-line.js";
import {
  deriveDerivedLocusSessionGuidance,
  deriveRecoveryLocusSessionGuidance,
} from "../../lib/locus/session-guidance.js";
import type { DerivedLocusFrame } from "../../lib/locus/derived-reader.js";
import {
  deriveHandoffLocusPlan,
  type HandoffLocusPlan,
} from "../../lib/handoff/locus-plan.js";
import { resolveInFlightComposition } from "../../lib/session-init/in-flight-composition.js";
import type { DirtyStateResult } from "../../lib/git/dirty-state.js";
import { resolveLoadSetManifest } from "../../lib/load-set/projection.js";
import type { LoadSetManifest } from "../../lib/load-set/types.js";
import { deriveRecoveryLocusContext } from "../../lib/recover/locus-context.js";
function buildIdentity(identity: string | null, role: string | null): StatusIdentity {
  return { identity, role };
}

/**
 * Run the full-mode composite probe.
 *
 * Parallel orchestration via `Promise.all` over three probe slots. Identity is
 * resolved in the handler (`arc.identity`, falling back to Git `user.name`, plus `arc.role`) and passed as
 * pointers.
 */
export async function runStatus(options: RunStatusOptions): Promise<StatusResult> {
  const { identity, role, probes } = options;

  const configTask = safeProbe("config", () => probes.config());
  const activeTask = safeProbe("active", () => probes.active());
  const projectionTask = safeProbe("projection", () => probes.projection());

  const [config, active, projection] = await Promise.all([
    configTask,
    activeTask,
    projectionTask,
  ]);

  return {
    mode: "full",
    identity: buildIdentity(identity, role),
    config: toProbe(config),
    active: toProbe(active),
    projection: toProbe(projection),
  };
}

/** Run the session-init-scoped composite probe — same orchestration, scoped slot shapes. */
export async function runSessionInitStatus(
  options: RunSessionInitStatusOptions,
): Promise<SessionInitProbeResult> {
  const { identity, role, probes, workingMemoryPath } = options;

  type RawErrandState = SessionResult<
    import("../../lib/session-init/errand-state.js").ErrandStateResult
  >;

  const userTask = userSlot(identity, (id) => probes.user(id));
  const dirtyTask = safeProbe("dirty", () => probes.dirty());
  const releaseRoutingTask = safeProbe("releaseRouting", () => probes.releaseRouting());
  const remote = buildSessionRemoteContextSlot(probes.remoteContext);
  const worktreeTask = remote.run("worktree", (context) => probes.worktree(context));
  const worktreeIdentityTask = safeProbe("worktreeIdentity", () => probes.worktreeIdentity());
  const baseDistanceTask = remote.run("baseDistance", (context) => probes.baseDistance(context));
  const baseBranchSyncTask = remote.run(
    "baseBranchSync",
    (context) => probes.baseBranchSync(context),
  );
  const configTask = safeProbe("config", () => probes.config());
  const domainRulesTask = safeProbe("domainRules", () => probes.domainRules());
  const hooksPathTask = safeProbe("hooksPath", () => probes.hooksPath());
  const [
    user, worktree, dirty, releaseRouting,
    worktreeIdentitySlot, baseDistance, baseBranchSync,  config, domainRules,
    hooksPath,
  ] = await Promise.all([
    userTask,
    worktreeTask,
    dirtyTask,
    releaseRoutingTask,
    worktreeIdentityTask,
    baseDistanceTask,
    baseBranchSyncTask,
    configTask,
    domainRulesTask,
    hooksPathTask,
  ]);

  const derivedLocusState: SessionResult<DerivedLocusFrame> = identity === null
    ? failedSlot(new SessionIdentityMissingError("derivedLocusState"))
    : await safeProbe("derivedLocusState", () => probes.derivedLocusState(identity));
  const active = mapSlot(derivedLocusState, (frame) => {
    const session = projectDerivedActiveSession(frame);
    const warning = frame.active?.context.integrationBoundaryWarning;
    return warning === undefined ? session : { ...session, warnings: [...session.warnings, warning] };
  });
  const owningWorkUnitId = derivedLocusState.ok
    && derivedLocusState.value.active?.subject.kind === "work-unit"
      ? derivedLocusState.value.active.subject.key
      : null;
  const worktreeIdentity = readWorktreeIdentity(worktreeIdentitySlot);

  // the scans across other checkouts and branches run only in a confirmed primary. they follow the published worktree
  // identity, as the envelope's presence rules do, so an unknown one omits them instead of scanning from a checkout
  // that may be linked.
  const primaryCheckout = worktree.ok && worktreeIdentity.kind === "primary" ? worktreeIdentity : null;
  // the user's inbox, stale Errands, paused work and personal references are primary-only too, and need a known user
  const primaryIdentity = primaryCheckout === null ? null : identity;
  const dormantState = await probeDormantSessionState(probes, primaryIdentity, owningWorkUnitId);
  const deliveryPositionProbe = probes.deliveryPosition;
  const deliveryPosition = owningWorkUnitId === null
    ? undefined
    : deliveryPositionProbe === undefined
      ? resolvedSlot(null)
      : await remote.run(
          "deliveryPosition",
          (context) => deliveryPositionProbe(context, { workUnitId: owningWorkUnitId }),
        );

  const [errandSweep, inboxState] = primaryIdentity === null
    ? [undefined, undefined]
    : await Promise.all([
      safeProbe("errandSweep", () => probes.errandSweep(primaryIdentity)),
      safeProbe("inboxState", () => probes.inboxState(primaryIdentity)),
    ]);

  // Patch-equal supersession refinement — only meaningful when the worktree has
  // diverged from its upstream and the branch is resolvable. A single bounded
  // `git cherry` over the local-ahead set; skipped on every non-diverged resume,
  // so the common path pays nothing. `null` when not diverged or the read failed.
  const supersessionSlot =
    worktree.ok && worktree.value.state === "diverged" && worktree.value.branch !== null
      ? await remote.run(
        "supersession",
        (context) => probes.supersession(context, worktree.value.branch as string),
      )
      : undefined;
  const supersession = supersessionSlot?.ok ? supersessionSlot.value : null;

  const recommendations = composeSessionInitRecommendations({
    worktree,
    dirty,
    config,
    supersession,
  });

  const enrichedWorktree = mapSlot(worktree, (value) => ({
        ...value,
        recommendedAction: recommendations.worktree.recommendedAction,
        recommendedPromptText: recommendations.worktree.recommendedPromptText,
        identity: worktreeIdentity,
        supersession,
      } satisfies SessionInitWorktreeValue));

  // Current-locus husk/transient provenance is a linked + branchless
  // refinement, not a new sync state. Ordinary branched resumes skip the read.
  const currentHusk =
    worktreeIdentity.kind === "linked" && worktree.ok && worktree.value.branch === null
      ? await remote.run(
        "currentHusk",
        (context) => probes.currentHusk(context, worktreeIdentity.path),
      )
      : undefined;

  // Base-distance enrichment mirrors the worktree slot's shape. Its
  // recommendation is an independent advisory (behind-base reconcile offer),
  // composed straight from the slot.
  const baseDistanceRec = inferBaseDistance(baseDistance.ok ? baseDistance.value : null);
  const enrichedBaseDistance = mapSlot(baseDistance, (value) => ({
        ...value,
        recommendedAction: baseDistanceRec.recommendedAction,
        recommendedPromptText: baseDistanceRec.recommendedPromptText,
      } satisfies SessionInitBaseDistanceValue));

  // Base-branch-sync enrichment — the config-gated fast-forward freshen offer.
  // Reads `session.init_pull.base` and the probe's base checkout locus. Current
  // worktree dirt does not gate this channel (fetch-into-ref only moves a
  // non-checked-out ref); a base checked out elsewhere degrades pull/prompt
  // to a primary-aware surface.
  const baseBranchPolicy = normalizeBaseBranchSyncPolicy(
    config.ok ? config.value.settings["session.init_pull.base"] : "prompt",
  );
  const baseBranchSyncRec = inferBaseBranchSync(
    baseBranchSync.ok ? baseBranchSync.value : null,
    baseBranchPolicy,
  );
  const enrichedBaseBranchSync = mapSlot(baseBranchSync, (value) => ({
        ...value,
        recommendedAction: baseBranchSyncRec.recommendedAction,
        recommendedPromptText: baseBranchSyncRec.recommendedPromptText,
      } satisfies SessionInitBaseBranchSyncValue));

  const activePath = active.ok ? active.value.path : null;
  const activeWuName = options.stateOffBranch ? owningWorkUnitId : metaWorkUnitNameFromActive(activePath);
  const currentWuReconcile =
    active.ok
    && active.value.resolution === "single"
    && activePath !== null
    && activeWuName !== null
      ? await safeProbe("currentWuReconcile", () =>
        probes.currentWuReconcile({ slug: activeWuName, metaPath: activePath }))
      : undefined;
  const userReferenceReconcile =
    primaryIdentity !== null
      ? await remote.run("userReferenceReconcile", probes.userReferenceReconcile)
      : undefined;
  // Two-stage orchestration seam. The eager `Promise.all` above is the first
  // stage. The expensive slots below are the second: the in-flight roster fires
  // through the `gatedSlot` affordance, and the materializable-WU oracle fires
  // through an inline conditional over the shared remote context (`remote.run`).
  // Both express the same fire-or-omit shape — run the probe only when the gate
  // holds, omit the slot otherwise, with `safeProbe`'s "envelope never rejects"
  // contract preserved either way. Their
  // gating signals (worktree state, active resolution, worktree identity) are
  // produced by sibling slots in the fan-out above, so they can only resolve in
  // a second stage. On the linked-worktree resume path both gates are false, so
  // neither probe runs and resume latency is unchanged.
  //
  // The in-flight roster gates on the branch-gone, no-WU, and primary-worktree
  // arms; the primary arm fires it for the stale-worktree sweep — a main session
  // recurs often enough to bound the lingering window.
  const rosterGated =
    (worktree.ok && worktree.value.state === "branch-gone") ||
    (active.ok && active.value.resolution === "none") ||
    worktreeIdentity.kind === "primary";
  const rosterTask = gatedSlot(rosterGated, "roster", () => probes.roster());
  const roster = rosterTask === undefined ? undefined : await rosterTask;

  // Roster consumers — recovery, sweep, errand-state — thread the resolved
  // roster value (and other narrowed slots) as input, so they stay as inline
  // conditional stages rather than gated slots: a gated slot owns only the
  // fire-or-omit gate, not the cross-slot data threading these need.

  // Branch-gone recovery — a gated consumer of the roster, narrower than the
  // roster gate (branch-gone only). It consumes the roster resolved just above,
  // so one roster computation feeds every consumer and recovery fires only when
  // the worktree is branch-gone and the roster resolved.
  const rawRecovery =
    worktree.ok && worktree.value.state === "branch-gone" && roster?.ok
      ? await remote.run(
        "recovery",
        (context) => probes.recovery(context, roster.value, worktree.value.branch),
      )
      : undefined;
  const recovery = rawRecovery === undefined
    ? undefined
    : mapSlot(rawRecovery, (value) => inferBranchGoneRecovery(
      value,
      dirty.ok ? dirty.value : { state: "dirty", fileCount: 0 },
    ));

  // Residue sweep — consumes the roster in the primary worktree only.
  const sweep =
    primaryCheckout !== null && roster?.ok
      ? await remote.run(
        "sweep",
        (context) => probes.sweep(context, roster.value, primaryCheckout),
      )
      : undefined;

  const direction = owningWorkUnitId !== null || (primaryCheckout !== null && hasNothingInHand(derivedLocusState))
    ? await probeDirection(probes, owningWorkUnitId) : undefined;

  // Orphan-branch sweep — local branch hygiene from the primary worktree only.
  // It consumes no roster and performs no network operation.
  const orphanBranchSweep =
    primaryCheckout !== null
      ? await remote.run(
        "orphanBranchSweep",
        (context) => probes.orphanBranchSweep(context, primaryCheckout),
      )
      : undefined;
  const errandState: RawErrandState | undefined =
    worktree.ok && active.ok
      ? await remote.run("errandState", (context) => probes.errandState(context, {
        currentBranch: worktree.value.branch,
        hasBackingMeta: active.value.resolution === "single",
        includeDiscovery: active.value.resolution === "none",
        includeNudge: primaryCheckout !== null,
      }))
      : undefined;

  // Work-unit completion sweep — a roster consumer surfacing the operator's
  // owned in-flight (`Integrating`) WUs across the completion tail. Fires on
  // every arm where the roster resolved (primary / no-WU / branch-gone),
  // mirroring the stale-worktree sweep; the presence tier is network-free. The
  // mergeable-sharpening tier's live PR query is requested ONLY on the
  // no-active-WU arm — the same bounded network slice the materialize oracle uses.
  const workUnitState =
    roster?.ok
      ? await remote.run("workUnitState", (context) =>
        probes.workUnitState(context, {
          roster: roster.value,
          includeSharpening: active.ok && active.value.resolution === "none",
        }))
      : undefined;

  // Materializable-WU oracle slot — the discovery surface for cross-machine
  // pickup. Declared against the shared remote context and gated inline: the
  // oracle's bounded network slice runs ONLY on the no-active-WU arm, so the
  // resume path pays zero oracle cost.
  const materializableWorkUnitsTask = active.ok && active.value.resolution === "none"
    ? remote.run(
      "materializableWorkUnits",
      (context) => probes.materializableWorkUnits(context),
    )
    : undefined;
  const materializableWorkUnits = materializableWorkUnitsTask === undefined
    ? undefined
    : await materializableWorkUnitsTask;

  // Plate-balance signal — the in-flight `Class` composition over the roster
  // slice, read by next-work discovery to surface the one-line advisory when a
  // Heavy/Novel stream is already in flight. Gated to the no-active-WU arm
  // (where discovery runs) and computed synchronously from the resolved roster;
  // omitted when nothing is in flight.
  const inFlightComposition =
    active.ok && active.value.resolution === "none" && roster?.ok
      ? (resolveInFlightComposition(roster.value.entries) ?? undefined)
      : undefined;

  const derivedContext = derivedLocusState.ok
    ? derivedLocusState.value.active?.context ?? null
    : null;
  const cohortDocPath = derivedContext?.cohortDocPath ?? null;
  const loadSet: SessionResult<LoadSetManifest> = !derivedLocusState.ok
    ? failedSlot(derivedLocusState.error)
    : derivedLocusState.value.active !== null
      ? resolvedSlot(derivedLocusState.value.active.context.loadSet)
      : loadSetFromState({
      identity,
      activeWorkUnit: null,
      metaPath: null,
      sessionType: null,
      planningStage: null,
      taskListPath: null,
      cohortDocPath: null,
      cohortDoc: resolvedSlot(null),
      workingMemoryPath: workingMemoryPath ?? null,
    });
  const taskCursor = derivedContext?.taskCursor === null || derivedContext === null
    ? undefined
    : mapSlot(derivedLocusState, () => derivedContext.taskCursor as NonNullable<typeof derivedContext.taskCursor>);

  return {
    mode: "session-init",
    identity: buildIdentity(identity, role),
    derivedLocusState: toProbe(derivedLocusState),
    locusGuidance: deriveDerivedLocusSessionGuidance(toProbe(derivedLocusState)),
    user: toProbe(user),
    worktree: toProbe(enrichedWorktree),
    baseDistance: toProbe(enrichedBaseDistance),
    baseBranchSync: toProbe(enrichedBaseBranchSync),
    dirty: toProbe(dirty),
    config: toProbe(config),
    active: toProbe(active),
    domainRules: toProbe(domainRules),
    releaseRouting: toProbe(releaseRouting),
    hooksPath: toProbe(hooksPath),
    ...(currentWuReconcile !== undefined ? { currentWuReconcile: toProbe(currentWuReconcile) } : {}),
    ...(deliveryPosition !== undefined ? { deliveryPosition: toProbe(deliveryPosition) } : {}),
    ...(userReferenceReconcile !== undefined
      ? { userReferenceReconcile: toProbe(userReferenceReconcile) }
      : {}),
    ...(roster !== undefined ? { roster: toProbe(roster) } : {}),
    ...(recovery !== undefined ? { recovery: toProbe(recovery) } : {}),
    ...(sweep !== undefined ? { sweep: toProbe(sweep) } : {}),
    ...(currentHusk !== undefined ? { currentHusk: toProbe(currentHusk) } : {}),
    ...(orphanBranchSweep !== undefined ? { orphanBranchSweep: toProbe(orphanBranchSweep) } : {}),
    ...(errandSweep !== undefined ? { errandSweep: toProbe(errandSweep) } : {}),
    ...(errandState !== undefined ? { errandState: toProbe(errandState) } : {}),
    ...(workUnitState !== undefined ? { workUnitState: toProbe(workUnitState) } : {}),
    ...(materializableWorkUnits !== undefined
      ? { materializableWorkUnits: toProbe(materializableWorkUnits) }
      : {}),
    ...(inboxState !== undefined ? { inboxState: toProbe(inboxState) } : {}),
    ...dormantState,
    ...(direction !== undefined ? { direction } : {}),
    ...(inFlightComposition !== undefined ? { inFlightComposition } : {}),
    ...(cohortDocPath !== null ? { cohortDocPath } : {}),
    loadSet: toProbe(loadSet),
    ...(taskCursor !== undefined ? { taskCursor: toProbe(taskCursor) } : {}),
  };
}

/** Run the lean recover-mode composite probe. */
export async function runRecoverStatus(
  options: RunRecoverStatusOptions,
): Promise<SessionRecoverProbeResult> {
  const { identity, role, probes, workingMemoryPath } = options;

  const worktreeTask = safeProbe("worktree", () => probes.worktree());
  const worktreeIdentityTask = safeProbe("worktreeIdentity", () => probes.worktreeIdentity());
  const dirtyTask = safeProbe("dirty", () => probes.dirty());
  const configTask = safeProbe("config", () => probes.config());
  const releaseRoutingTask = safeProbe("releaseRouting", () => probes.releaseRouting());

  const [
    worktree,
    worktreeIdentitySlot,
    dirty,
    config,
    releaseRouting,
  ] = await Promise.all([
    worktreeTask,
    worktreeIdentityTask,
    dirtyTask,
    configTask,
    releaseRoutingTask,
  ]);

  const derivedLocusState: SessionResult<DerivedLocusFrame> = identity === null
    ? failedSlot(new SessionIdentityMissingError("derivedLocusState"))
    : await safeProbe("derivedLocusState", () => probes.derivedLocusState(identity));

  // Physical checkout identity remains an independent informational slot; the
  // derived frame already selected the exact entering checkout.
  const enrichedWorktree = !worktree.ok
    ? worktree
    : mapSlot(worktreeIdentitySlot, (identityValue) => ({
      ...worktree.value,
      identity: identityValue,
    } satisfies SessionRecoverWorktreeValue));

  const recoveryContext = !derivedLocusState.ok
    ? failedSlot(derivedLocusState.error)
    : composeSlot("derive-recovery-locus", "recoveryFrame", () => deriveRecoveryLocusContext({
      state: derivedLocusState.value,
      identity,
      workingMemoryPath: workingMemoryPath ?? null,
    }));
  const recoveryFrame = mapSlot(recoveryContext, (value) => value.frame);
  const loadSet = mapSlot(recoveryContext, (value) => value.loadSet);
  const taskCursor = recoveryContext.ok && recoveryContext.value.taskCursor !== null
    ? mapSlot(recoveryContext, (value) => value.taskCursor as NonNullable<typeof value.taskCursor>)
    : undefined;

  return {
    mode: "recover",
    identity: buildIdentity(identity, role),
    derivedLocusState: toProbe(derivedLocusState),
    locusGuidance: deriveRecoveryLocusSessionGuidance(toProbe(derivedLocusState)),
    recoveryFrame: toProbe(recoveryFrame),
    worktree: toProbe(enrichedWorktree),
    dirty: toProbe(dirty),
    config: toProbe(config),
    releaseRouting: toProbe(releaseRouting),
    loadSet: toProbe(loadSet),
    ...(taskCursor !== undefined ? { taskCursor: toProbe(taskCursor) } : {}),
  };
}

/**
 * The active work unit's name from its meta path (`…/meta-<name>.md`), or
 * `null` when no single active meta resolved.
 */
function metaWorkUnitNameFromActive(path: string | null): string | null {
  if (path === null) return null;
  const match = /(?:^|\/)meta-(.+)\.md$/u.exec(path);
  return match?.[1] ?? null;
}

export function projectDerivedActiveSession(frame: DerivedLocusFrame): ActiveSessionInitResult {
  const context = frame.active?.context ?? null;
  if (context === null) {
    return {
      mode: "session-init",
      layout: "full",
      resolution: "none",
      path: null,
      candidates: [],
      sessionType: null,
      currentWorkflow: null,
      planningStage: null,
      integrationBoundary: null,
      warnings: [],
    };
  }
  return {
    mode: "session-init",
    layout: "full",
    resolution: "single",
    path: context.metaPath,
    candidates: [],
    taskListPath: context.taskListPath,
    sessionType: context.sessionType,
    currentWorkflow: context.workflow,
    planningStage: context.stage,
    integrationBoundary: context.integrationBoundary ?? null,
    warnings: [],
  };
}

function loadSetFromState(options: {
  identity: string | null;
  activeWorkUnit: string | null;
  metaPath: string | null;
  sessionType: ActiveSessionInitResult["sessionType"];
  planningStage: ActiveSessionInitResult["planningStage"];
  taskListPath: string | null;
  cohortDocPath: string | null;
  cohortDoc: SessionResult<string | null>;
  workingMemoryPath: string | null;
}): SessionResult<ReturnType<typeof resolveLoadSetManifest>> {
  if (!options.cohortDoc.ok) return failedSlot(options.cohortDoc.error);
  return composeSlot("resolve-load-set", "loadSet", () => resolveLoadSetManifest({
    identity: options.identity,
    activeWorkUnit: options.activeWorkUnit,
    metaPath: options.metaPath,
    sessionType: options.sessionType,
    planningStage: options.planningStage,
    taskListPath: options.taskListPath,
    cohortDocPath: options.cohortDocPath,
    workingMemoryPath: options.workingMemoryPath,
  }));
}

/**
 * Compose recommendations from resolved probe slots. Withhold offers when a
 * required input fails, while preserving orientation for resolved worktree
 * states. Probe-failure diagnostics remain separate from passive guidance.
 */
function composeSessionInitRecommendations(slots: {
  worktree: SessionResult<
    import("../../lib/git/worktree-sync.js").WorktreeSyncStatusResult
    | import("../../lib/git/worktree-sync.js").WorktreeSnapshotAnalysisResult
  >;
  dirty: SessionResult<DirtyStateResult>;
  config: SessionResult<import("../config/types.js").ConfigSessionInitResult>;
  supersession: import("../../lib/git/supersession.js").SupersessionResult | null;
}): ReturnType<typeof inferSessionInitRecommendations> {
  if (!slots.worktree.ok || !slots.dirty.ok || !slots.config.ok) {
    const surfaceWorktree = slots.worktree.ok
      && ["remote-ahead", "local-ahead", "diverged", "branch-gone", "remote-unavailable"].includes(slots.worktree.value.state);
    return {
      worktree: { recommendedAction: surfaceWorktree ? "surface" : "skip", recommendedPromptText: "" },
    };
  }
  const settings = slots.config.value.settings;
  return inferSessionInitRecommendations({
    worktree: slots.worktree.value,
    worktreePullPolicy: normalizeWorktreePolicy(settings["session.init_pull.worktree"]),
    dirty: slots.dirty.value,
    supersession: slots.supersession,
  });
}

function normalizeWorktreePolicy(raw: string): WorktreePullPolicy {
  return raw === "manual" ? "manual" : "prompt";
}

function normalizeBaseBranchSyncPolicy(raw: string): BaseBranchSyncPullPolicy {
  if (raw === "manual") return "manual";
  if (raw === "always") return "always";
  return "prompt";
}

/**
 * Run the session-handoff composite probe.
 *
 * Self-contained envelope for the arc-handoff workflow. Fans out the active
 * slots in parallel; per-slot failures wrap into `Probe` errors so the
 * envelope itself never rejects. Identity is resolved in the handler and
 * passed in as pointers; when `identity` is `null` the user
 * slot short-circuits without invoking its probe.
 */
export async function runSessionHandoffStatus(
  options: RunSessionHandoffStatusOptions,
): Promise<SessionHandoffResult> {
  const { identity, role, probes } = options;

  const userTask = userSlot(identity, (id) => probes.user(id));
  const worktreeTask = safeProbe("worktree", () => probes.worktree());
  const worktreeIdentityTask = safeProbe("worktreeIdentity", () => probes.worktreeIdentity());
  const dirtyTask = safeProbe("dirty", () => probes.dirty());
  const releaseRoutingTask = safeProbe("releaseRouting", () => probes.releaseRouting());
  const syncInterlockTask = safeProbe("syncInterlock", () => probes.syncInterlock());
  const headTask = safeProbe("head", () => probes.head());
  const pushabilityTask = safeProbe("pushability", () => probes.pushability());
  const restateCandidatesTask = safeProbe("restateCandidates", () => probes.restateCandidates());
  const inboxStateTask = identity === null
    ? null
    : safeProbe("inboxState", () => probes.inboxState(identity));
  // Surface resolution stays inside the composite: rejections become pathSet
  // probe errors rather than aborting the envelope before other slots resolve.
  // The options union requires a resolver whenever identity is non-null, so a
  // successful pathSet never silently nulls identity-global paths for lack of one.
  const surfacesTask = identity === null
    ? Promise.resolve(resolvedSlot(null as HandoffSurfacePaths | null))
    : safeProbe("pathSet", () => options.resolveHandoffSurfaces());

  const [
    user, worktree, worktreeIdentitySlot, dirty, releaseRouting,
    syncInterlock, head, pushability, restateCandidates, inboxState, surfaces,
  ] = await Promise.all([
    userTask,
    worktreeTask,
    worktreeIdentityTask,
    dirtyTask,
    releaseRoutingTask,
    syncInterlockTask,
    headTask,
    pushabilityTask,
    restateCandidatesTask,
    inboxStateTask,
    surfacesTask,
  ]);

  const derivedLocusState = identity === null
    ? failedSlot(new SessionIdentityMissingError("derivedLocusState"))
    : await safeProbe("derivedLocusState", () => probes.derivedLocusState(identity));
  const active = mapSlot(derivedLocusState, projectDerivedActiveSession);

  const enrichedWorktree = mapSlot(worktree, (value) => ({
    ...value,
    identity: readWorktreeIdentity(worktreeIdentitySlot),
  } satisfies SessionHandoffWorktreeValue));

  const branch = worktree.ok ? worktree.value.branch : null;
  const handoffActiveWuName = derivedLocusState.ok
    ? derivedLocusState.value.active?.subject.key ?? null
    : null;
  const recommendedSummaryLine = worktree.ok
    ? inferRecommendedSummaryLine({
      context: "sync-skipped",
      worktreeState: worktree.value.state,
      ahead: worktree.value.ahead,
      behind: worktree.value.behind,
      branch,
      unpushedN: worktree.value.ahead,
    })
    : null;
  const handoffLocus: SessionResult<HandoffLocusPlan> = !derivedLocusState.ok
    ? failedSlot(derivedLocusState.error)
    : composeSlot("derive-handoff-locus", "handoffLocus", () => deriveHandoffLocusPlan(derivedLocusState.value));

  const pathSet = composeHandoffPathSet({
    surfaces,
    activeWuName: handoffActiveWuName,
  });

  return {
    mode: "session-handoff",
    identity: buildIdentity(identity, role),
    derivedLocusState: toProbe(derivedLocusState),
    locusGuidance: deriveDerivedLocusSessionGuidance(toProbe(derivedLocusState)),
    handoffLocus: toProbe(handoffLocus),
    branch,
    dirty: toProbe(dirty),
    worktree: toProbe(enrichedWorktree),
    user: toProbe(user),
    syncInterlock: toProbe(syncInterlock),
    active: toProbe(active),
    head: toProbe(head),
    pushability: toProbe(pushability),
    restateCandidates: toProbe(restateCandidates),
    releaseRouting: toProbe(releaseRouting),
    ...(inboxState !== null ? { inboxState: toProbe(inboxState) } : {}),
    pathSet,
    recommendedSummaryLine,
  };
}

/**
 * Compose the handoff pathSet probe from resolved surfaces + active WU.
 * Surface resolution failures pass through as `ok: false`; absent surfaces
 * (identity null only — the options union requires a resolver otherwise)
 * yield null paths without erroring.
 */
function composeHandoffPathSet(options: {
  surfaces: SessionResult<HandoffSurfacePaths | null>;
  activeWuName: string | null;
}): Probe<HandoffPathSet> {
  if (!options.surfaces.ok) {
    // Map surface-resolution failure into the pathSet probe without widening
    // the success value type through toProbe's generic.
    return {
      ok: false,
      error: {
        kind: "runtime",
        message: options.surfaces.error.message,
      },
    };
  }
  const surfaces = options.surfaces.value;
  if (surfaces === null) {
    return { ok: true, value: { sessionNotes: null, workingMemory: null, workingMemoryCheckout: null } };
  }
  return toProbe(composeSlot("compose-handoff-path-set", "pathSet", () => ({
    sessionNotes: options.activeWuName !== null
      ? surfaces.sessionNotesPath(options.activeWuName)
      : null,
    workingMemory: surfaces.workingMemoryPath,
    workingMemoryCheckout: surfaces.workingMemoryCheckout,
  })));
}


/** a failed identity probe reads as unknown, so it neither masks the worktree slot nor passes for a primary */
function readWorktreeIdentity(slot: SessionResult<WorktreeIdentityReading>): WorktreeIdentityReading {
  return slot.ok ? slot.value : { kind: "unknown" };
}

async function probeDormantSessionState(
  probes: SessionInitProbes,
  checkoutIdentity: string | null,
  workUnitId: string | null,
): Promise<Pick<SessionInitProbeResult, "pausedWork" | "inboundBackPressure">> {
  const [pausedWork, inboundBackPressure] = await Promise.all([
    checkoutIdentity === null ? undefined : safeProbe("pausedWork", () =>
      probes.pausedWork === undefined ? Promise.resolve(runPausedWork()) : probes.pausedWork(checkoutIdentity)),
    workUnitId === null ? undefined : safeProbe("inboundBackPressure", () =>
      probes.inboundBackPressure === undefined ? Promise.resolve(runInboundBackPressure()) : probes.inboundBackPressure(workUnitId)),
  ]);
  return {
    ...(pausedWork !== undefined ? { pausedWork: toProbe(pausedWork) } : {}),
    ...(inboundBackPressure !== undefined ? { inboundBackPressure: toProbe(inboundBackPressure) } : {}),
  };
}

/** whether a session's checkout has no design unit and no Errand as its subject */
function hasNothingInHand(slot: SessionResult<DerivedLocusFrame>): boolean {
  const entering = slot.ok ? slot.value.entering : null;
  return entering?.kind === "selected" && ["free-primary", "unmanaged-checkout", "retired"].includes(entering.row.kind);
}

/** the order's slot, or undefined when the order says nothing. an empty slot would tell a project that keeps no order about
 * one. */
async function probeDirection(probes: SessionInitProbes, workUnitId: string | null): Promise<SessionInitProbeResult["direction"]> {
  const probe = probes.direction;
  if (probe === undefined) return undefined;
  const slot = await safeProbe("direction", () => probe(workUnitId));
  if (!slot.ok) return toProbe(slot);
  return slot.value === null ? undefined : { ok: true, value: slot.value };
}
