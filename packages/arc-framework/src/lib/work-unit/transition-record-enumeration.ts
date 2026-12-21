/** Validate and group one complete transition-record namespace snapshot. */

import {
  LineageRecordSchema,
  parseLineageRecord,
  type LineageRecord,
} from "../store/kinds/lineage/index.js";
import type { StoreRecord } from "../store/read.js";
import { SlugSchema } from "../kernel/schema/slug.js";

const decoder = new TextDecoder("utf-8", { fatal: true });
const RECORD_FILENAME_PATTERN = /^([^/]+)\.json$/u;

/** One raw Git namespace entry supplied without a repository path. */
export interface TransitionRecordEnumerationEntry {
  filename: string;
  mode: string;
  type: string;
  content: Uint8Array;
}

type TransitionEntry = TransitionRecordEnumerationEntry | { filename: string; record: Pick<StoreRecord, "content" | "fields"> };

/** All transition records whose content names the same origin. */
export interface TransitionRecordOriginGroup {
  origin: string;
  records: readonly LineageRecord[];
}

/** Complete namespace result before an origin-specific projection. */
export type TransitionRecordEnumerationResult =
  | { status: "valid"; groups: readonly TransitionRecordOriginGroup[] }
  | { status: "namespace-corrupt"; filename?: string };

/** Validate every entry before exposing deterministic content-origin groups. */
export function validateTransitionRecordEnumeration(
  entries: readonly TransitionEntry[],
): TransitionRecordEnumerationResult {
  const recordsByOrigin = new Map<string, LineageRecord[]>();
  const orderedEntries = [...entries].sort((left, right) =>
    compareUtf8(left.filename, right.filename)
    || Buffer.compare(orderingBytes(left), orderingBytes(right)));
  for (const entry of orderedEntries) {
    const filenameMatch = RECORD_FILENAME_PATTERN.exec(entry.filename);
    if (filenameMatch?.[1] === undefined
      || !SlugSchema.safeParse(filenameMatch[1]).success) {
      return { status: "namespace-corrupt", filename: entry.filename };
    }
    const record = lineageFields(entry);
    if (record === null) {
      return { status: "namespace-corrupt", filename: entry.filename };
    }
    const records = recordsByOrigin.get(record.origin.name) ?? [];
    records.push(record);
    recordsByOrigin.set(record.origin.name, records);
  }
  return {
    status: "valid",
    groups: [...recordsByOrigin.entries()]
      .sort(([left], [right]) => compareUtf8(left, right))
      .map(([origin, records]) => ({ origin, records })),
  };
}

function lineageFields(entry: TransitionEntry): LineageRecord | null {
  if ("record" in entry) {
    const fields = LineageRecordSchema.safeParse(entry.record.fields);
    return fields.success ? fields.data : null;
  }
  if (entry.mode !== "100644" || entry.type !== "blob") return null;
  try { return parseLineageRecord(decoder.decode(entry.content)); }
  catch { return null; }
}

function orderingBytes(entry: TransitionEntry): Buffer {
  return "record" in entry ? Buffer.from(entry.record.content) : Buffer.from(entry.content);
}

function compareUtf8(left: string, right: string): number {
  return Buffer.compare(Buffer.from(left), Buffer.from(right));
}
