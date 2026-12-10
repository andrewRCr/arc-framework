/** Files a refresh leaves in place: one its record still renders to, and an unopened archive change no stored change reaches. */
import { join } from "node:path";
import { sameReference } from "../identity.js";
import type { StoreRecord } from "../read.js";
import { gitBlobId, type ObjectFormat } from "./blob-id.js";
import { checkChange } from "./change-detection.js";
import type { ProjectionIndex, RecordEntry } from "./index-schema.js";
import { isArchivedPath } from "./paths.js";
import type { RenderedRecord } from "./record-render.js";
import { renderedRecordText } from "./staging.js";

/** One planned file's entry before this command and the rendering its record now lays. */
export interface SettledInPlaceInput {
  readonly checkout: string;
  /** The file's repository-relative path. */
  readonly path: string;
  readonly prior: ProjectionIndex["entries"][string] | undefined;
  readonly record: StoreRecord;
  readonly rendered: RenderedRecord;
  /** Whether the rendering lays the file read-only. */
  readonly protected: boolean;
  /** The racy-clean reference time a stat match must precede, null where none was read. */
  readonly reference: bigint | null;
  readonly format: ObjectFormat;
}

/**
 * Keep a settled file in place when its record renders to the bytes it was laid with, under the same protection, and the
 * file still holds them.
 * @param input - The path, its prior entry, and the record's rendering.
 * @returns The entry a replacement would have settled, the file's own stat kept, or null where the file must be laid.
 */
export async function keepSettledFileInPlace(input: SettledInPlaceInput): Promise<RecordEntry | null> {
  const { prior, format } = input;
  if (prior?.kind !== "record" || !isSettled(prior) || prior.protected !== input.protected) return null;
  const text = renderedRecordText({ path: input.path, record: input.record, content: input.rendered.content,
    notices: input.rendered.notices, format });
  if (gitBlobId(text, format) !== prior.written) return null;
  const verdict = await checkChange({ path: join(input.checkout, input.path), recorded: prior.stat, written: prior.written,
    reference: input.reference, format });
  if (verdict.status !== "clean" && verdict.status !== "hashed-clean") return null;
  return { ...prior, ...input.rendered.state, protected: input.protected, stat: verdict.stat, pending: false,
    base: { blob: gitBlobId(input.record.content, format), version: input.record.version } };
}

/**
 * Whether a rebuild leaves a local change to an archived file where it is. A rebuild visits every file, but only `arc edit`
 * lets an ordinary command take in an archived file's change, so an unopened one stays while the record and its open
 * conflicts are the ones the file was laid from. A stored change to either still reconciles with it.
 * @param input - The path, its prior entry, and the record as it is stored now.
 * @returns True where the file holds such a change; its entry then stays as it is too.
 */
export async function leavesUnopenedArchiveChange(input: Omit<SettledInPlaceInput, "rendered" | "protected">): Promise<boolean> {
  const { prior, record } = input;
  if (!isArchivedPath(input.path) || prior?.kind !== "record" || prior.opened === true || !isSettled(prior)
    || prior.base.version !== record.version || !holdsOpenConflicts(prior, record)) return false;
  const verdict = await checkChange({ path: join(input.checkout, input.path), recorded: prior.stat, written: prior.written,
    reference: input.reference, format: input.format });
  return verdict.status === "changed";
}

/** Whether the conflicts an entry records, drawn in its file or not, are exactly the record's open ones. */
function holdsOpenConflicts(entry: RecordEntry, record: StoreRecord): boolean {
  const held = [...entry.notices, ...entry.unshown, ...(entry.markers?.sets.flatMap(set => set.shows === "stored" ? [set.conflict] : []) ?? [])];
  return held.every(reference => record.conflicts.some(open => sameReference(open, reference)))
    && record.conflicts.every(open => held.some(reference => sameReference(open, reference)));
}

/** A file laid and confirmed: nothing awaits it, holds it, or is still being written or recorded for it. */
function isSettled(entry: RecordEntry): boolean {
  return !entry.pending && !entry.withheld && entry.refused === null && entry.inProgress === null
    && entry.handoff === undefined && entry.adoption === undefined && entry.persisted?.recording !== true;
}
