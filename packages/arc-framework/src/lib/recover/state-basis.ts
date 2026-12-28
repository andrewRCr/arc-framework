/** Recovery state-baseline replacement, independent of retained code evidence. */
import type { CompactionSeed } from "../compaction-seed/schema.js";
import type { RecoveryAuditProbeState } from "./audit.js";
import type { Store } from "../store/contract.js";
import { bindStoreSyncPort, type StoreSyncPort } from "../store/operational-sync.js";
import { readStateHistory, StateHistoryRefusal } from "../handoff/state-history.js";
import { CompactionSeedSchema } from "../compaction-seed/schema.js";
import { identifyWorkUnitArtifactPath } from "../layout/index.js";
import { anchorParentPath, resolveRecoveryParentContext, type RecoveryLocusFrame } from "./locus-context.js";
import type { StateVersion } from "../store/identity.js";

type RecoveryBasisProbe = Pick<RecoveryAuditProbeState, "recoveryFrame" | "loadSet" | "taskCursor">
  & Partial<Pick<RecoveryAuditProbeState, "derivedLocusState">>;

/** State continuity outcome reported alongside the read-only audit. */
export interface RecoveryStateBasis { seed: CompactionSeed; rebuilt: boolean }
/** Resolve the state baseline while retaining all original code and subject evidence.
 * @param input - Seed, fresh recovery subject, selected store and history synchronization.
 * @returns Seed used in memory by this audit; never writes the original seed.
 */
export async function resolveRecoveryStateBasis(input: { seed: CompactionSeed; recover: RecoveryBasisProbe; store: Store; sync?: StoreSyncPort; currentStateVersion?: StateVersion | null }): Promise<RecoveryStateBasis> {
  const { seed, store, recover } = input;
  if (!store.capabilities.stateOffBranch) return { seed, rebuilt: false };
  const sync = input.sync ?? bindStoreSyncPort(store);
  const current = input.currentStateVersion === undefined ? await readStateHistory(() => store.version(), sync) : input.currentStateVersion;
  if (current === null) throw new Error("Recovery has no operational snapshot anchor. Repair state availability and retry recovery.");
  if (seed.stateVersion !== null) {
    const from = seed.stateVersion;
    try {
      await readStateHistory(() => store.changes({ from, to: current, references: [] }), sync);
      return { seed, rebuilt: false };
    } catch (error) {
      // a record that went back since holds no comparable baseline, and each command already names its lost saves
      if (!(error instanceof StateHistoryRefusal) || !["state-unresolvable", "record-rolled-back"].includes(error.refusal.code)) throw error;
    }
  }
  const frame = requireOriginalSubject(seed, recover);
  if (!recover.loadSet.ok) throw new Error(`Cannot rebuild recovery load set: ${recover.loadSet.error.message}`);
  const cursor = recover.taskCursor;
  if (cursor !== undefined && (!cursor.ok || cursor.value.status === "missing" || cursor.value.status === "malformed")) {
    throw new Error("Cannot rebuild recovery state without a readable task cursor. Repair the task list and retry recovery.");
  }
  return { rebuilt: true, seed: CompactionSeedSchema.parse({ ...seed, stateVersion: current, loadSet: recover.loadSet.value,
    currentWorkflow: frame.workflow, sessionType: frame.sessionType,
    taskCursor: cursor?.ok === true && cursor.value.status === "found" ? cursor.value.cursor : null }) };
}

function requireOriginalSubject(seed: CompactionSeed, recover: RecoveryBasisProbe): RecoveryLocusFrame {
  if (!recover.recoveryFrame.ok) throw new Error(`Cannot rebuild recovery state: ${recover.recoveryFrame.error.message}`);
  const frame = recover.recoveryFrame.value;
  if (frame.checkoutPath !== seed.locus.checkoutPath || frame.parentCheckoutPath !== seed.locus.parentCheckoutPath
    || frame.checkoutPath !== seed.repoRoot) throw new Error("Cannot rebuild recovery state in another checkout. Resume in the seed's original checkout.");
  if (seed.activeWorkUnit === null && frame.kind === "resolved" && frame.subject.kind === "work-unit") {
    throw new Error(`The seed held no design unit, but this checkout now holds '${frame.subject.key}'.`
      + " Start a fresh ARC session for that design unit,"
      + " or restore the original checkout context and retry recovery.");
  }
  const sameWorkUnit = frame.kind === "resolved" && frame.subject.kind === "work-unit" && frame.subject.key === seed.activeWorkUnit;
  const parent = recover.derivedLocusState?.ok === true ? resolveRecoveryParentContext(recover.derivedLocusState.value, frame) : null;
  const parentMetas = recover.loadSet.ok ? recover.loadSet.value.entries.flatMap(entry => {
    if (parent !== null && frame.parentCheckoutPath !== null
      && entry.path === anchorParentPath(frame.parentCheckoutPath, parent.metaPath)) return [parent.workUnit];
    const artifact = identifyWorkUnitArtifactPath(entry.path);
    return artifact?.artifact === "meta" ? [artifact.slug] : [];
  }) : [];
  if (seed.activeWorkUnit === null && parentMetas.length > 0) {
    throw new Error("The seed held no design unit, but this transient now inherits a design unit."
      + " Start a fresh ARC session for that context, or restore the original parent context and retry recovery.");
  }
  const cursorlessParent = frame.kind === "resolved" && frame.subject.kind !== "work-unit" && frame.sessionType === "execution"
    && recover.taskCursor?.ok === true && recover.taskCursor.value.status === "no-open-task";
  if (cursorlessParent && (parent?.workflow !== "verify-work-unit" || parent.taskCursor?.status !== "no-open-task")) {
    throw new Error("Cannot rebuild cursorless recovery without its exact verification parent. Repair the parent context, then retry recovery.");
  }
  const sameParentContext = frame.kind === "resolved" && frame.subject.kind !== "work-unit"
    && seed.locus.parentCheckoutPath !== null && parentMetas.length === 1 && parentMetas[0] === seed.activeWorkUnit
    && (recover.derivedLocusState === undefined || parent?.workUnit === seed.activeWorkUnit);
  if (seed.activeWorkUnit !== null && !sameWorkUnit && !sameParentContext) {
    throw new Error(`Cannot rebuild recovery state for a different subject. Resume the seed's subject ${seed.activeWorkUnit}.`);
  }
  return frame;
}
