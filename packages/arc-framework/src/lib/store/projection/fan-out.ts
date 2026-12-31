/** Refresh eligible worktree projections in bounded, command-owned rounds after landed store operations. */
import { interpretProjectionView } from "./view-settings.js";
import { needsProjectionReprojection, projectionSettings } from "./settings.js";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createProjectionProtectionEvidence, type ProjectionProtectionEvidence } from "./protection-evidence.js";
import { readGitDirectories } from "../../git/directories.js";
import { createCheckoutObservation } from "../../locus/checkout-observation.js";
import type { RecordReference, StateVersion } from "../identity.js";
import { findTrackedStateRoots } from "../selection.js";
import type { ProjectionCommandInput } from "./engine.js";
import type { ProjectionEnginePorts } from "./engine-ports.js";
import { PROJECTION_STATE_FOLDER, type ProjectionLocation } from "./location.js";
import { projectionProcessState, type FanOutScope, type ProjectionRootState } from "./process-state.js";
import { readProjectionConfiguration, type ProjectionConfiguration } from "./configuration.js";
import { observeProjectionConfiguration } from "./command-configuration.js";
import { createProjectionReadMemo, type ProjectionSource } from "./record-source.js";
import { readProjectionIndex, commitProjectionIndex, type ProjectionIndexRead } from "./index-file.js";
import { markStoreRefusal } from "./refusal-mark.js";
import { layCurrentStateInstead, PROJECTION_REPLAY_LIMIT } from "./refresh.js";
import type { ProjectionIndex } from "./index-schema.js";
import { SIBLING_LOCK_WAIT_MS, type ProjectionLockSession } from "./lock.js";
import { withProjectionFanOutLock } from "./fan-out-lock.js";
import { reportProjectionFanOutFailure } from "./fan-out-scheduler.js";
import { bindProjectionRoot, refreshProjectionRootLayout } from "./engine-binding.js";
import { createHistoryMemo } from "./base-recovery.js";
import { resolveProjectionActor } from "./engine-actor.js";
import { loadProjectionGroups, withProjectionEntry } from "./index-memory.js";
import { refreshHeldProjectionRoot } from "./held-refresh.js";
import { readReference } from "./change-detection.js";
import { canonicalCheckout } from "./checkout-identity.js";
import { projectableRecord } from "./desired-paths.js";
import { markRecordChanged } from "./changed-mark.js";
import { readVersionWithDocuments, type DocumentTips } from "../documents.js";
import { StandingDocuments } from "./standing-documents.js";

interface FanOutRound {
  readonly input: ProjectionCommandInput;
  readonly ports: ProjectionEnginePorts;
  readonly configuration: ProjectionConfiguration;
  readonly source: ProjectionSource;
  readonly version: StateVersion;
  /** the documents beside the version, which this round lays in the writer's own checkout alone */
  readonly documents?: DocumentTips;
  readonly ownWrites: readonly RecordReference[];
  readonly evidence: ProjectionProtectionEvidence;
}
interface FanOutTarget { readonly checkout: string; readonly location: ProjectionLocation; readonly index: ProjectionIndex }

/**
 * Visit the writer's native root and, unless the scope is its own checkout alone, registered siblings using one source
 * read memo per round.
 * @returns The writer's own writes its checkout could not mark this round, for the next round to mark.
 */
export async function runProjectionFanOut(input: ProjectionCommandInput, ownWrites: readonly RecordReference[],
  scope: FanOutScope = "all"): Promise<readonly RecordReference[]> {
  if (input.location === undefined || input.ports === undefined) return [];
  const ports = input.ports();
  const configuration = await observeProjectionConfiguration(input.checkout, () => readProjectionConfiguration(ports.exec, input.checkout));
  if (configuration.identity.status !== "identified") return [];
  // Only a record some view could lay in this checkout takes a changed mark here.
  const identity = configuration.identity.identity;
  const writes = ownWrites.filter(reference => projectableRecord(identity, reference));
  const exec: typeof ports.exec = (command, args, options) => ports.exec(command, args, { cwd: input.checkout, ...options });
  const checkouts = createCheckoutObservation(exec), roster = await checkouts.scan();
  // Every target's header is read before the round's version, so a state another process records after it fails the lease check.
  const own = await observeTarget(input.checkout, input.location);
  const siblings = scope === "own" || !roster.ok ? [] : await observeSiblings(input.checkout, input.location, ports, roster.worktrees);
  const source = createProjectionReadMemo(input.store), version = await readVersionWithDocuments(source);
  if (version.status !== "ok") { reportProjectionFanOutFailure(input.checkout, version.refusal.condition, version.refusal.remedy); return writes; }
  const evidence = createProjectionProtectionEvidence({ source, checkout: input.checkout, exec: ports.exec, checkouts });
  const round: FanOutRound = { input, ports, configuration, source, ...version.result, ownWrites: writes, evidence };
  const unmarked = await visitTarget(round, own);
  if (scope === "own") return unmarked;
  if (!roster.ok) {
    reportProjectionFanOutFailure(input.checkout, roster.message, { text: `Other worktrees refresh at their next command; repair the `
      + `worktree roster so git worktree list runs in ${input.checkout}, then retry.` });
    return unmarked;
  }
  for (const sibling of siblings) await visitTarget(round, sibling);
  return unmarked;
}

/** Each registered sibling that holds its own Git directory and a checked-out head, observed in roster order. */
async function observeSiblings(writer: string, writerLocation: ProjectionLocation, ports: ProjectionEnginePorts,
  worktrees: readonly { readonly path: string; readonly folderPresent: boolean }[]): Promise<ObservedTarget[]> {
  const observed: ObservedTarget[] = [];
  let ownGitDir: Promise<string | null> | undefined;
  for (const worktree of worktrees) {
    if (!worktree.folderPresent) continue;
    // Git's spelling of a sibling can differ from the one its own commands bound and proved it under.
    const checkout = await canonicalCheckout(worktree.path);
    if (checkout === writer) continue;
    try {
      // Git lists a primary whose `.git` is a `gitdir:` file at its Git directory, where no projection was laid.
      if (!await holdsGitMarker(checkout, ports.fs)) continue;
      const directories = await readGitDirectories(checkout, ports.fs);
      if (directories.gitDir === writerLocation.gitDir) continue;
      const siblingGitDir = await ports.fs.realpath(directories.gitDir);
      // A closing writer may have removed its Git directory before this round.
      ownGitDir ??= ports.fs.realpath(writerLocation.gitDir).catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      });
      if (siblingGitDir === await ownGitDir || await readReference(checkout) === null) continue;
      const location = { ...directories, primary: directories.gitDir === directories.commonDir,
        stateDir: join(directories.gitDir, PROJECTION_STATE_FOLDER) };
      observed.push(await observeTarget(checkout, location));
    } catch (cause) { reportProjectionFanOutFailure(checkout, cause); }
  }
  return observed;
}

async function holdsGitMarker(path: string, fs: ProjectionEnginePorts["fs"]): Promise<boolean> {
  try {
    await fs.lstat(join(path, ".git"));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

/** A target's unlocked header, or why the round leaves it: skipped answers no marks, a failed read the writer's own. */
interface ObservedTarget {
  readonly checkout: string;
  readonly location: ProjectionLocation;
  readonly read: ProjectionIndexRead | "skipped" | "failed";
}

function skippedTarget(checkout: string): boolean {
  return projectionProcessState().retiring.has(checkout);
}

async function observeTarget(checkout: string, location: ProjectionLocation): Promise<ObservedTarget> {
  if (skippedTarget(checkout)) return { checkout, location, read: "skipped" };
  try {
    return { checkout, location, read: await readProjectionIndex(location, false, { retry: true }) };
  } catch (cause) {
    reportProjectionFanOutFailure(checkout, cause);
    return { checkout, location, read: "failed" };
  }
}

/** Visit one observed checkout, answering the writer's own writes it left unmarked there; a sibling answers none. */
async function visitTarget(round: FanOutRound, observed: ObservedTarget): Promise<readonly RecordReference[]> {
  const { checkout, location, read: disk } = observed;
  const unmarked = checkout === round.input.checkout ? round.ownWrites : [];
  if (disk === "skipped" || skippedTarget(checkout)) return [];
  // A checkout that holds no projection has no marks to record.
  if (disk !== "failed" && disk.kind === "no-projection") return [];
  if (disk === "failed" || disk.kind !== "index") return unmarked;
  try {
    await round.ports.beforeFanOutTarget?.(checkout);
    // Command entry checks the writer's HEAD. Each sibling has its own tree and may have switched branches.
    if (checkout !== round.input.checkout && (await findTrackedStateRoots((command, args, options) =>
      round.ports.exec(command, args, { ...options, cwd: checkout }))).length > 0) return [];
    const target: FanOutTarget = { checkout, location, index: disk.index };
    const result = await withProjectionFanOutLock(location, session => refreshTarget(round, target, session),
      { maxWaitMs: SIBLING_LOCK_WAIT_MS }, round.ports.lock);
    if (result.status === "done") return result.value;
    reportProjectionFanOutFailure(checkout,
      `Projection lease ${result.status}${"report" in result ? `: ${result.report}` : ""}`);
  } catch (cause) { reportProjectionFanOutFailure(checkout, cause); }
  return unmarked;
}

/** Another refresh reached the worktree first, or its unset state waits for its own next command's rebuild. */
function leftToOwnCommand(held: ProjectionIndex, observed: ProjectionIndex, own: boolean): boolean {
  return held.state !== observed.state || (held.state === null && !own);
}

/** Whether the target stands at the round's version. A document's change never moves that, so what it owes is asked too. */
function nothingToRefresh(round: FanOutRound, root: ProjectionRootState, held: ProjectionIndex, documents: StandingDocuments | undefined,
  own: boolean): boolean {
  return held.state === round.version && !needsProjectionReprojection(root, held) && (!own || round.ownWrites.length === 0)
    && (documents === undefined || documents.owed(held).length === 0);
}

async function refreshTarget(round: FanOutRound, target: FanOutTarget, session: ProjectionLockSession): Promise<readonly RecordReference[]> {
  await session.step();
  const own = target.checkout === round.input.checkout;
  const disk = await readProjectionIndex(target.location, true);
  if (disk.kind !== "index") return own ? round.ownWrites : [];
  // The writer's own marks never wait on its refresh: a fenced, faulted or unreadable round still records them under this lease.
  const marked = own ? markOwnWrites(disk.index, round) : { index: disk.index, unmarked: [] };
  const keepMarks = async (): Promise<readonly RecordReference[]> => {
    if (marked.index !== disk.index) await commitProjectionIndex({ location: target.location, checkout: target.checkout, index: marked.index, checkpoint: session.step });
    return marked.unmarked;
  };
  if (projectionProcessState().faulted.has(target.checkout) || leftToOwnCommand(disk.index, target.index, own)) return keepMarks();
  const root = await targetRoot(round, target, session);
  try {
    const held = marked.index;
    if (!eligibleTarget(round, root, held, own)) return [];
    const documents = own && round.documents ? await StandingDocuments.read(target.location, root.identity, round.documents) : undefined;
    if (nothingToRefresh(round, root, held, documents, own)) return [];
    const route = await windowRoute(round, root, held, own);
    if (route === "leave") return await keepMarks();
    if (!root.ready) root.unsent.clear();
    const refreshed = await refreshHeldProjectionRoot({ root, source: round.source, version: round.version, index: held,
      configuration: round.configuration, evidence: round.evidence, documents, ...route === "rebuild" && { rebuild: true },
      refused: (reason, remedy) => { reportProjectionFanOutFailure(root.checkout, `Projection ignore guard refused: ${reason}. ${remedy}`); } });
    const { index, unmarked } = own ? markOwnWrites(refreshed, round) : { index: refreshed, unmarked: [] };
    await commitProjectionIndex({ location: root.location, checkout: root.checkout, index, checkpoint: session.step });
    await documents?.save(session.step);
    await session.step();
    root.ready = true;
    // A refresh that reached the round's version laid every record projected here, so a write it laid nowhere is not one.
    return index.state === round.version ? [] : unmarked;
  } finally { root.checkpoint = null; }
}

/**
 * How the round reaches the round's version from the target's saved window: replay it, lay current state in place, or
 * leave the target to its own next command. The writer's own checkout, which its command reads next, lays a window too
 * long to replay in place; a sibling's waits for its own command rather than running inside another checkout's write,
 * as does any window that cannot be read. Any other refusal is a fault the round reports.
 */
async function windowRoute(round: FanOutRound, root: ProjectionRootState, held: ProjectionIndex,
  own: boolean): Promise<"replay" | "rebuild" | "leave"> {
  if (held.state === null || held.state === round.version) return "replay";
  const changes = await round.source.changes({ from: held.state, to: round.version, limit: PROJECTION_REPLAY_LIMIT });
  if (changes.status === "ok") return "replay";
  if (own && changes.refusal.code === "window-too-long") return "rebuild";
  if (!layCurrentStateInstead(changes.refusal)) root.context.report?.({ path: root.checkout, copy: null, mark: markStoreRefusal(changes.refusal) });
  return "leave";
}

async function targetRoot(round: FanOutRound, target: FanOutTarget, session: ProjectionLockSession): Promise<ProjectionRootState> {
  const state = projectionProcessState(), previous = state.roots.get(target.checkout);
  if (previous !== undefined) {
    await refreshProjectionRootLayout(previous);
    previous.checkpoint = session.step;
    return previous;
  }
  const identity = round.configuration.identity;
  if (identity.status !== "identified") throw new Error("A fan-out requires the command's identity");
  state.history ??= createHistoryMemo(round.input.store);
  return bindProjectionRoot({ ...round.input, checkout: target.checkout, location: target.location, ports: round.ports,
    configuration: round.configuration, actor: await resolveProjectionActor(round.ports, target.location, identity.identity),
    history: state.history, session, register: true });
}

function eligibleTarget(round: FanOutRound, root: ProjectionRootState, index: ProjectionIndex, own: boolean): boolean {
  if (own) return true;
  if (index.reprojectionPending === true && !root.spawned) return false;
  const expected = projectionSettings(root), previous = index.projectedUnder;
  const identity = round.configuration.identity;
  if (identity.status !== "identified" || expected.identity !== identity.identity
    || !isDeepStrictEqual(expected.view, interpretProjectionView(round.configuration.view).view)) return false;
  if (previous.identity !== expected.identity || !isDeepStrictEqual(previous.view, expected.view)) return false;
  if (!root.spawned && !isDeepStrictEqual(previous, expected)) return false;
  const rules = round.configuration.ignoreRules;
  return rules.kind === "path" && index.ignoreGuard !== null && isDeepStrictEqual(index.ignoreGuard.configuration,
    { path: rules.path, values: [...rules.values], ignoreCase: [...rules.ignoreCase] });
}

interface OwnMarks { readonly index: ProjectionIndex; readonly unmarked: readonly RecordReference[] }

/** Mark the entries holding the writer's own writes, answering the writes no entry holds. */
function markOwnWrites(index: ProjectionIndex, round: FanOutRound): OwnMarks {
  const references = round.ownWrites;
  if (references.length === 0) return { index, unmarked: [] };
  loadProjectionGroups(index, "walked");
  // A pending identity change leaves the header's identity behind; the verb wrote the live identity's own records.
  const identity = round.configuration.identity;
  if (identity.status === "identified") loadProjectionGroups(index, [`.arc/user/${identity.identity}`]);
  const held = new Set<RecordReference>();
  for (const [path, entry] of Object.entries(index.entries)) {
    if (entry.kind !== "record") continue;
    let marked = entry;
    for (const reference of references) {
      const next = markRecordChanged(marked, reference);
      if (next === null) continue;
      held.add(reference);
      marked = next;
    }
    if (marked !== entry) index = withProjectionEntry(index, path, marked);
  }
  return { index, unmarked: references.filter(reference => !held.has(reference)) };
}
