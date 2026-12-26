/** Invert a batch's own contributions while retaining changes made around that batch. */

import { canonicalize } from "../../kernel/canonical/canonical-json.js";
import type { RefBackendContext } from "./context.js";
import { readBatchObjects, type RefTreeEntry, type BatchObject } from "./batch-read.js";
import { archivedFolders, isArchiveRef } from "./archive-read.js";
import { writeRefBlob } from "./tree-write.js";
import { inverseEntryDocument, type WithdrawEntryResult } from "./sync-withdraw-entries.js";
import { repairWithdrawnLineage } from "./sync-withdraw-lineage.js";
import type { WithdrawJournalStep } from "./sync-withdraw-journal.js";
import type { ConflictRecord } from "../conflict.js";
import type { FiledConflict } from "../conflict-diagnostics.js";
import { appendRefConflicts } from "./write-conflicts.js";
import { retiredWithoutRecord } from "./sync-ended-conflicts.js";
import { refPrototype } from "./read.js";
import { viewRefFamily } from "./view-state.js";
import { expandStoredPath } from "../stored-path.js";
import { RefSyncLabelError } from "./sync-label.js";
import { refObjectFault } from "./object-fault.js";
import { independentlyPublished, sameWithdrawRecord, selectedWithdrawFormat, withdrawRecordDefinition, withdrawSnapshotMetadata, withdrawComposedMetadata } from "./sync-withdraw-records.js";

/** undo an unpublished end in an already merged snapshot, selecting untouched published entries and collecting each clash filed */
export async function inverseWithdrawStep(context: RefBackendContext, step: WithdrawJournalStep,
  current: ReadonlyMap<string, RefTreeEntry>, batches: ReadonlySet<string>, published: ReadonlyMap<string, RefTreeEntry>,
  tipSets: readonly ReadonlyMap<string, string>[], filed: FiledConflict[]): Promise<Map<string, RefTreeEntry>> {
  const entries = new Map(current);
  const objects = await readBatchObjects(context, [...new Set([...current.values(), ...step.before.values(), ...step.after.values(), ...step.ancestor.values(), ...published.values()].map(({ oid }) => oid))]);
  if (isArchiveRef(step.ref)) return inverseArchive(step.ref, entries, objects, batches);
  const paths = new Set([...step.before.keys(), ...step.after.keys()]);
  const conflicts: ConflictRecord[] = [], formats: WithdrawEntryResult["retainedFormat"][] = [];
  for (const path of paths) {
    if (step.lineageOnly && !["metadata-registry.json", `lineage/${step.lineageOnly}.json`].includes(path)) continue;
    await inverseEntry(context, step, path, entries, current, published, objects, conflicts, formats, batches, tipSets);
  }
  await repairWithdrawnLineage(context, step, entries, current, objects);
  await retainSelectedFormats(context, step, current, entries, formats);
  filed.push(...await preserveInverseConflicts(context, step, current, entries, conflicts));
  return entries;
}

function same(left: RefTreeEntry | undefined, right: RefTreeEntry | undefined): boolean {
  return left?.oid === right?.oid && left?.mode === right?.mode;
}
function equal(left: unknown, right: unknown): boolean {
  return left === undefined || right === undefined ? left === right : canonicalize(left) === canonicalize(right);
}
function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
function inverseValue(before: unknown, after: unknown, current: unknown, published: unknown, ancestor: unknown): unknown {
  if (equal(before, after)) return current;
  const original = object(before), written = object(after) ?? (after === undefined ? {} : undefined);
  const held = object(current), remote = object(published), common = object(ancestor);
  if (!original || !written || !held || after !== undefined && original.kind !== written.kind) {
    if (published !== undefined && independentlyPublished(after, published, ancestor, equal)) return current;
    return equal(after, current) ? before : current;
  }
  // Publication protects each composed field, never unrelated children of its containing object.
  const result = { ...held };
  for (const key of new Set([...Object.keys(original), ...Object.keys(written)])) {
    const value = inverseValue(original[key], written[key], held[key], remote?.[key], common?.[key]);
    if (value === undefined) Reflect.deleteProperty(result, key); else result[key] = value;
  }
  return result;
}

function inverseArchive(ref: string, entries: Map<string, RefTreeEntry>,
  objects: ReadonlyMap<string, BatchObject | null>, batches: ReadonlySet<string>): Map<string, RefTreeEntry> {
  const folders = (["work-item", "cohort"] as const).flatMap((family) => archivedFolders(family, ref, [...entries.values()], objects).folders);
  for (const folder of folders) {
    if (!folder.metadata.endBatch || !batches.has(folder.metadata.endBatch)) continue;
    for (const path of entries.keys()) if (path.startsWith(folder.root)) entries.delete(path);
  }
  return entries;
}

async function inverseMetadata(context: RefBackendContext, ref: string, entries: readonly (RefTreeEntry | undefined)[],
  objects: ReadonlyMap<string, BatchObject | null>, batches: ReadonlySet<string>, lineageOnly?: string): Promise<string> {
  const values = entries.map((entry, index) => entry
    ? withdrawSnapshotMetadata(ref, entry, objects, index !== 2 && index !== 3) : undefined);
  const before = lineageOnly ? lineageMetadataSlice(values[0], lineageOnly) : values[0];
  const after = lineageOnly ? lineageMetadataSlice(values[1], lineageOnly) : movedEnd(values[1], values[2], batches);
  const ancestor = lineageOnly ? lineageMetadataSlice(values[4], lineageOnly) : values[4];
  return writeRefBlob(context, canonicalize(inverseValue(before, after, values[2], values[3], ancestor)));
}

async function inverseEntry(context: RefBackendContext, step: WithdrawJournalStep, path: string,
  entries: Map<string, RefTreeEntry>, current: ReadonlyMap<string, RefTreeEntry>, published: ReadonlyMap<string, RefTreeEntry>, objects: ReadonlyMap<string, BatchObject | null>, conflicts: ConflictRecord[], formats: WithdrawEntryResult["retainedFormat"][],
  batches: ReadonlySet<string>, tipSets: readonly ReadonlyMap<string, string>[]): Promise<void> {
  const before = step.before.get(path), here = entries.get(path);
  const live = step.ref.replace("refs/arc/history/", "refs/arc/"), family = viewRefFamily(live);
  const metadataPath = family === undefined ? undefined : expandStoredPath(refPrototype(context, live, family), { registry: context.registry }).metadataPath;
  // No payload or label reads for unchanged bytes under unchanged format metadata.
  if (unchangedSource(step, path, metadataPath)) return;
  const definition = withdrawRecordDefinition(context, step.ref, path, [step.after, step.before, current, published, step.ancestor], objects);
  const logicalSame = (left: ReadonlyMap<string, RefTreeEntry>, right: ReadonlyMap<string, RefTreeEntry>) =>
    sameWithdrawRecord(step.ref, path, definition, left, right, objects, [
      left !== current && left !== published, right !== current && right !== published,
    ]);
  if (logicalSame(step.before, step.after)) return;
  const text = await inverseEntryDocument(context, step, path, current, published, objects, tipSets);
  if (text !== undefined) {
    if (text.selected) entries.set(path, text.selected); else entries.delete(path);
    conflicts.push(...text.conflicts);
    formats.push(text.retainedFormat);
    return;
  }
  if (definition) {
    // Matching published bytes are independent only if that logical record changed from the captured ancestor.
    const keep = step.after.has(path) && independentlyPublished(step.after, published, step.ancestor, logicalSame)
      || !logicalSame(current, step.after);
    const selected = keep ? current : step.before;
    formats.push(selectedWithdrawFormat(step.ref, path, definition, selected, objects, !keep));
    if (!keep) await restoreOriginalEntry(context, entries, path, before, here, false);
    return;
  }
  await inverseUnregisteredEntry(context, step, path, entries, published, objects, metadataPath, batches);
}

/** Keep structural metadata inversion and opaque entries on their existing blob/mode policy. */
async function inverseUnregisteredEntry(context: RefBackendContext, step: WithdrawJournalStep, path: string,
  entries: Map<string, RefTreeEntry>, published: ReadonlyMap<string, RefTreeEntry>, objects: ReadonlyMap<string, BatchObject | null>,
  metadataPath: string | undefined, batches: ReadonlySet<string>): Promise<void> {
  const before = step.before.get(path), after = step.after.get(path), here = entries.get(path), remote = published.get(path);
  const metadata = path === metadataPath;
  if (metadata && here && (step.lineageOnly || before)) {
    entries.set(path, { ...here, oid: await inverseMetadata(context, step.ref, [before, after, here, remote, step.ancestor.get(path)], objects, batches, step.lineageOnly) });
    return;
  }
  if (after && independentlyPublished(after, remote, step.ancestor.get(path), same)) return;
  if (!same(here, after)) return;
  await restoreOriginalEntry(context, entries, path, before, here, metadata);
}

function unchangedSource(step: WithdrawJournalStep, path: string, metadataPath: string | undefined): boolean {
  return same(step.before.get(path), step.after.get(path))
    && (!step.before.has(path) || !metadataPath || same(step.before.get(metadataPath), step.after.get(metadataPath)));
}

/** Restore the original presence only where no surrounding record has superseded the batch write. */
async function restoreOriginalEntry(context: RefBackendContext, entries: Map<string, RefTreeEntry>, path: string,
  before: RefTreeEntry | undefined, here: RefTreeEntry | undefined, metadata: boolean): Promise<void> {
  if (before) entries.set(path, before);
  else if (metadata && here) entries.set(path, { ...here, oid: await writeRefBlob(context, canonicalize({ formatVersion: 1, formats: {} })) });
  else entries.delete(path);
}

/** A surviving selected record keeps its format after metadata inversion and specialized repair. */
async function retainSelectedFormats(context: RefBackendContext, step: WithdrawJournalStep, current: ReadonlyMap<string, RefTreeEntry>, entries: Map<string, RefTreeEntry>,
  formats: readonly WithdrawEntryResult["retainedFormat"][]): Promise<void> {
  const live = step.ref.replace("refs/arc/history/", "refs/arc/"), family = viewRefFamily(live);
  if (!family) return;
  const home = expandStoredPath(refPrototype(context, live, family), { registry: context.registry });
  const entry = entries.get(home.metadataPath);
  if (!entry) {
    if (!formats.length) return;
    throw new RefSyncLabelError(step.ref, refObjectFault(step.ref, "no-metadata").refusal);
  }
  const metadata = withdrawComposedMetadata(step.ref, entry, await readBatchObjects(context, [entry.oid]),
    step.before.get(home.metadataPath), current.get(home.metadataPath));
  let changed = false;
  for (const { path, selected, key, version } of formats) {
    // Specialized lineage repair may remove or replace a selected payload and owns its coordinate then.
    if (!same(entries.get(path), selected)) continue;
    if (version === undefined) Reflect.deleteProperty(metadata.formats, key); else metadata.formats[key] = version;
    changed = true;
  }
  if (changed) entries.set(home.metadataPath, { ...entry, oid: await writeRefBlob(context, canonicalize(metadata)) });
}

async function preserveInverseConflicts(context: RefBackendContext, step: WithdrawJournalStep, current: ReadonlyMap<string, RefTreeEntry>, entries: Map<string, RefTreeEntry>, conflicts: readonly ConflictRecord[]): Promise<FiledConflict[]> {
  const ref = step.ref;
  if (!conflicts.length) return [];
  const live = ref.replace("refs/arc/history/", "refs/arc/"), family = viewRefFamily(live);
  if (!family) throw new Error("An entry inverse has no conflict namespace");
  const home = expandStoredPath(refPrototype(context, live, family), { registry: context.registry }), entry = entries.get(home.metadataPath);
  if (!entry) throw new RefSyncLabelError(ref, refObjectFault(ref, "no-metadata").refusal);
  const metadata = withdrawComposedMetadata(ref, entry, await readBatchObjects(context, [entry.oid]),
    step.before.get(home.metadataPath), current.get(home.metadataPath));
  const filed = await appendRefConflicts(context, ref, { entries, metadata }, conflicts);
  entries.set(home.metadataPath, { ...entry, oid: await writeRefBlob(context, canonicalize(metadata)) });
  // a pull reports these itself once it merges the published end, with the commands an ended item needs
  return retiredWithoutRecord(ref, metadata) ? [] : filed;
}

/**
 * A put that later moved a withdrawn end to another quarter changed only where that end stands, keeping its end batch, so
 * the end's inverse reads the move's placement and batch as its own write and withdraws them with it.
 */
function movedEnd(after: unknown, current: unknown, batches: ReadonlySet<string>): unknown {
  const written = object(after), held = object(current);
  if (!written || !held || typeof written.endBatch !== "string" || !batches.has(written.endBatch) || held.endBatch !== written.endBatch) return after;
  const moved: Record<string, unknown> = { ...written, batch: held.batch, placement: held.placement };
  const primary = object(written.primary), placement = object(held.primary)?.placement;
  if (primary) moved.primary = { ...primary, placement };
  return JSON.parse(JSON.stringify(moved)) as unknown;
}

function lineageMetadataSlice(value: unknown, uid: string): unknown {
  const metadata = object(value), formats = object(metadata?.formats), lineage = object(metadata?.lineage);
  const key = canonicalize({ kind: "lineage/transition", ownerUid: uid });
  return { formats: formats?.[key] === undefined ? {} : { [key]: formats[key] },
    lineage: lineage?.[uid] === undefined ? {} : { [uid]: lineage[uid] } };
}
