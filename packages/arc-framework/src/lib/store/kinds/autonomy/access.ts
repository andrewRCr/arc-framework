/** read and replace the grant of one Errand's work through the store */
import { WholeRecordConflictSchema } from "../../conflict.js";
import type { Store } from "../../contract.js";
import { recordReferences, type OwnerIdentity, type RecordReference, type RecordVersion } from "../../identity.js";
import type { CallerProvenance } from "../../links.js";
import type { StoreRefusal, StoreResult } from "../../refusal.js";
import type { Mutation, RecordObservation } from "../../write.js";
import { readAutonomyGrant, writeAutonomyGrant, type AutonomyGrantReading } from "./grant-codec.js";
import type { AutonomyGrant } from "./grant-schema.js";

/** what the store holds for a work item's grant, with the version and conflicts that a change to it has to name */
export type StoredAutonomyGrant = { status: "none" }
  | (AutonomyGrantReading & { version: RecordVersion; conflicts: readonly RecordReference[] });

/** what became of a change to a grant. one that lost a race applied nothing and gives what stands now */
export type AutonomyGrantChange = { status: "written" } | { status: "moved-on"; found: StoredAutonomyGrant }
  | { status: "refused"; refusal: StoreRefusal };

/** read a work item's grant, keeping one this build can't read whole apart from none at all */
export async function readStoredAutonomyGrant(store: Pick<Store, "read">, owner: OwnerIdentity): Promise<StoreResult<StoredAutonomyGrant>> {
  const read = await store.read({ reference: recordReferences["work-item/autonomy-grant"](owner) });
  if (read.status === "refused") return read.refusal.code === "not-found" ? { status: "ok", result: { status: "none" } } : read;
  const { content, version, conflicts } = read.result;
  return { status: "ok", result: { ...readAutonomyGrant(content), version, conflicts } };
}

/** the grant and the log of one work item as its caller read them, which a change to the grant is made over */
export interface StandingGrantRecords { readonly grant: StoredAutonomyGrant; readonly log: RecordState | null }

/** what a write names of a record to be sure that it is still as it was read */
interface RecordState { readonly version: RecordVersion; readonly conflicts: readonly RecordReference[] }

/** a change to a grant, always with the entry in the log that says so */
export interface GrantWrite {
  /** the grant as it is to stand, or null where the log alone says what became of it and the stored grant stays as it is */
  readonly grant: AutonomyGrant | null;
  /** the whole log with its new entries */
  readonly log: string;
  /** the two records as the caller read them */
  readonly standing: StandingGrantRecords;
}

/**
 * plan a change to a grant, for a caller with a batch of its own. both records are observed, so the batch applies nothing
 * where either or its conflicts have changed since they were read. a grant written settles each conflict it had then
 */
export function planAutonomyGrantWrite(owner: OwnerIdentity, { grant, log, standing }: GrantWrite): { writes: Mutation[]; observations: RecordObservation[] } {
  const grantRecord = recordReferences["work-item/autonomy-grant"](owner), logRecord = recordReferences["work-item/autonomy-log"](owner);
  const before = standing.grant.status === "none" ? null : standing.grant;
  return { writes: [
    ...grant === null ? [] : [{ action: "put" as const, reference: grantRecord, content: writeAutonomyGrant(grant), expected: before?.version ?? null, resolves: [...before?.conflicts ?? []] }],
    { action: "put", reference: logRecord, content: log, expected: standing.log?.version ?? null },
  ], observations: [observe(grantRecord, before), observe(logRecord, standing.log)] };
}

/**
 * make a change to a grant, or to the log alone, in one batch. a write that lost a race is never made again here, since a
 * grant hands over authority and the answer was about what stood before, and an act was admitted by what the two said then
 */
export async function replaceAutonomyGrant(store: Pick<Store, "read" | "batch">, owner: OwnerIdentity, change: GrantWrite, provenance: CallerProvenance): Promise<AutonomyGrantChange> {
  const written = await store.batch({ provenance, ...planAutonomyGrantWrite(owner, change) });
  if (written.status === "ok") return { status: "written" };
  if (written.refusal.code !== "version-conflict") return written;
  const found = await readStoredAutonomyGrant(store, owner);
  return found.status === "refused" ? found : { status: "moved-on", found: found.result };
}

// the store merges a log written over one that has moved on, so only an observation holds the log to what was read
function observe(reference: RecordReference, read: RecordState | null): RecordObservation {
  return { reference, expected: read === null ? null : { version: read.version, conflicts: [...read.conflicts] } };
}

/** one version of a grant as this build reads it, with its text for what it can't read */
export type KeptAutonomyGrant = AutonomyGrantReading & { readonly text: string };

/**
 * read each version of a grant that a sync kept, both sides of every conflict, since the stored grant can be another again
 * by now. each text comes once, the stored one among them. one that this build can't read whole says so, and so does a
 * conflict it can't read. a conflict settled since is left out
 */
export async function readClashingGrants(store: Pick<Store, "read">, stored: StoredAutonomyGrant): Promise<KeptAutonomyGrant[]> {
  const kept = stored.status === "none" ? [] : await Promise.all(stored.conflicts.map(reference => store.read({ reference })));
  const texts = new Set(kept.flatMap(read => read.status === "ok" ? sidesOf(read.result.content) : []));
  return [...texts].map(text => ({ ...readAutonomyGrant(text), text }));
}

/** the text of each side of a conflict, or of the whole conflict where it has none to tell apart */
function sidesOf(conflict: string): string[] {
  let value: unknown;
  try { value = JSON.parse(conflict); } catch { return [conflict]; }
  const parsed = WholeRecordConflictSchema.safeParse(value);
  return !parsed.success ? [conflict] : [parsed.data.current, parsed.data.incoming].flatMap(({ value: side }) => side === null ? [] : [side.content]);
}
