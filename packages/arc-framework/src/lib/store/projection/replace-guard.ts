/**
 * The replace guard: before a file is replaced or removed, it is re-checked by the racy rule, and an edit found there is
 * taken in first, then, for a replacement, the record's current version restaged, for at most three passes.
 */
import { projectionLayMode } from "./lay-mode.js";
import { removeProjectionAsideFile } from "./aside-cleanup.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { projectionLinkRemedy } from "./discovery-links.js";
import { linkInFolder } from "./lay-folder.js";
import type { Store } from "../contract.js";
import type { Remedy, StoreRefusal } from "../refusal.js";
import type { AsideWriterInput } from "./aside.js";
import type { ObjectFormat } from "./blob-id.js";
import { checkChange, readStat } from "./change-detection.js";
import { notAFileRemedy } from "./read-gate.js";
import type { FileStat, RecordEntry, RefusedMark } from "./index-schema.js";
import { parseStampedFile } from "./stamp.js";
import { stageRecordFile, type StagedFile } from "./staging.js";
import { unshownConflicts } from "./held-conflicts.js";
import type { RecordRenderer } from "./record-render.js";
import type { TakeInBase, TakeInHeld, TakeInPort, TakeInResult } from "./take-in-port.js";

/** How many times the guard re-checks a file, taking in an edit each finds, before leaving it to the next command. */
export const GUARD_PASSES = 3;

/** What a guarded replacement checks and stages. */
export interface ReplaceGuardInput {
  readonly checkpoint?: () => Promise<void>;
  /** A take-in restaged by this guard is landing in the saving checkout. */
  readonly saveLanding?: boolean;
  readonly checkout: string;
  /** The file's repository-relative path. */
  readonly path: string;
  readonly entry: RecordEntry;
  /** The record's version staged for the path, null for a removal, which stages nothing. */
  readonly staged: StagedFile | null;
  /** What write-back read of a file it just sent or drew a clash into, re-checked in place of the entry. */
  readonly baseline?: { readonly stat: FileStat; readonly blob: string };
  readonly reference: bigint | null;
  readonly format: ObjectFormat;
  readonly store: Store;
  readonly writer: AsideWriterInput;
  readonly takeIn: TakeInPort;
  readonly renderer: RecordRenderer;
}

/** What the guard decided. */
export type GuardResult =
  /**
   * Replace the file with `staged`, or, null, remove it; `moving` is the blob id the swap moves aside, as its copy's
   * record names it.
   */
  | { readonly kind: "replace"; readonly entry: RecordEntry; readonly staged: StagedFile | null; readonly moving: string }
  /** Leave the file in place, its entry marked pending, and refused where the take-in refused its edit. */
  | { readonly kind: "unreplaced"; readonly entry: RecordEntry; readonly cause: TakeInHeld | "unsettled" }
  /** Leave a withheld file as it is, its entry unchanged: the guard never writes over it or sends it. */
  | { readonly kind: "unreplaced"; readonly entry: RecordEntry; readonly cause: "withheld" }
  /** A directory or other nonregular object stays in place, with its contents and a repair route. */
  | { readonly kind: "unreplaced"; readonly entry: RecordEntry; readonly cause: "not-a-file"; readonly remedy: Remedy }
  /** The store refused the refresh's read: retryable, the file left in place and pending. */
  | {
    readonly kind: "unreplaced"; readonly entry: RecordEntry; readonly cause: "refresh-refused"; readonly refusal: StoreRefusal;
  };

/**
 * Guard one file's replacement or removal.
 * @param input - The file, what it is checked against, and how to take an edit in and restage.
 * @returns Whether to replace it, and the entry to record.
 */
export async function guardReplacement(input: ReplaceGuardInput): Promise<GuardResult> {
  // The guard never writes over a withheld file or sends it.
  if (input.entry.withheld) return { kind: "unreplaced", entry: input.entry, cause: "withheld" };
  // What a link in the path's folders leads to is someone else's: never read, so never taken in as an edit.
  const link = await linkInFolder(input.checkout, input.path);
  if (link !== null) return notAFile(input.entry, projectionLinkRemedy(link));
  if ((await readStat(join(input.checkout, input.path)))?.type === "other") {
    return notAFile(input.entry, notAFileRemedy(join(input.checkout, input.path)));
  }
  // A not-a-file hold settles once its path holds a regular file again, or nothing.
  return recheck(input.entry.refused?.reason === "not-a-file" ? { ...input, entry: { ...input.entry, refused: null } } : input);
}

function notAFile(entry: RecordEntry, remedy: Remedy): GuardResult {
  return { kind: "unreplaced", cause: "not-a-file", remedy, entry: { ...entry, pending: true, refused: { reason: "not-a-file", remedy } } };
}

/** Re-check the file, taking in an edit found there and restaging, for at most three passes. */
async function recheck(input: ReplaceGuardInput): Promise<GuardResult> {
  let { entry, staged } = input;
  let baseline: { readonly stat: FileStat | null; readonly blob: string } = input.baseline
    ?? { stat: entry.stat, blob: entry.written };
  const replace = (replaced: RecordEntry): GuardResult => ({ kind: "replace", entry: replaced, staged, moving: baseline.blob });
  for (let pass = 1; ; pass += 1) {
    let bytes: Uint8Array = new Uint8Array();
    const verdict = await checkChange({
      path: join(input.checkout, input.path), recorded: baseline.stat, written: baseline.blob, reference: input.reference,
      format: input.format,
    }, async (path) => (bytes = await readFile(path)));
    // A hash equal to what was written re-records the stat, so the next check matches it by stat alone.
    if (verdict.status === "hashed-clean") return replace({ ...entry, stat: verdict.stat });
    if (verdict.status !== "changed") return replace(entry);
    const base = baseOf(input.path, bytes, entry);
    const result = await input.takeIn({ checkout: input.checkout, path: input.path, copy: null, entry, base, observedEdit: true });
    // No edit: the stat seen becomes the file's baseline, so a later save to it still reads as one.
    if (result.answer === "no-edit") return unchangedReplacement(result, staged, verdict.stat, baseline.blob);
    if (result.answer !== "taken-in") return held(result, result.answer);
    if (pass === GUARD_PASSES) return { kind: "unreplaced", entry: { ...result.entry, pending: true }, cause: "unsettled" };
    ({ entry } = result);
    baseline = result.read;
    // A removal stages nothing, so its next pass re-checks what the take-in read.
    if (staged === null) continue;
    const restaged = await restage(input, entry, staged);
    if (restaged.status === "refused") {
      // A refused refresh is retryable: the file stays as it is, pending for the next command.
      return { kind: "unreplaced", entry: { ...restaged.entry, pending: true }, cause: "refresh-refused", refusal: restaged.refusal };
    }
    staged = restaged.result;
  }
}

/** A path holding something other than a regular file waits, with the repair its remedy names. */
export function notAFileHoldMark(remedy: Remedy): RefusedMark {
  return { reason: "The file is pending: its path is not a regular file.", remedy };
}

/** Report each path a batch left as it was because something at or above it, or a folder that kept going, stopped it. */
export function reportBlockedPaths(report: ((diagnostic: { path: string; copy: string | null; mark: RefusedMark }) => void) | undefined,
  blocked: ReadonlyMap<string, Remedy>): void {
  for (const [path, remedy] of blocked) report?.({ path, copy: null, mark: blockedPathMark(remedy) });
}

/** The mark of a path a file could not be put at or moved from, with the repair its remedy names. */
export function blockedPathMark(remedy: Remedy): RefusedMark {
  return { reason: "The file is pending: its path could not be written.", remedy };
}

/**
 * Report a guard hold once, from whichever step receives it, with the guard's or the store refusal's remedy. A withheld
 * file and a take-in's answer are reported where they arise.
 */
export function reportGuardHold(report: ((diagnostic: { path: string; copy: string | null; mark: RefusedMark }) => void) | undefined,
  path: string, copy: string | null, guarded: GuardResult): void {
  if (guarded.kind !== "unreplaced") return;
  const mark = guardHoldMark(guarded);
  if (mark !== null) report?.({ path, copy, mark });
}

function guardHoldMark(guarded: Extract<GuardResult, { kind: "unreplaced" }>): RefusedMark | null {
  if (guarded.cause === "not-a-file") return notAFileHoldMark(guarded.remedy);
  if (guarded.cause === "refresh-refused") {
    return { reason: `The edit landed, but restaging failed: ${guarded.refusal.condition}`, remedy: guarded.refusal.remedy };
  }
  if (guarded.cause === "unsettled") return { reason: "The file is pending: it stayed unsettled across repeated saves.",
    remedy: { text: "Let the editor finish saving; the next command will retry the file." } };
  return null;
}

function unchangedReplacement(result: Extract<TakeInResult, { answer: "no-edit" }>, staged: StagedFile | null,
  stat: FileStat, moving: string): GuardResult {
  return { kind: "replace", entry: { ...result.entry, stat: result.read?.stat ?? stat }, staged,
    moving: result.read?.blob ?? moving };
}

/** An answer that leaves the file in place, its edit there: pending, and refused where the take-in refused it. */
function held(result: TakeInResult, answer: TakeInHeld): GuardResult {
  const refused = "mark" in result ? result.mark : result.entry.refused;
  return { kind: "unreplaced", entry: { ...result.entry, pending: true, refused }, cause: answer };
}

/** The base a path's edit is taken in against: the stamp a Markdown file carries, else its entry's version. */
function baseOf(path: string, bytes: Uint8Array, entry: RecordEntry): TakeInBase {
  if (!path.endsWith(".md")) return { kind: "blob", blob: entry.base.blob };
  return { kind: "stamp", stamp: parseStampedFile(new TextDecoder().decode(bytes)).stamp };
}

type RestageResult = { readonly status: "ok"; readonly result: StagedFile }
  | { readonly status: "refused"; readonly refusal: StoreRefusal; readonly entry: RecordEntry };

/** Re-read the record's current version and stage it in place of what was staged. */
async function restage(input: ReplaceGuardInput, entry: RecordEntry, staged: StagedFile): Promise<RestageResult> {
  const read = await input.store.read({ reference: entry.reference });
  if (read.status !== "ok") return { ...read, entry };
  const restaged = await stageRecordFile({
    checkout: input.checkout, path: input.path, record: read.result, replacing: entry.base.blob, writer: input.writer,
    format: input.format, layMode: projectionLayMode(input.path, entry, input.saveLanding),
    readOnly: entry.protected, renderer: input.renderer, checkpoint: input.checkpoint,
  });
  if (restaged.status === "refused") return { ...restaged, entry: { ...entry, unshown: unshownConflicts(entry, read.result.conflicts) } };
  await input.checkpoint?.();
  await removeProjectionAsideFile(input.checkout, staged.location, input.checkpoint, false);
  return restaged;
}
