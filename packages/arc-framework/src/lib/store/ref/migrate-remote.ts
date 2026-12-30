/** Move a project's state between remotes: copy, forward, switch, and delete the source, restartable from its record. */
import type { PersonalMoveAuthority } from "../personal-move.js";
import { confirmPersonalMove, PersonalMoveRefusal } from "./personal-move.js";
import type { Store } from "../contract.js";
import type { MigrateReport, StoreMigrateResult } from "../commands.js";
import type { RefBackendContext } from "./context.js";
import { readRefDesignation } from "./designation.js";
import { captureLiteralMoveRemote, captureMoveRemote, sharesMoveUrl, resolveBackingTarget } from "./migrate-remote-target.js";
import { migrationCodeContext, type MoveRemote, type MoveTransports, type RecordedRemote } from "./migrate-record.js";
import { readRefRepository } from "./repository.js";
import { publisherLayout } from "./layout-state.js";
import { readSyncRefs } from "./sync-graph.js";
import { fetchLayoutObjects } from "./migrate-layout-build.js";
import { copyRemoteMove, clearUnrecordedGathering, prepareRemoteGathering, remoteCopyReport, type RemoteCopy } from "./migrate-remote-copy.js";
import { deleteRemoteSource } from "./migrate-remote-delete.js";
import { forwardRemoteMove } from "./migrate-remote-forward.js";
import { switchRemoteMove, remoteSwitchComplete, remoteSwitchUndo } from "./migrate-remote-switch.js";
import { switchBegun, undoSwitch } from "./migrate-switch-undo.js";
import { MigrationRefusal } from "./migrate-refusal.js";
import { describeEndedRemoteMove, endRemoteMove, type EndedSwitch } from "./migrate-remote-end.js";
import { FORWARDING_REF } from "./forwarding-record.js";
import { appendCleanupReport } from "./migrate-cleanup-report.js";

/** Copy under the caller's move lock and retain the exact record until forwarding and switching finish. */
export async function moveRefRemote(context: RefBackendContext, store: Store, to?: string, trial = false, resume?: RecordedRemote, authority?: PersonalMoveAuthority): Promise<StoreMigrateResult> {
  const code = await migrationCodeContext(context);
  try { return await performRemoteMove(context, code, store, to, trial, resume, authority); }
  catch (error) {
    if (!(error instanceof PersonalMoveRefusal)) await clearUnrecordedGathering(code);
    if (!(error instanceof MigrationRefusal)) throw error;
    return { status: "refused", refusal: error.refusal };
  }
}

async function performRemoteMove(context: RefBackendContext, code: RefBackendContext, store: Store,
  to: string | undefined, trial: boolean, resume: RecordedRemote | undefined, authority: PersonalMoveAuthority | undefined): Promise<StoreMigrateResult> {
  const capture = () => resolveMoveRemotes(context, code, to);
  const initial = resume?.record ?? await capture();
  const transports = resume || trial ? initial : await confirmPersonalMove(context, initial, capture, authority);
  if (!resume && !trial) await prepareRemoteGathering(code);
  if (to && resume && ![transports.destination.name, transports.destination.url].includes(to)) return unfinishedMove(transports.destination.name);
  const physical = await readRefRepository(context);
  const local = await readSyncRefs(physical, "refs/arc/project/registry");
  await fetchLayoutObjects(code, physical.repository?.gitDir ?? physical.repository?.commonDir ?? "", local);
  const active = resume;
  if (!trial && active && await remoteSwitchComplete(context, active)) return finishRemoteMove(code, active);
  return runRemoteMoveRounds(context, code, store, transports, local, trial, active);
}

/** Rounds a move runs before stopping, since only competing moves restart one and none outlasts this many. */
const MOVE_ROUNDS = 8;

async function runRemoteMoveRounds(context: RefBackendContext, code: RefBackendContext, store: Store,
  transports: MoveTransports, local: ReadonlyMap<string, string>, trial: boolean, active?: RecordedRemote): Promise<StoreMigrateResult> {
  for (let round = 0; round < MOVE_ROUNDS; round++) {
    const copied = await copyRemoteMove(code, transports, local, trial, active);
    if (trial) return remoteMoveTrial(context, code, copied, active !== undefined);
    const settled = await settleRemoteRound(context, code, store, copied);
    if ("status" in settled) return settled;
    active = settled.recorded;
  }
  throw restartingMove(transports);
}

/** A copied round finishes the move, ends it overtaken, or restarts it holding its record. */
async function settleRemoteRound(context: RefBackendContext, code: RefBackendContext, store: Store,
  copied: RemoteCopy): Promise<StoreMigrateResult | { recorded: RecordedRemote }> {
  const recorded = copied.recorded;
  if (!recorded) throw new Error("A copied remote move has no record");
  if (copied.ended) {
    const ended = await endRemoteMove(code, recorded, copied, async () => undoSwitch(context, store, remoteSwitchUndo(recorded)));
    return ended ? { status: "ok", result: ended } : { recorded };
  }
  if (await forwardRemoteMove(code, copied) === "restart") return { recorded };
  await switchRemoteMove(context, store, recorded);
  return finishRemoteMove(code, recorded);
}

async function remoteMoveTrial(context: RefBackendContext, code: RefBackendContext, copy: RemoteCopy, recorded: boolean): Promise<StoreMigrateResult> {
  if (!recorded) await prepareRemoteGathering(code);
  if (copy.ended && copy.recorded) return { status: "ok", result: describeEndedRemoteMove(copy.recorded, copy, await trialEnd(context, copy.recorded), true) };
  return { status: "ok", result: trialRemoteReport(copy) };
}

async function trialEnd(context: RefBackendContext, recorded: RecordedRemote): Promise<EndedSwitch> {
  if (await remoteSwitchComplete(context, recorded)) return "after";
  return await switchBegun(context, recorded) ? "during" : "before";
}

async function resolveMoveRemotes(context: RefBackendContext, code: RefBackendContext, to?: string): Promise<MoveTransports> {
  const designation = await readRefDesignation(context), source = designation.pushes[0];
  if (!source || designation.pushes.length !== 1) throw new MigrationRefusal({ code: "no-state-remote", class: "recoverable",
    condition: "This clone has no single state remote to move from.", remedy: { text: "Designate a code repository remote with arc store remote <remote> push, or change the backing pointer and run arc store remote backing push, then retry --to." } });
  if (!to) throw new Error("An unrecorded remote move requires a destination");
  const target = resolveBackingTarget(to, to === "backing" ? await context.backingRepository() : null);
  const candidate = designation.codeRemotes.find(remote => remote.name !== "backing" && remote.name === to);
  const destination: MoveRemote = candidate ? await captureMoveRemote(context, code, candidate) : await captureLiteralMoveRemote(code, target);
  const captured = await captureMoveRemote(context, code, source);
  if (sharesMoveUrl(captured, destination)) throw new MigrationRefusal({ code: "request-invalid", class: "terminal",
    condition: "The source and destination resolve to the same state remote.", remedy: { text: "Choose a different remote or run arc store migrate with no target to reconcile this clone's layout." } });
  const physical = await readRefRepository(context);
  return { source: captured, destination, sourceLayout: physical.repository?.gitDir ? "separate" : "default",
    destinationLayout: publisherLayout(destination, designation.codeRemote) };
}

function restartingMove({ source, destination }: MoveTransports): MigrationRefusal {
  return new MigrationRefusal({ code: "move-unfinished", class: "recoverable",
    condition: `The move ran ${MOVE_ROUNDS} rounds without its forwarding record landing at ${source.fetchUrl}; ${destination.fetchUrl} may be that repository under another URL, or other moves keep writing there.`,
    remedy: { text: "Where the destination is the source repository, end the recorded move with arc store migrate --leave-source; otherwise retry arc store migrate.",
      argv: ["arc", "store", "migrate", "--leave-source"] } });
}

function unfinishedMove(destination: string): Extract<StoreMigrateResult, { status: "refused" }> {
  return { status: "refused", refusal: { code: "move-unfinished", class: "recoverable", condition: `A remote move to ${destination} is recorded; finish it before choosing another destination.`,
    remedy: { text: "Run arc store migrate to finish the recorded move.", argv: ["arc", "store", "migrate"] } } };
}

function pointerFollowNotice(): { condition: string } {
  return { condition: "Teammates follow this move once the tracked pointer's change reaches them as code. "
    + "Later publication stops at the old remote; already published state is not unpublished. "
    + "A push composed before the switch, including one already in flight in another worktree, may land after "
    + "the move's last listing and stay on the old remote until a follow answering push clears it." };
}

function trialRemoteReport(copy: RemoteCopy): MigrateReport {
  const source = new Map([...copy.source].filter(([ref]) => ref !== FORWARDING_REF));
  const cleanup: MigrateReport["refs"] = remoteCopyReport(source, new Map(), []).refs.map(row => ({ ...row, action: "delete" }));
  // Forwarding versions the source registry independently, so cleanup merges it into the destination's move version.
  if (source.has("refs/arc/project/registry")) cleanup.unshift({ ref: "refs/arc/project/registry", scope: "project", action: "merge" });
  const report = { ...copy.report, refs: [...copy.report.refs], notices: [...copy.report.notices, pointerFollowNotice()] };
  appendCleanupReport(report, { refs: cleanup, notices: [] });
  return report;
}

async function finishRemoteMove(code: RefBackendContext, recorded: RecordedRemote): Promise<StoreMigrateResult> {
  const deleted = await deleteRemoteSource(code, recorded);
  return { status: "ok", result: { ...deleted, notices: [...deleted.notices, pointerFollowNotice()] } };
}
