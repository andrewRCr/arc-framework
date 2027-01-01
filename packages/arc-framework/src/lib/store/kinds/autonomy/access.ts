/** read and replace the grant of one Errand's work through the store */
import type { Store } from "../../contract.js";
import { recordReferences, type OwnerIdentity, type RecordReference, type RecordVersion } from "../../identity.js";
import type { CallerProvenance } from "../../links.js";
import type { StoreRefusal, StoreResult } from "../../refusal.js";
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

/**
 * replace the grant read at one version. a write that lost a race is never made again here, since a grant hands over
 * authority and the person's answer was about what stood before
 * @param change - the grant to store, and the version it replaces or null where there was none
 */
export async function replaceAutonomyGrant(store: Pick<Store, "read" | "write">, owner: OwnerIdentity,
  change: { grant: AutonomyGrant; expected: RecordVersion | null }, provenance: CallerProvenance): Promise<AutonomyGrantChange> {
  const written = await store.write({ action: "put", reference: recordReferences["work-item/autonomy-grant"](owner),
    content: writeAutonomyGrant(change.grant), expected: change.expected, provenance });
  if (written.status === "ok") return { status: "written" };
  if (written.refusal.code !== "version-conflict") return written;
  const found = await readStoredAutonomyGrant(store, owner);
  return found.status === "refused" ? found : { status: "moved-on", found: found.result };
}
