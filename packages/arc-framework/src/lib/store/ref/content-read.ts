/** Canonical content decoding and actionable per-record read defects. */

import { canonicalize } from "../../kernel/canonical/canonical-json.js";
import { LineageRecordSchema } from "../kinds/lineage/index.js";
import { sameOwner, type RecordReference } from "../identity.js";
import { ConflictRecordSchema } from "../conflict.js";
import type { KindDefinition, RecordParser } from "../registry.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../limits.js";
import type { ListingDiagnostic } from "../read.js";
import { refObjectFault } from "./object-fault.js";
import type { BatchObject } from "./batch-read.js";
import type { CapturedRefDiagnostic } from "./capture-diagnostic.js";
import { contentParseChannel, type ContentParseEvent } from "../diagnostics.js";
import { freezeValueLike } from "./freeze-value.js";
import { unreadRecordRemedy } from "../unread-record-remedy.js";

/** A content defect whose diagnostic receives its stored path at the caller. */
/** a record defect, and whether this build merely holds no kind for its path, as when a newer build wrote it */
export interface ContentProblem { kind: ListingDiagnostic["kind"]; condition: string; unknownPath?: true }
export type RefContentParse = { content: string; parsed?: ReturnType<RecordParser> } | ContentProblem;

/** indicates whether this read performed a parse that the session did not keep */
export interface ContentReadStatus { unkeptParse: boolean }

/** read exact prose or canonical never-projected JSON, with optional parse retention status */
export function readRefContent(kind: KindDefinition, bytes: Uint8Array, blob: BatchObject | undefined,
  pointRead = false, status?: ContentReadStatus): { content: string; fields?: unknown } | ContentProblem {
  const decoded = readContentParse(kind, bytes, blob, status);
  if (!("content" in decoded)) return decoded;
  const { content, parsed } = decoded;
  // a refusal that sets aside only some entries keeps the record readable; its writes still refuse
  if (parsed && !parsed.success && !pointRead && parsed.readable === undefined) return { kind: "malformed", condition: parsed.error };
  return { content, ...(parsed?.success ? { fields: parsed.data } : {}) };
}

function readContentParse(kind: KindDefinition, bytes: Uint8Array, blob: BatchObject | undefined, status?: ContentReadStatus): RefContentParse {
  const memo = blob?.readMemo?.contents;
  const key = memo ? `${blob.oid}:${kind.id}` : undefined;
  const previous = key === undefined ? undefined : memo?.get(key);
  if (previous) {
    if (status) status.unkeptParse = false;
    return previous;
  }
  const work = { parsed: false };
  let kept = false;
  try {
    const result = parseRefContent(kind, bytes, work);
    if (key !== undefined && memo && freezeValueLike(result)) {
      memo.set(key, result);
      kept = true;
    }
    return result;
  } finally {
    if (status) status.unkeptParse = work.parsed && !kept;
    if (work.parsed && blob && contentParseChannel.hasSubscribers) {
      contentParseChannel.publish({ blobId: blob.oid, kind: kind.id, kept,
        session: blob.readSessionId ?? null } satisfies ContentParseEvent);
    }
  }
}

function parseRefContent(kind: KindDefinition, bytes: Uint8Array, work: { parsed: boolean }): RefContentParse {
  if (kind.projection !== "never" && bytes.byteLength > PROJECTED_RECORD_MAX_BYTES) {
    return { kind: "oversized", condition: `Projected records cannot exceed ${PROJECTED_RECORD_MAX_BYTES} UTF-8 bytes` };
  }
  const canonicalJson = kind.projection === "never";
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: !canonicalJson }).decode(bytes);
    if (canonicalJson) {
      work.parsed = true;
      content = canonicalize(JSON.parse(content));
    }
  } catch (error) { return { kind: "malformed", condition: `Stored content is invalid: ${String(error)}` }; }
  const parser = kind.parser;
  if (parser) work.parsed = true;
  return { content, parsed: parser?.call(kind, content) };
}

/** Describe a record defect without losing its exact stored entry path. */
export function recordDiagnostic(path: string, problem: ContentProblem, saved = false): CapturedRefDiagnostic {
  if (problem.kind === "unreadable") return refObjectFault(path, "missing", { condition: problem.condition, saved,
    ...saved ? { remedy: { text: `Restore or fetch the original missing objects for saved entry ${path}, then retry this saved state.` } } : {},
  }).diagnostic;
  const { unknownPath, ...defect } = problem;
  return { ...defect, key: path, remedy: { text: unknownPath || problem.kind === "unknown-format-version"
    ? unreadRecordRemedy(path, saved ? "saved" : "current")
    : saved ? `Select a readable saved state or read current state after repairing ${path}; a forward repair cannot change the saved bytes.`
    : `Repair the stored entry at ${path}, then retry.` } };
}

/** Qualify a decoded record's location after its archive folder has been selected. */
export function archivedRecordDiagnostic(ref: string, root: string, diagnostic: CapturedRefDiagnostic): CapturedRefDiagnostic {
  const key = `${ref}:${root}${diagnostic.key}`;
  const text = diagnostic.remedy.text.includes(diagnostic.key)
    ? diagnostic.remedy.text.replaceAll(diagnostic.key, key) : `${diagnostic.remedy.text} Archive entry: ${key}.`;
  return { ...diagnostic, key, storedPath: diagnostic.key, remedy: { ...diagnostic.remedy, text } };
}

/** Compare a parsed origin or conflict target with its containing ref's owner. */
export function parsedOwnerProblem(reference: RecordReference, fields: unknown, formerNames: readonly string[] = []): ContentProblem | null {
  if (reference.kind.endsWith("/conflict-record")) {
    const conflict = ConflictRecordSchema.safeParse(fields);
    const target = conflict.success ? conflict.data.record.owner : null;
    const matches = target && (target.type !== "person" && target.uid !== undefined
      ? sameOwner(reference.owner, target) : target.type === reference.owner.type && target.name === reference.owner.name);
    if (target && !matches) return {
      kind: "key-mismatch", condition: "Stored conflict names an owner other than its ref's metadata",
    };
  }
  return reference.kind === "lineage/transition" ? lineageOriginProblem(reference, fields, formerNames) : null;
}

function lineageOriginProblem(reference: RecordReference, fields: unknown, formerNames: readonly string[]): ContentProblem | null {
  const lineage = LineageRecordSchema.safeParse(fields);
  if (!lineage.success) return null;
  const { origin } = lineage.data;
  const sameUid = reference.owner.type === "work-item" && origin.uid !== undefined && origin.uid === reference.owner.uid;
  if (origin.name === reference.owner.name && (origin.uid === undefined || sameUid)) return null;
  if (sameUid && formerNames.includes(origin.name)) return null;
  return { kind: "key-mismatch", condition: "Stored lineage origin names an owner other than its registry metadata" };
}
