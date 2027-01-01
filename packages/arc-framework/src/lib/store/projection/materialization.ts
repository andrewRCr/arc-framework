/** Materialize stored records under one target worktree's projection lease. */
import { observeMaterialization } from "./materialization-observation.js";
import { recordProjectionSweep } from "./end-work.js";
import { projectionTimingNow, recordProjectionTiming } from "./timings.js";
import { prepareMaterializationSelection, refreshMaterializationLinks } from "./materialization-selection.js";
import { projectionSettings } from "./settings.js";
import { dirname, join } from "node:path";
import { AdvisoryLockTimeoutError } from "../../advisory-lock.js";
import { classifyFilesystemAccessFault } from "../../fs.js";
import { ensureGitExcludePatterns, type GitExcludeResult } from "../../git/exclude.js";
import { nodeWorktreeMarkerIgnoreFs } from "../../git/worktree-marker.js";
import { readProjectionInventory } from "./inventory.js";
import { retainUncertainProjectionPaths } from "./placement-evidence.js";
import { desiredProjectionPaths } from "./desired-paths.js";
import { createProjectionProtection } from "./protection.js";
import { createProjectionProtectionEvidence } from "./protection-evidence.js";
import { createRecordRenderer } from "./record-render.js";
import { evidenceHeldProjectionMark, prepareMaterializationFile, withheldProjectionMark } from "./materialization-file.js";
import { walkProjectionRoots } from "./engine-walk.js";
import { createProjectionLinkBoundary } from "./discovery-links.js";
import { reportProjectionLinks } from "./report.js";
import { PROJECTED_LIFECYCLE_ROOTS, projectedRootPaths } from "../../layout/index.js";
import { readStat, readReference } from "./change-detection.js";
import { swapBatch, type SwapFile } from "./swap.js";
import { reportBlockedPaths } from "./replace-guard.js";
import { withProjectionEntry } from "./index-memory.js";
import { commitProjectionIndex } from "./index-file.js";
import { projectionExcludePatterns } from "./excludes.js";
import { guardedProjectionRoots } from "./ignore-guard.js";
import { laidProjectionPaths } from "./discovery-exclusions.js";
import { recordProjectionIgnoreCheck } from "./ignore-record.js";
import { writableUnder, type SweepResult } from "./sweep.js";
import { createHistoryMemo } from "./base-recovery.js";
import { findProjectionArrivals, projectionArrivalsInstalled } from "./ownership-handoff.js";
import { removeObsoleteProjectionPaths } from "./refresh-removals.js";
import { sameReference } from "../identity.js";
import type { ProjectionRootState } from "./process-state.js";
import type { ProjectionSource } from "./record-source.js";
import type { ProjectionConfiguration } from "./configuration.js";
import { PROJECTION_INDEX_FORMAT, type ProjectionIndex, type RefusedMark } from "./index-schema.js";
import type { StateVersion } from "../identity.js";
import { ensureProjectionScratch } from "./scratch-folder.js";
import { reportUnknownArchivedFiles } from "./archive-report.js";
import { legacyCompletedErrandMark } from "./errand-layout.js";
import { reportRebuildMarks } from "./rebuild-notice.js";
import type { TakeInPort } from "./take-in-port.js";
import { isStandingDocumentPath, type StandingDocuments } from "./standing-documents.js";

/** Inputs observed by the lease-owning caller. */
interface ProjectionMaterializationBasis {
  readonly root: ProjectionRootState;
  readonly source: ProjectionSource;
  readonly configuration: ProjectionConfiguration;
  readonly version: StateVersion;
  readonly startTiming?: number;
  readonly recovered?: Pick<ProjectionIndex, "withheldCopies">;
  /** The replacement port for a caller with narrower take-in authority. */
  readonly takeIn?: TakeInPort;
  /** the documents beside the token, given for the command's own checkout alone. any other lay leaves a file of one where it stands. */
  readonly documents?: StandingDocuments;
  /** Links this command's start already reported, which the lay leaves unreported so each is reported once. */
  readonly reportedLinks?: readonly string[];
}
/**
 * A full lay over no usable index, or the restoration of deleted files over a usable one. A usable index never takes a
 * full lay: only complete removal evidence could advance its state, and the start's refresh owns that.
 */
export type ProjectionMaterializationInput = ProjectionMaterializationBasis
  & ({ readonly index: null; readonly onlyDeleted?: false } | { readonly index: ProjectionIndex; readonly onlyDeleted: true });
/** The resulting index, retaining any per-root refusal for callers that report a failed materialization. */
export type ProjectionMaterializationResult = { readonly kind: "materialized"; readonly index: ProjectionIndex }
  | { readonly kind: "refused"; readonly index: ProjectionIndex; readonly mark: RefusedMark };

/** Name Git's exclude file and its repair when the projection cannot add its patterns there; nothing has been laid. */
function excludeRefusedMark(failure: Extract<GitExcludeResult, { ok: false }>): RefusedMark {
  const file = failure.path ?? "Git's info/exclude";
  const { error, lockPath } = failure;
  const cause = error instanceof Error ? error.message : String(error);
  const reason = `Projection could not update ${file}: ${cause}`;
  if (lockPath !== undefined && error instanceof AdvisoryLockTimeoutError && error.phase === "acquire") {
    return { reason, remedy: {
      text: `Wait for the holder of Git's exclude lock at ${lockPath} to release it, then run the command again.`,
    } };
  }
  const repair = lockPath !== undefined && classifyFilesystemAccessFault(error) !== undefined
    ? `Make the directory ${dirname(lockPath)} writable by ARC so it can create the exclude lock`
    : `Make ${file} a regular file ARC can read and write`;
  return { reason, remedy: { text: `${repair}, then run the command again.` } };
}

/** Lay the complete visible inventory while preserving every file without a trustworthy basis. */
export async function materializeProjectionRoot(input: ProjectionMaterializationInput): Promise<ProjectionMaterializationResult> {
  const { root } = input;
  const takeIn = input.takeIn ?? root.takeIn;
  const startedAt = projectionTimingNow(root.ports);
  await root.context.checkpoint?.();
  const excluded = await ensureGitExcludePatterns(root.checkout, projectionExcludePatterns(), root.ports.exec, nodeWorktreeMarkerIgnoreFs);
  let index: ProjectionIndex = input.index ?? { format: PROJECTION_INDEX_FORMAT, state: null, entries: {}, withheldCopies: [], tripwires: {},
    ignoreFiles: null, ignoreGuard: null, projectedUnder: projectionSettings(root) };
  if (!excluded.ok) return { kind: "refused", index, mark: excludeRefusedMark(excluded) };
  const swept = await observeMaterialization(input);
  const ignores = swept.ignores;
  index = recordProjectionIgnoreCheck(swept.index ?? { ...index,
    // Only the copies the sweep still found stay withheld; a deleted copy's name is released.
    withheldCopies: [...swept.withheld] }, ignores);
  root.writable = writableUnder(ignores, guardedProjectionRoots(root.identity).map(each => each.path));
  recordSweep(root, swept, !input.onlyDeleted);
  if (ignores.kind === "refused") return { kind: "refused", index, mark: { reason: `Projection ignore guard refused: ${ignores.reason}`,
    remedy: { text: ignores.remedy } } };
  const inventory = await readProjectionInventory(input.source, root.identity, input.version, { documents: input.documents?.families(index) });
  for (const mark of inventory.diagnostics) root.context.report?.({ path: root.checkout, copy: null, mark });
  const walked = await walkProjectionRoots(root.checkout, [...PROJECTED_LIFECYCLE_ROOTS,
    ...projectedRootPaths(root.identity).filter(path => path.startsWith(".arc/user/"))], root.ports.walkFs, root.ports.linkFs);
  const desired = await desiredProjectionPaths(root, inventory, index.entries, { restoring: input.onlyDeleted, onDisk: walked.files });
  const whole = !desired.unresolved && inventory.diagnostics.length === 0;
  const evidence = createProjectionProtectionEvidence({ source: inventory.source, checkout: root.checkout, exec: root.ports.exec });
  const renderer = createRecordRenderer({ store: inventory.source, memo: root.context.memo ?? createHistoryMemo(root.store), protection: createProjectionProtection({
    store: root.store, checkout: root.checkout, identity: root.identity, exec: root.ports.exec, evidence }) });
  reportProjectionLinks(walked.links.filter(path => !(input.reportedLinks ?? []).includes(path)));
  const observed = createProjectionLinkBoundary(walked.links);
  const selection = await prepareMaterializationSelection({ root, index, files: desired.files, boundary: observed, onlyDeleted: input.onlyDeleted });
  index = selection.index;
  const selected = selection.files;
  // A link is reported, never recorded: only walked files can be unknown files.
  if (input.index === null) index = await recordUnknownFiles(root, index, walked.files.filter(path => input.documents !== undefined
    || !isStandingDocumentPath(path, root.identity)), desired.files, whole);
  const files: SwapFile[] = [];
  const reference = await readReference(root.checkout);
  if (input.onlyDeleted) await reportUnknownArchivedFiles(root, index, walked.files, desired.files, reference);
  const paths = new Map([...selected].map(([path, record]) => [path, record.reference]));
  const collisions = new Set([...paths].filter(([path, reference]) => {
    const previous = index.entries[path];
    return previous?.kind === "record" && !sameReference(previous.reference, reference);
  }).map(([path]) => path));
  retainUncertainProjectionPaths(index, desired, { paths, removals: collisions });
  const laid = laidProjectionPaths(paths);
  const arrivals = findProjectionArrivals(index, laid);
  index = await removeObsoleteProjectionPaths({ root, index, plan: { paths, removals: collisions, unresolved: false }, renderer, reference, takeIn });
  let unlaid = false;
  for (const [path, record] of selected) {
    if (!laid.has(path) || !root.writable(path)) continue;
    const prepared = await prepareMaterializationFile({ root, index, path, record, renderer, rebuilding: input.index === null,
      reference, blocked: selection.boundary(path) !== null, takeIn });
    index = prepared.index;
    unlaid ||= prepared.unresolved === true;
    if (prepared.file !== undefined) files.push(prepared.file);
  }
  if (files.length > 0) {
    const swapped = await swapBatch({ location: root.location, checkout: root.checkout, index, files, readBack: false,
      writer: root.context.writer, format: root.context.format, checkpoint: root.context.checkpoint, takeIn, hooks: root.context.hooks });
    root.context.recordBatch?.(swapped);
    reportBlockedPaths(root.context.report, swapped.blocked);
    index = swapped.index;
    unlaid ||= swapped.blocked.size > 0;
  }
  await ensureProjectionScratch(root);
  index = await commitProjectionIndex({ location: root.location, checkout: root.checkout,
    index: materializationTimings(input, { ...index, state: !input.onlyDeleted && whole && !unlaid
      && projectionArrivalsInstalled(index, arrivals) ? input.version : input.index?.state ?? null }, startedAt),
    checkpoint: root.context.checkpoint });
  if (input.index === null) {
    await input.documents?.note(index, inventory.source);
    await input.documents?.save(root.context.checkpoint);
    reportRebuildMarks(root, index);
  }
  await refreshMaterializationLinks(root, selection.links);
  root.ready = true;
  return { kind: "materialized", index };
}

function materializationTimings(input: ProjectionMaterializationInput, index: ProjectionIndex, startedAt: number): ProjectionIndex {
  if (input.onlyDeleted) return index;
  const now = projectionTimingNow(input.root.ports);
  const materialized = recordProjectionTiming(index, "materialization", now - startedAt);
  return input.startTiming === undefined ? materialized : recordProjectionTiming(materialized, "start", now - input.startTiming);
}


async function recordUnknownFiles(root: ProjectionRootState, initial: ProjectionIndex, paths: readonly string[],
  desired: ReadonlyMap<string, unknown>, whole: boolean): Promise<ProjectionIndex> {
  let index = initial;
  for (const path of paths) {
    if (desired.has(path)) continue;
    const refused = legacyCompletedErrandMark(path) ?? (whole ? withheldProjectionMark(path, root.checkout) : evidenceHeldProjectionMark(path));
    index = withProjectionEntry(index, path, { kind: "ownerless", withheld: true, stat: await readStat(join(root.checkout, path)), refused });
    root.context.report?.({ path, copy: null, mark: refused });
  }
  return index;
}


function recordSweep(root: ProjectionRootState, swept: SweepResult, observed: boolean): void {
  if (observed) recordProjectionSweep(root, swept);
  root.copies.push(...swept.copies);
  for (const copy of swept.left) root.context.report?.({ path: copy.path, copy: copy.copy,
    mark: { reason: copy.reason, remedy: copy.remedy ?? { text: "Keep the aside copy until its edit is recovered or explicitly removed." } } });
}
