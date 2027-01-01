/** read and replace the grant of one Errand's work through the store */
import type { Store } from "../../contract.js";
import { recordReferences, type OwnerIdentity, type RecordReference, type RecordVersion } from "../../identity.js";
import type { CallerProvenance } from "../../links.js";
import type { StoreRefusal, StoreResult } from "../../refusal.js";
import type { RecordObservation } from "../../write.js";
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

/**
 * store a grant together with the log that holds the entry its generation names, and settle each conflict that the grant
 * had when it was read. nothing is written where either record or its conflicts have changed since. a write that lost
 * that race is never made again here, since a grant hands over authority and the answer was about what stood before
 * @param change - the grant, the whole log with its new entries, and the two records as the caller read them
 */
export async function replaceAutonomyGrant(store: Pick<Store, "read" | "batch">, owner: OwnerIdentity,
  change: { grant: AutonomyGrant; log: string; standing: StandingGrantRecords }, provenance: CallerProvenance): Promise<AutonomyGrantChange> {
  const grant = recordReferences["work-item/autonomy-grant"](owner), log = recordReferences["work-item/autonomy-log"](owner);
  const before = change.standing.grant.status === "none" ? null : change.standing.grant, logBefore = change.standing.log;
  const written = await store.batch({ provenance, writes: [
    { action: "put", reference: grant, content: writeAutonomyGrant(change.grant), expected: before?.version ?? null, resolves: [...before?.conflicts ?? []] },
    { action: "put", reference: log, content: change.log, expected: logBefore?.version ?? null },
  ], observations: [observe(grant, before), observe(log, logBefore)] });
  if (written.status === "ok") return { status: "written" };
  if (written.refusal.code !== "version-conflict") return written;
  const found = await readStoredAutonomyGrant(store, owner);
  return found.status === "refused" ? found : { status: "moved-on", found: found.result };
}

// the store merges a log written over one that has moved on, so only an observation holds the log to what was read
function observe(reference: RecordReference, read: RecordState | null): RecordObservation {
  return { reference, expected: read === null ? null : { version: read.version, conflicts: [...read.conflicts] } };
}

/** what became of an entry added to the log. one that lost a race wrote nothing */
export type AutonomyLogChange = { status: "written" | "moved-on" } | { status: "refused"; refusal: StoreRefusal };

/**
 * store the log with its new entries, and nothing else, only while the grant and the log are both as they were read. an act
 * is admitted by what the two said, and the store would otherwise merge its entry into a log that has since said stop
 * @param change - the whole log with its new entries, and the two records as the caller read them
 */
export async function addToAutonomyLog(store: Pick<Store, "batch">, owner: OwnerIdentity, change: { log: string; standing: StandingGrantRecords },
  provenance: CallerProvenance): Promise<AutonomyLogChange> {
  const grant = recordReferences["work-item/autonomy-grant"](owner), log = recordReferences["work-item/autonomy-log"](owner), { standing } = change;
  const written = await store.batch({ provenance,
    writes: [{ action: "put", reference: log, content: change.log, expected: standing.log?.version ?? null }],
    observations: [observe(grant, standing.grant.status === "none" ? null : standing.grant), observe(log, standing.log)] });
  if (written.status === "ok") return { status: "written" };
  return written.refusal.code === "version-conflict" ? { status: "moved-on" } : written;
}
