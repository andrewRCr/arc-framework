/** open design units, cohorts and Errands, as a store returns them all in one read of their metadata */
import type { Slug } from "../kernel/schema/slug.js";
import type { RecordReference } from "./identity.js";
import type { StoreRefusal } from "./refusal.js";

/** what an open item with a stored record is; a partial Errand keeps none, so a store never returns one */
export type OpenWorkType = "work-unit" | "cohort" | "errand";

/** one open item; its content is not read, so a caller that needs more reads the record at `reference` */
export interface OpenWorkItem {
  readonly type: OpenWorkType;
  readonly name: Slug;
  readonly formerNames: readonly Slug[];
  readonly uid: string;
  readonly reference: RecordReference;
}

/** a live item whose metadata could not be read: its name is not known, nor whether it is a design unit or an Errand */
export interface UnreadWorkItem {
  readonly family: "work-item" | "cohort";
  readonly uid: string;
  readonly refusal: StoreRefusal;
}

/** every open item, and each one that could not be read, so a name found in neither is over only when `unread` is empty */
export interface OpenWork {
  readonly items: readonly OpenWorkItem[];
  readonly unread: readonly UnreadWorkItem[];
}

/**
 * describe an open item from its primary record's reference
 * @param reference - the resolved reference of a design unit, a cohort or an Errand
 * @param formerNames - the names it had before, from its metadata
 * @returns the item
 */
export function openWorkItem(reference: RecordReference, formerNames: readonly Slug[]): OpenWorkItem {
  const { owner, kind } = reference;
  if (owner.type === "person" || owner.uid === undefined) throw new Error(`An open item needs a resolved owner, not ${kind} of ${owner.name}`);
  const type = kind === "cohort/document" ? "cohort" : kind === "work-item/record" ? "errand" : "work-unit";
  return { type, name: owner.name, formerNames, uid: owner.uid, reference };
}
