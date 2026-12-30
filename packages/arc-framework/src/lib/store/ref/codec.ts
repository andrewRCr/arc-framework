/** Decode captured state tree entries using registered record homes. */

import type { ReadPlacement } from "../placement.js";
import { FAMILY_REGISTRY } from "../registry.js";
import { OwnerIdentitySchema, STORED_UID_SOURCE, type OwnerIdentity, type RecordReference } from "../identity.js";
import { StoreRecordSchema, type StoreRecord, type ListingDiagnostic } from "../read.js";
import type { FamilyId } from "../catalog.js";
import type { RefBackendContext } from "./context.js";
import type { BatchObject } from "./batch-read.js";
import { storedKeyProblem } from "./path-admission.js";
import type { RecordMetadata, RefMetadata } from "./metadata.js";
import { readRefContent, recordDiagnostic, parsedOwnerProblem, type ContentReadStatus } from "./content-read.js";
import { decodeStoredReference, refOwnerType, rootFamily, type StoredPathMismatch } from "./path-decode.js";
export { rootFamily, lineageOwner } from "./path-decode.js";
import { refRecordVersion } from "./record-version.js";
import { refFormatKey } from "./format-key.js";
import { decodeChannel, decodeKey, type DecodeEvent, type DecodeKeyInput } from "../diagnostics.js";
import { freezeValueLike } from "./freeze-value.js";

/** Match a captured live ref against the registry, never another ref under the prefix. */
export function matchesFamilyRef(ref: string, family: FamilyId): boolean {
  const placement = FAMILY_REGISTRY[rootFamily(family)].ref;
  if (!placement || !("pattern" in placement)) return false;
  return matchesRefPattern(ref, placement.pattern);
}

/** Match only a directory that can contain a registered live ref. */
export function matchesFamilyRefDirectory(ref: string, family: FamilyId): boolean {
  const placement = FAMILY_REGISTRY[rootFamily(family)].ref;
  if (!placement || !("pattern" in placement)) return false;
  const parts = placement.pattern.split("/"), depth = ref.split("/").length;
  return depth < parts.length && matchesRefPattern(ref, parts.slice(0, depth).join("/"));
}

function matchesRefPattern(ref: string, pattern: string): boolean {
  const expression = escapeRegex(pattern).replace("<uid>", STORED_UID_SOURCE).replace("<id>", "[a-z0-9]+(?:-[a-z0-9]+)*");
  return new RegExp(`^${expression}$`, "u").test(ref);
}

/** Construct the ref's logical owner once its metadata supplies its current slug. */
export function refOwner(ref: string, family: FamilyId, metadata: RefMetadata): OwnerIdentity {
  return refOwnerNamed(ref, family, metadata.slug);
}

/** construct the logical owner of a ref's records under a given name, which only a work item and a cohort take from outside the ref */
export function refOwnerNamed(ref: string, family: FamilyId, name: string | undefined): OwnerIdentity {
  const type = refOwnerType(family);
  if (type === "person") return OwnerIdentitySchema.parse({ type, name: ref.split("/")[3] });
  if (type === "project") return OwnerIdentitySchema.parse({ type, name: "project" });
  return OwnerIdentitySchema.parse({ type, name, uid: ref.split("/").at(-1) });
}

/** Decode an admitted stored reference, preserving exact-path owner diagnostics. */
export function decodeReference(context: Pick<RefBackendContext, "registry">, owner: OwnerIdentity, family: FamilyId, path: string,
  metadata: RefMetadata, object?: BatchObject | null): RecordReference | StoredPathMismatch | null {
  const decoded = decodeStoredReference(context.registry, owner, family, path, metadata, object);
  return decoded && "owner" in decoded && storedKeyProblem(context, decoded, path) ? null : decoded;
}

/** Caller-owned decoding semantics for point reads and immutable saved state. */
export interface RefRecordDecodeOptions { pointRead?: boolean; saved?: boolean }

interface RecordDecode {
  reference: RecordReference;
  object: BatchObject;
  stored: RecordMetadata;
  path: string;
  conflicts: RecordReference[];
  placementOverride?: ReadPlacement;
  saved?: boolean;
  mode: Extract<DecodeKeyInput, { type: "record" }>["mode"];
}

/** Turn a captured blob and owner metadata into the contract's logical record. */
export function decodeRecord(context: RefBackendContext, reference: RecordReference, object: BatchObject, stored: RecordMetadata,
  path: string, conflicts: RecordReference[] = [], placementOverride?: ReadPlacement, options: RefRecordDecodeOptions = {}): StoreRecord | ListingDiagnostic {
  const input: RecordDecode = { reference, object, stored, path, conflicts, placementOverride, saved: options.saved,
    mode: options.pointRead ? "point" : "listing" };
  return memoizedDecode(input, object.readMemo?.records, status => decodeRecordValue(context, input, status));
}

/** validate a listing entry without retaining its decoded record */
export function validateRecord(context: RefBackendContext, reference: RecordReference, object: BatchObject, stored: RecordMetadata,
  path: string, placementOverride?: ReadPlacement, saved?: boolean): ListingDiagnostic | null {
  const input: RecordDecode = { reference, object, stored, path, conflicts: [], placementOverride, saved, mode: "validation" };
  return memoizedDecode(input, object.readMemo?.validations, status => {
    const result = decodeRecordValue(context, input, status);
    return "reference" in result ? null : result;
  });
}

function memoizedDecode<T>(input: RecordDecode, outcomes: Map<string, T> | undefined, decode: (status: ContentReadStatus) => T): T {
  const { object, stored } = input;
  const memo = object.type === "blob" && stored.metadataBlob !== undefined ? outcomes : undefined;
  const key = memo || decodeChannel.hasSubscribers ? recordDecodeKey(input) : undefined;
  const kept = key === undefined ? undefined : memo?.get(key);
  if (kept !== undefined) return kept;
  if (key !== undefined && decodeChannel.hasSubscribers) {
    decodeChannel.publish({ key, session: object.readSessionId ?? null } satisfies DecodeEvent);
  }
  const status: ContentReadStatus = { unkeptParse: false };
  const result = decode(status);
  // even a value-like outcome must let the next read rerun a parse the session could not keep
  if (key !== undefined && memo && !status.unkeptParse && freezeValueLike(result)) memo.set(key, result);
  return result;
}

function decodeRecordValue(context: RefBackendContext, input: RecordDecode, status: ContentReadStatus): StoreRecord | ListingDiagnostic {
  const { reference, object, stored, path, conflicts, placementOverride, saved, mode } = input;
  const { metadata } = stored;
  const kind = context.registry[reference.kind];
  const primary = reference.kind === metadata.primary?.role || reference.kind === "cohort/document";
  const formatVersion = metadata.formats[refFormatKey(reference)] ?? 1;
  if (formatVersion > kind.formatVersion) return recordDiagnostic(path, { kind: "unknown-format-version",
    condition: "Stored format version is newer than this build supports." }, saved);
  const decoded = readRefContent(kind, object.bytes, object, mode === "point", status);
  if ("condition" in decoded) return recordDiagnostic(path, decoded, saved);
  const formerNames = reference.owner.type === "work-item" && reference.owner.uid
    ? metadata.lineageFormerSlugs?.[reference.owner.uid] ?? [] : [];
  const mismatch = parsedOwnerProblem(reference, decoded.fields, formerNames);
  if (mismatch) return recordDiagnostic(path, mismatch, saved);
  const placement = recordPlacement(metadata, placementOverride);
  const record = StoreRecordSchema.safeParse({ reference, ...decoded, formatVersion, conflicts,
    version: refRecordVersion(reference, object.oid, metadata, formatVersion),
    ...(placement ? { placement } : {}), ...(primary && metadata.primary?.links ? { links: metadata.primary.links } : {}),
    ...(primary && reference.owner.type === "work-item" ? { aliases: metadata.formerSlugs ?? [] } : {}),
    ...(reference.kind === "lineage/transition" ? { aliases: formerNames } : {}),
  });
  if (record.success) return record.data;
  const diagnostic = recordDiagnostic(path, { kind: "malformed", condition: record.error.message }, saved);
  return record.error.issues.every(issue => issue.path[0] === "placement") ? { ...diagnostic, rule: "placement" } : diagnostic;
}

/** resolve the same placement for selection and for the decoded record */
export function recordPlacement(metadata: RefMetadata, override?: ReadPlacement): ReadPlacement | undefined {
  return override ?? metadata.primary?.placement ?? metadata.placement;
}

function recordDecodeKey({ reference, object, stored, path, conflicts, placementOverride, mode, saved }: RecordDecode): string {
  return decodeKey({ type: "record", reference, contentBlob: object.oid, metadataBlob: stored.metadataBlob ?? stored.metadata,
    path, conflicts, placement: placementOverride, mode, source: saved ? "saved" : "live" });
}

function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"); }
