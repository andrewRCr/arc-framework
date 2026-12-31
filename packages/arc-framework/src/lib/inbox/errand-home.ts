/** shared receipt-based open-Errand holding check for start and abandon */
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { latestRoutingReceipt, type RoutingCoordinate } from "./receipts.js";
import type { InboxContext, InboxOutcome } from "./types.js";
import type { RecordReference } from "../store/identity.js";

/** a still-open Errand holds the source inbox's identity; ended homes are only reported */
export interface EntryErrandHome { held: { slug: string; owner: string | null; reference: RecordReference } | null; closed?: string }
/** resolve an inbox entry's latest description home without treating an unrelated same-ID receipt as authority
 * @param entryId - identity in the named inbox
 * @param inbox - qualified source inbox coordinate
 * @param context - complete receipt and lifecycle reader
 * @returns open holder, previously ended home, no Errand home, or observation refusal
 */
export async function openErrandHolding(entryId: string, inbox: RoutingCoordinate, context: InboxContext): Promise<InboxOutcome<EntryErrandHome>> {
  const latest = await latestRoutingReceipt(entryId, inbox, context);
  if (latest.status === "refused") return latest;
  const destination = latest.result?.destination;
  if (destination === undefined || ["personal", "project"].includes(destination.list)) return { status: "ok", result: { held: null } };
  const home = await resolveEntryList(destination.list, context);
  if (home.status === "refused") return home.refusal.code === "destination-refused" ? { status: "ok", result: { held: null } } : home;
  return { status: "ok", result: errandHome(home.result) };
}

/** read whether a resolved list is an open Errand's description, an ended one's, or neither */
export function errandHome({ kind, primary, owner }: ResolvedEntryList): EntryErrandHome {
  if (kind !== "work-item/description" || primary === null) return { held: null };
  return primary.placement?.kind === "completed" ? { held: null, closed: primary.reference.owner.name }
    : { held: { slug: primary.reference.owner.name, owner, reference: primary.reference } };
}
