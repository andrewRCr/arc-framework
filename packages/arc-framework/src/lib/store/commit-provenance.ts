/** Git message encoding for structured storage provenance and legacy history. */

import type { RecordReference } from "./identity.js";
import type { RemovalRecord } from "./removal-record.js";
import { CallerProvenanceSchema, StoredProvenanceSchema, type CallerProvenance, type StoredProvenance } from "./links.js";

/** Render one ref commit's provenance using its first changed record as the owner. */
export function renderStoreCommitMessage(provenance: CallerProvenance, reference: RecordReference,
  batchId: string, actor?: string): string {
  const owner = reference.owner;
  return renderMessage(provenance, owner.name, batchId, actor, "uid" in owner ? owner.uid : undefined);
}

/** Name a validated empty-quarter merge by namespace rather than inventing an affected record owner. */
export function renderEmptyArchiveMergeMessage(ref: string, batchId: string, actor?: string): string {
  if (!/^refs\/arc\/archive\/\d{4}-q[1-4]$/u.test(ref)) throw new Error("An empty archive merge requires an archive-quarter ref");
  return renderMessage({ verb: "sync", lifecycleAction: "merge" }, ref, batchId, actor);
}

function renderMessage(provenance: CallerProvenance, subject: string, batchId: string, actor?: string, ownerUid?: string): string {
  return `${encodeValue(provenance.verb)} ${subject}\n\n${[
    `Arc-Lifecycle-Action: ${encodeValue(provenance.lifecycleAction)}`,
    ...(provenance.promotionPull ? [`Arc-Promotion-Pull: ${JSON.stringify(provenance.promotionPull)}`] : []),
    ...(provenance.codeHead ? [`Arc-Code-Head: ${provenance.codeHead}`] : []),
    ...(provenance.archiveInventory ? ["Arc-Archive-Inventory: required"] : []),
    ...(provenance.archiveOperand ? [`Arc-Archive-Operand: ${provenance.archiveOperand}`] : []),
    ...(provenance.cohortCloseout ? [`Arc-Cohort-Closeout: ${JSON.stringify(provenance.cohortCloseout)}`] : []),
    ...(provenance.removals ? [`Arc-Removals: ${JSON.stringify(provenance.removals)}`] : []),
    ...(ownerUid ? [`Arc-Owner: ${ownerUid}`] : []),
    `Arc-Batch: ${batchId}`,
    ...(actor ? [`Arc-Actor: ${actor}`] : []),
  ].join("\n")}\n`;
}

/** Recover structured provenance for a changed record, retaining unstructured messages verbatim. */
export function parseStoreCommitProvenance(message: string, reference: RecordReference): StoredProvenance {
  const { subject, trailers } = readTrailers(message);
  try {
    const owner = reference.owner;
    const parsed = StoredProvenanceSchema.safeParse({
      verb: decodeValue(subject.slice(0, subject.lastIndexOf(" "))),
      lifecycleAction: decodeValue(trailers.get("Lifecycle-Action") ?? ""),
      ...(trailers.has("Promotion-Pull") ? { promotionPull: JSON.parse(trailers.get("Promotion-Pull") ?? "") as unknown } : {}),
      ...(trailers.has("Code-Head") ? { codeHead: trailers.get("Code-Head") } : {}),
      ...(trailers.get("Archive-Inventory") === "required" ? { archiveInventory: true } : {}),
      ...(trailers.has("Archive-Operand") ? { archiveOperand: trailers.get("Archive-Operand") } : {}),
      ...(trailers.has("Cohort-Closeout") ? { cohortCloseout: JSON.parse(trailers.get("Cohort-Closeout") ?? "") as unknown } : {}),
      ...(trailers.has("Removals") ? { removals: JSON.parse(trailers.get("Removals") ?? "") as unknown } : {}),
      reference, ...("uid" in owner && owner.uid ? { ownerUid: owner.uid } : {}),
      batchId: trailers.get("Batch") ?? "",
    });
    if (parsed.success) return parsed.data;
  } catch { /* A legacy message can contain text that is not JSON. */ }
  return { message };
}

/**
 * read the removals a commit message records, whatever its other trailers say
 * @param message - the message of a commit that carries an `Arc-Removals` trailer
 * @returns the removals with their write's batch ID, or null where this version cannot read them
 */
export function parseCommitRemovals(message: string): { batchId: string; removals: RemovalRecord[] } | null {
  const { trailers } = readTrailers(message), batchId = trailers.get("Batch");
  try {
    const parsed = CallerProvenanceSchema.shape.removals.unwrap().safeParse(JSON.parse(trailers.get("Removals") ?? ""));
    return parsed.success && batchId ? { batchId, removals: parsed.data } : null;
  } catch { return null; }
}

function readTrailers(message: string): { subject: string; trailers: Map<string | undefined, string | undefined> } {
  const lines = message.split("\n"), [subject = ""] = lines;
  // Git lines end only at a newline, so a value keeps any other line separator it holds; the subject is never a trailer.
  return { subject, trailers: new Map(lines.slice(1).flatMap((line) => {
    const match = /^Arc-([A-Za-z-]+): (.*)$/su.exec(line);
    return match ? [[match[1], match[2]] as const] : [];
  })) };
}

function encodeValue(value: string): string {
  return /[\p{Cc}]/u.test(value) || value.startsWith('"') ? JSON.stringify(value) : value;
}

function decodeValue(value: string): unknown {
  return value.startsWith('"') ? JSON.parse(value) : value;
}
