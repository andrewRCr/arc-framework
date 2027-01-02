/** the open Errand that an approved entry was started as, so that a start with nobody asked goes on with it when it is run again */
import type { Slug } from "../kernel/schema/slug.js";
import type { Store } from "../store/contract.js";
import type { StoreResult } from "../store/refusal.js";
import { readAutonomyRecords } from "./read-standing.js";

/** a start as it was asked for: the slug of its Errand, the entry at the version the queue offered, and who starts it */
export interface RepeatedStart { readonly slug: Slug; readonly entry: string; readonly version: string; readonly identity: string }

/**
 * find the open Errand that an earlier run of this start made. it is the one under the same slug whose grant came from this
 * entry as it was then, and no Errand that the entry went to another way is taken for it
 * @returns its UID, or null where there is none
 */
export async function findStartedErrand(store: Pick<Store, "lookup" | "read" | "readMany">, { slug, entry, version, identity }: RepeatedStart): Promise<StoreResult<string | null>> {
  const found = await store.lookup({ kind: "slug", slug });
  // a slug that names several work items has no one Errand to go on with, and the start says so itself
  if (found.status === "refused") return found.refusal.code === "not-found" || found.refusal.code === "ambiguous-match" ? { status: "ok", result: null } : found;
  const primary = await store.read({ reference: found.result.reference });
  if (primary.status === "refused") return primary;
  const { reference: { kind, owner }, placement } = primary.result;
  if (kind !== "work-item/record" || placement?.kind !== "active" || owner.type !== "work-item" || owner.uid === undefined) return { status: "ok", result: null };
  const read = await readAutonomyRecords(store, owner);
  if (read.status === "refused") return read;
  const { grant: stored } = read.result.records, grant = stored.status === "whole" ? stored.grant : null;
  const same = grant?.giver.identity === identity && grant.source?.some(from => from.entry === entry && from.version === version) === true;
  return { status: "ok", result: same ? owner.uid : null };
}
