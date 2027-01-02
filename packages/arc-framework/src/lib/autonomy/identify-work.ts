/** find which work in flight a name stands for, since a name goes to other work once its holder has finished */
import { acquireStoreErrands } from "../errand/store-discovery.js";
import { SlugSchema } from "../kernel/index.js";
import type { Store } from "../store/contract.js";
import { StoredUidSchema } from "../store/identity.js";
import type { WorkOverlap } from "../store/kinds/autonomy-log/index.js";
import { listLifecycleIndex } from "../store/lifecycle-index.js";

/** other work by its name, as a reader of work in flight or a session gives it */
export interface NamedOverlap { readonly workItem: string; readonly kind?: "work-unit" | "errand"; readonly uid?: string; readonly owner?: string; readonly paths: readonly string[] }

/**
 * find the UID of other work that is known by name alone, among the work in flight. a name that fits none of it, or more
 * than one, is kept without a UID, so it is never taken for work that has one
 */
export async function identifyWork(store: Store, named: readonly NamedOverlap[]): Promise<readonly WorkOverlap[]> {
  const live = named.some(({ uid }) => uid === undefined) ? await listLiveWork(store) : [];
  return named.map(({ workItem, kind, uid, owner, paths }) => {
    const fitting = live.filter(work => work.name === workItem && (kind === undefined || work.kind === kind) && (owner === undefined || work.owner === owner));
    const own = uid ?? (fitting.length === 1 ? fitting[0]?.uid : undefined);
    return { workItem: SlugSchema.parse(workItem), ...own === undefined ? {} : { uid: StoredUidSchema.parse(own) }, paths: [...paths] };
  });
}

interface LiveWork { readonly kind: "work-unit" | "errand"; readonly name: string; readonly owner: string | undefined; readonly uid: string | undefined }

async function listLiveWork(store: Store): Promise<readonly LiveWork[]> {
  const [errands, units] = await Promise.all([acquireStoreErrands(store), listLifecycleIndex(store, { locations: ["active"] })]);
  return [
    ...errands.kind !== "complete" ? [] : [...errands.decodedByRecord].map(([{ reference: { owner } }, record]): LiveWork =>
      ({ kind: "errand", name: record.slug, owner: "owner" in record ? record.owner : undefined, uid: "uid" in owner ? owner.uid : undefined })),
    ...units.status === "refused" || units.result.status !== "complete" ? [] : units.result.index.entries().map(({ reference: { owner }, fields }): LiveWork =>
      ({ kind: "work-unit", name: owner.name, owner: fields.owner ?? undefined, uid: "uid" in owner ? owner.uid : undefined })),
  ];
}
