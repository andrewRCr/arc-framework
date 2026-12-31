/** Materialization requested by a spawn through its command's selected engine. */
import type { ProjectionCommandInput } from "./engine.js";
import { projectionProcessState } from "./process-state.js";
import { createProjectionEnginePorts } from "./engine-ports.js";
import { canonicalCheckout } from "./checkout-identity.js";
import { locateProjection } from "./location.js";
import { withProjectionFanOutLock } from "./fan-out-lock.js";
import { readProjectionConfiguration } from "./configuration.js";
import { observeProjectionConfiguration } from "./command-configuration.js";
import { bindProjectionRoot } from "./engine-binding.js";
import { resolveProjectionActor } from "./engine-actor.js";
import { createHistoryMemo } from "./base-recovery.js";
import { materializeProjectionRoot } from "./materialization.js";
import { commitProjectionIndex, readProjectionIndex } from "./index-file.js";
import { refreshHeldProjectionRoot, type HeldProjectionRefresh } from "./held-refresh.js";
import type { ProjectionRootState } from "./process-state.js";
import type { ProjectionLockResult } from "./lock.js";
import { findTrackedStateRefusal } from "../selection.js";
import { readVersionWithDocuments } from "../documents.js";
import { StandingDocuments } from "./standing-documents.js";

/** Run a bound spawn request; a process with no root hook remains dark. */
export async function materializeSpawnedProjection(checkout: string): Promise<void> {
  // Spell the checkout first, so the bound request belongs to the process state it writes.
  const key = await canonicalCheckout(checkout);
  const materialize = projectionProcessState().materializeSpawn;
  if (materialize !== null) await materialize(key);
}

/** Bind after command start, which resets process state, retaining the command's selected store. */
export function bindSpawnMaterialization(command: ProjectionCommandInput): void {
  if (!command.store.capabilities.stateOffBranch || command.skipProjection || command.trackedState !== undefined) return;
  // The command's configuration is keyed by the spelling its start took.
  const state = projectionProcessState();
  const input = { ...command, checkout: state.command?.checkout ?? command.checkout };
  state.materializeSpawn = async checkout => {
    try { await materializeSpawn(input, checkout); }
    catch (error) { reportFailure(checkout, error instanceof Error ? error.message : String(error)); }
  };
}

async function materializeSpawn(input: ProjectionCommandInput, checkout: string): Promise<void> {
  const ports = input.ports?.() ?? createProjectionEnginePorts(checkout);
  const refusal = await findTrackedStateRefusal((cmd, args, options) => ports.exec(cmd, args, { ...options, cwd: checkout }));
  if (refusal !== null) { reportFailure(checkout, refusal.condition, refusal.remedy.text); return; }
  const location = await locateProjection(checkout, ports);
  // Only the command's own checkout may delete a mismatched partition; another worktree keeps it for its own start.
  const invalidatePartition = projectionProcessState().command?.checkout === checkout;
  const result = await withProjectionFanOutLock(location, async session => {
    const configuration = await readProjectionConfiguration(ports.exec, checkout);
    if (configuration.identity.status !== "identified") return;
    const command = await observeProjectionConfiguration(input.checkout, () => readProjectionConfiguration(ports.exec, input.checkout));
    if (command.identity.status !== "identified" || command.identity.identity !== configuration.identity.identity) return;
    const version = await readVersionWithDocuments(input.store);
    if (version.status === "refused") { reportFailure(checkout, version.refusal.condition, version.refusal.remedy.text); return; }
    const state = projectionProcessState();
    state.history ??= createHistoryMemo(input.store);
    const previous = state.roots.get(checkout);
    const root = await bindProjectionRoot({ ...input, checkout, ports, location, configuration, session, register: true, unsent: previous?.unsent,
      history: state.history, actor: await resolveProjectionActor(ports, location, configuration.identity.identity) });
    root.copies.push(...previous?.copies ?? []);
    root.removals.push(...previous?.removals ?? []);
    root.discovered.push(...previous?.discovered ?? []);
    root.changed = previous?.changed ?? false;
    root.spawned = true;
    try {
      const disk = await readProjectionIndex(location, true, { groups: "walked" });
      // A worktree the command created lays its documents at its own first command, with its own build.
      const documents = invalidatePartition && version.result.documents
        ? await StandingDocuments.read(location, configuration.identity.identity, version.result.documents) : undefined;
      if (disk.kind === "index") {
        await refreshSpawnedRoot(root, { source: input.store, configuration, version: version.result.version, index: disk.index, documents });
        return;
      }
      const materialized = await materializeProjectionRoot({ root, source: input.store, configuration, version: version.result.version, documents,
        index: null, recovered: disk.header });
      if (materialized.kind === "refused") root.context.report?.({ path: checkout, copy: null, mark: materialized.mark });
    } finally { root.checkpoint = null; }
  }, { invalidatePartition, ...(ports.maxWaitMs === undefined ? {} : { maxWaitMs: ports.maxWaitMs }) }, ports.lock);
  if (result.status !== "done") reportFailure(checkout, leaseFailure(result));
}

function leaseFailure(result: Exclude<ProjectionLockResult<unknown>, { status: "done" }>): string {
  if (result.status === "lost") return `Projection materialization lost its lease: ${result.report}`;
  if (result.status === "mismatch") return `Projection materialization found a mismatched index partition: ${result.report}`;
  if (result.status === "unwritable") return `Projection materialization cannot take its lease: ${result.report}`;
  return `Projection materialization could not acquire its lease (${result.status}).`;
}

/** A checkout that already holds a usable index takes what the store changed since its state, never a full lay. */
async function refreshSpawnedRoot(root: ProjectionRootState, held: Omit<HeldProjectionRefresh, "root" | "refused">): Promise<void> {
  const index = await refreshHeldProjectionRoot({ ...held, root, refused: (reason, remedy) => {
    root.context.report?.({ path: root.checkout, copy: null, mark: { reason: `Projection ignore guard refused: ${reason}`, remedy: { text: remedy } } });
  } });
  await commitProjectionIndex({ location: root.location, checkout: root.checkout, index, checkpoint: root.context.checkpoint });
  await held.documents?.save(root.context.checkpoint);
  root.ready = true;
}

function reportFailure(checkout: string, reason: string, remedy = "Retry an ARC command in the spawned worktree to materialize its projection."): void {
  projectionProcessState().diagnostics.push({ path: checkout, copy: null, mark: { reason, remedy: { text: remedy } } });
}
