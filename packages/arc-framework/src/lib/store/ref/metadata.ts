/** Canonical, strictly parsed metadata for each state ref or archive folder. */

import { z } from "zod";
import { SlugSchema, ArchiveQuarterSchema } from "../../kernel/index.js";
import { canonicalize } from "../../kernel/canonical/canonical-json.js";
import { WritePlacementSchema } from "../placement.js";
import { LinksSchema } from "../links.js";
import type { Remedy } from "../refusal.js";
import type { KindId } from "../catalog.js";
import { StoredUidSchema } from "../identity.js";
import type { BatchObject, RefTreeEntry } from "./batch-read.js";
import { metadataParseChannel, type MetadataParseEvent } from "../diagnostics.js";
import { freezeValueLike } from "./freeze-value.js";

/** The supported metadata format, including retained primary facts and lineage names. */
export const RefMetadataSchema = z.strictObject({
  formatVersion: z.literal(1), slug: SlugSchema.optional(), formerSlugs: z.array(SlugSchema).optional(),
  primary: z.strictObject({ role: z.enum(["work-item/meta", "work-item/record"]), placement: WritePlacementSchema,
    links: LinksSchema.optional() }).optional(),
  placement: z.strictObject({ kind: z.literal("completed"), quarter: ArchiveQuarterSchema }).optional(),
  lineage: z.record(StoredUidSchema, SlugSchema).optional(),
  lineageFormerSlugs: z.record(StoredUidSchema, z.array(SlugSchema)).optional(),
  endBatch: z.string().optional(), batch: z.string().optional(),
  formats: z.record(z.string(), z.number().int().positive()),
});
/** Metadata decoded from its canonical JSON value. */
export type RefMetadata = z.infer<typeof RefMetadataSchema>;

/** Establish usable metadata without assigning the caller's failure outcome. */
export function parseRefMetadata(object: BatchObject | null | undefined, namespace?: string): RefMetadata | null {
  if (object?.type !== "blob") return null;
  const memo = object.readMemo?.metadata;
  let metadata = memo?.get(object.oid);
  if (metadata === undefined) {
    metadata = parseMetadataBlob(object);
    if (memo && freezeValueLike(metadata)) memo.set(object.oid, metadata);
  }
  if (namespace && /^refs\/arc\/(?:history\/)?(?:work|cohort)\//u.test(namespace) && !metadata?.slug) return null;
  return metadata;
}

function parseMetadataBlob(object: BatchObject): RefMetadata | null {
  if (metadataParseChannel.hasSubscribers) {
    metadataParseChannel.publish({ blobId: object.oid, session: object.readSessionId ?? null } satisfies MetadataParseEvent);
  }
  try {
    const canonical = canonicalize(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(object.bytes)));
    const parsed = RefMetadataSchema.safeParse(JSON.parse(canonical));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}

/** Parsed metadata and the ID of its acquired blob, when sourced from storage. */
export interface RecordMetadata { metadata: RefMetadata; metadataBlob?: string }

/** Acquisition and decoding are separate facts, so callers can select the correct failure policy. */
export type RefMetadataRead = { kind: "absent" } | { kind: "missing" } | { kind: "unparseable" }
  | ({ kind: "parsed" } & RecordMetadata);

/** Read a metadata entry through the objects returned by its batch. */
export function readRefMetadata(namespace: string | undefined, entry: RefTreeEntry | undefined,
  objects: ReadonlyMap<string, BatchObject | null>): RefMetadataRead;
/** Read a present object already acquired through a path query. */
export function readRefMetadata(namespace: string | undefined, object: BatchObject): RefMetadataRead;
/** Keep entry absence, object loss, and metadata decoding distinct. */
export function readRefMetadata(namespace: string | undefined, source: RefTreeEntry | BatchObject | undefined,
  objects?: ReadonlyMap<string, BatchObject | null>): RefMetadataRead {
  if (source === undefined) return { kind: "absent" };
  const object = "bytes" in source ? source : objects?.get(source.oid);
  if (object == null) return { kind: "missing" };
  const metadata = parseRefMetadata(object, namespace);
  return metadata === null ? { kind: "unparseable" } : { kind: "parsed", metadata, metadataBlob: object.oid };
}

/** The kind a work-item primary handle names: the owner's recorded primary role, else the handle's own kind. */
export function canonicalPrimaryKind(kind: KindId, metadata: Pick<RefMetadata, "primary">): KindId {
  return kind === "work-item/meta" || kind === "work-item/record" ? metadata.primary?.role ?? kind : kind;
}

/** Describe the observed metadata condition and a forward-only repair route. */
export function metadataFailure(namespace: string): { condition: string; remedy: Remedy } {
  return { condition: `Metadata on ${namespace} is missing or cannot be parsed`, remedy: {
    text: `Repair ${namespace} forward: commit its metadata file from the last parsing tip on top of its current tip in the store repository, then retry.`,
  } };
}

/** Explain why repairing the current tip cannot decode a malformed ancestor. */
export function historicalMetadataFailure(namespace: string): { condition: string; remedy: Remedy } {
  return { condition: `Historical metadata on ${namespace} is missing or cannot be parsed.`, remedy: {
    text: "Restore original missing historical objects if available; a forward repair cannot change an ancestor. "
      + "For changes, compare readable saved states in an interval after repair. Do not infer historical metadata.",
  } };
}

/** A saved state never takes a forward repair, so its unparseable metadata names the historical remedy. */
export function unparsedMetadata(namespace: string, saved = false): { condition: string; remedy: Remedy } {
  return saved ? historicalMetadataFailure(namespace) : metadataFailure(namespace);
}
