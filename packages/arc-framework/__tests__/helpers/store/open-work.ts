/** every open item of the in-memory store, from the facts the ref store keeps in an item's metadata */
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { familyOf, openWorkItem, type OpenWork, type StoreResult } from "../../../src/lib/store/index.js";
import type { ReferenceContext } from "./context.js";
import type { MemoryRecord } from "./model.js";
import { namespaceAdmission, ok, refused } from "./refusals.js";

/**
 * read every open design unit, cohort and Errand
 * @param context - the namespace; a family marked unreadable stands for damaged metadata on each of its items
 * @returns the open items, and each one in an unreadable family
 */
export function openWorkReference({ state }: ReferenceContext): StoreResult<OpenWork> {
  const refusal = namespaceAdmission(state);
  if (refusal) return refused(refusal);
  const live = [...state.records.values()].filter(({ reference, placement }) => placement?.kind !== "completed"
    && ["work-item/meta", "work-item/record", "cohort/document"].includes(reference.kind));
  const unreadable = ({ reference }: MemoryRecord) => state.unreadable.has(familyOf(reference.kind));
  const item = ({ reference, formerSlugs }: MemoryRecord) => openWorkItem(reference, formerSlugs.map(name => SlugSchema.parse(name)));
  return ok(structuredClone({
    items: live.filter(record => !unreadable(record)).map(item),
    unread: live.filter(unreadable).map(record => {
      const { type, uid } = item(record);
      return { family: type === "cohort" ? "cohort" as const : "work-item" as const, uid, refusal: { code: "namespace-corrupt" as const,
        class: "terminal" as const, namespace: "memory", condition: `The metadata of ${uid} cannot be read.`,
        remedy: { text: "Restore the family from a saved state." } } };
    }),
  }));
}
