/** Observe unopened archive corrections and their repair route without admitting any authored content. */
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { renderRemedyArgument } from "../../../scripts/integration/spine-refusal.js";
import type { AdoptionObservationRoot } from "./adoption-verdict.js";
import { inspectProjectionAdoption } from "./adoption-verdict.js";
import { resolveLocatedAdoption } from "./adoption-target.js";
import { checkChange, readReference } from "./change-detection.js";
import { isExcludedProjectionPath } from "./discovery-exclusions.js";
import { isProjectionEntryUnsettled } from "./index-file.js";
import type { FileStat, ProjectionIndex, RecordEntry, RefusedMark } from "./index-schema.js";
import { pendingFileRequest } from "./pending-request.js";
import { projectionProcessState, type ProjectionRootState } from "./process-state.js";
import { observeProjectionProtection } from "./protection.js";
import { gateRead, type ReadGateVerdict } from "./read-gate.js";
import { isArchivedPath } from "./paths.js";
import { readUnchangedProjectionFile } from "./unchanged-file.js";
import { captureWriteBackFile } from "./write-back.js";

/** Unavailable evidence precedes any semantic refusal over the file. */
type ArchiveInspection = { readonly kind: "refused" | "unobservable"; readonly mark: RefusedMark } | null;

/** Racy-rule observations a restoration already made, retained without a second discovery pass. */
export interface ArchiveObservation { readonly reference: bigint | null; readonly stat?: FileStat | null }

const EDITED_UNOPENED = "An archived file was edited without opening it.";

function openingMark(checkout: string, path: string, reason: string): RefusedMark {
  return { reason, remedy: { text: `Run arc edit ${renderRemedyArgument(path)} then arc save from ${checkout} to retain this correction.` } };
}

/** The remedy if an archived correction has no opening or outstanding write to finish. */
export function unopenedArchiveEditMark(checkout: string, path: string, entry: ProjectionIndex["entries"][string] | undefined): RefusedMark | null {
  const reason = entry === undefined ? "A new archived file has not been opened." : EDITED_UNOPENED;
  if (entry !== undefined && (entry.opened === true || isProjectionEntryUnsettled(entry) && entry.refused?.reason !== reason)) return null;
  return openingMark(checkout, path, reason);
}

/** report an archived file's mark, once however many of the command's steps observe the same one */
export function reportArchiveMark(root: ProjectionRootState, path: string, mark: RefusedMark): void {
  const diagnostic = { path, copy: null, mark };
  if (projectionProcessState().diagnostics.some(each => isDeepStrictEqual(each, diagnostic))) return;
  root.context.report?.(diagnostic);
}

/**
 * leave an unopened archived file's edit where it is, neither sent nor written over, and report how to keep it. A file
 * that holds no settled edit, such as a missing or emptied one, is left to the ordinary replacement.
 * @returns whether the file holds such an edit
 */
export async function leaveUnopenedArchiveEdit(root: ProjectionRootState, path: string, entry: RecordEntry, reference: bigint | null): Promise<boolean> {
  if (!isArchivedPath(path) || entry.opened === true || entry.withheld) return false;
  const changed = await checkChange({ path: join(root.checkout, path), recorded: entry.stat, written: entry.written, reference, format: root.context.format });
  if (changed.status !== "changed") return false;
  const request = pendingFileRequest(root.checkout, path, entry);
  if ((await captureWriteBackFile(root.context, request)).kind !== "read") return false;
  if (await readUnchangedProjectionFile(root.context, request) !== null) return false;
  reportArchiveMark(root, path, await root.rights?.(request) ?? openingMark(root.checkout, path, EDITED_UNOPENED));
  return true;
}

/** Share detection and remedy precedence between sync's report and retirement's read and write boundaries. */
export async function inspectArchivedProjectionFile(root: AdoptionObservationRoot, index: ProjectionIndex, path: string,
  observation?: ArchiveObservation): Promise<ArchiveInspection> {
  if (!isArchivedPath(path) || isExcludedProjectionPath(path)) return null;
  const entry = index.entries[path];
  if (entry !== undefined && entry.kind !== "record") return null;
  const unopened = unopenedArchiveEditMark(root.checkout, path, entry);
  if (unopened === null) return null;
  try {
    const gate = await readArchiveEdit(root, path, entry, observation);
    if (gate === null || gate.kind === "absent" || gate.kind === "no-edit") return null;
    const denied = entry?.kind === "record" ? await archiveProtection(root, entry.reference)
      : await newArchiveRemedy(root, index, path, gate);
    return denied ?? { kind: "refused", mark: unopened };
  } catch (error) {
    return { kind: "unobservable", mark: { reason: `Cannot observe archived file ${path}: ${error instanceof Error ? error.message : String(error)}`,
      remedy: { text: "Repair the reported archive or ownership evidence, then retry from this checkout." } } };
  }
}


async function readArchiveEdit(root: AdoptionObservationRoot, path: string, entry: RecordEntry | undefined,
  observation?: ArchiveObservation): Promise<ReadGateVerdict | null> {
  if (entry !== undefined) {
    const changed = await checkChange({ path: join(root.checkout, path), recorded: entry.stat, written: entry.written,
      reference: observation === undefined ? await readReference(root.checkout) : observation.reference,
      format: root.context.format, ...(observation?.stat === undefined ? {} : { observed: observation.stat }) });
    if (changed.status !== "changed") return null;
  }
  return gateRead({ path: join(root.checkout, path), markdown: entry !== undefined && path.endsWith(".md") });
}

async function archiveProtection(root: AdoptionObservationRoot,
  reference: Parameters<typeof observeProjectionProtection>[1]): Promise<ArchiveInspection> {
  const rights = await observeProjectionProtection({ store: root.store, checkout: root.checkout, identity: root.identity,
    exec: root.ports.exec, verb: root.context.verb }, reference);
  return rights.kind === "editable" ? null : { kind: rights.kind === "unobservable" ? "unobservable" : "refused", mark: rights.mark };
}

async function newArchiveRemedy(root: AdoptionObservationRoot, index: ProjectionIndex, path: string,
  gate: Extract<ReadGateVerdict, { kind: "read" | "pending" }>): Promise<ArchiveInspection> {
  const target = await resolveLocatedAdoption(root, index, path);
  if (target.kind === "refused") return { kind: target.readFailure ? "unobservable" : "refused", mark: target.mark };
  if (gate.kind === "pending") return archiveProtection(root, target.reference);
  const verdict = await inspectProjectionAdoption(root, path, target.reference, gate.stat);
  return verdict.kind === "refused" ? { kind: verdict.readFailure ? "unobservable" : "refused", mark: verdict.mark } : null;
}
