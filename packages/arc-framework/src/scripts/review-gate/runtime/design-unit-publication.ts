/** whether the design unit a review belongs to is published, as its own record says */
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { unwrapReviewRecordResult } from "../../../lib/store/kinds/review/access-shared.js";
import { readLifecycleMetaFields, readWorkUnit } from "../../../lib/store/lifecycle-write.js";
import type { ReviewResult } from "../core/review-result.js";
import type { ReviewInvocationContext } from "./invocation.js";

/** whether a design unit's own record says its publication is claimed, which a pull request lookup misses at an unpushed head */
export async function isDesignUnitPublished({ store }: Pick<ReviewInvocationContext, "store">, owner: OwnerIdentity): Promise<boolean> {
  const primary = unwrapReviewRecordResult(store, await readWorkUnit(store, owner.name, owner));
  return unwrapReviewRecordResult(store, readLifecycleMetaFields(primary)).state !== "Active";
}

/** the design unit a result was produced for, where its publication is its own to claim */
export function responseSingleton(input: Pick<ReviewInvocationContext, "workItem">, result: ReviewResult): OwnerIdentity | undefined {
  const { lineage } = result.admission;
  return lineage.kind === "head-bound" && lineage.vehicleKind === "singleton" ? result.workItem ?? input.workItem : undefined;
}
