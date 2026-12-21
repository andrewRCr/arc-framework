/** Derive completed Errand paths from the timestamp already recorded at retirement. */
import { deserializeTransientIdentityRecord } from "../../errand/identity-record.js";
import { isLegacyCompletedErrandPath, type ArcLayoutAddress } from "../../layout/index.js";
import { ErrandReadPlacementSchema } from "../placement.js";
import type { StoreRecord } from "../read.js";
import type { RefusedMark } from "./index-schema.js";

type ErrandAddress = Extract<ArcLayoutAddress, { kind: "errand-description" }>;
type CompletedErrandAddress = ErrandAddress & { placement: Extract<ErrandAddress["placement"], { kind: "completed" }> };

/** Read the close order from the archived primary, separately from changes to the description. */
export function completedErrandAddress(primary: StoreRecord): CompletedErrandAddress | null {
  if (primary.reference.kind !== "work-item/record") return null;
  const slug = primary.reference.owner.name;
  const placement = ErrandReadPlacementSchema.safeParse(primary.placement);
  if (!placement.success || placement.data.kind !== "completed") return null;
  const decoded = deserializeTransientIdentityRecord(primary.content, slug);
  if (decoded.kind !== "valid" || decoded.record.kind !== "errand" || decoded.record.purpose !== "errand") return null;
  const closeOrder = new Date(decoded.record.updatedAt).toISOString().replaceAll(/[:.]/gu, "");
  return { kind: "errand-description", slug, placement: { ...placement.data, closeOrder } };
}

/** Name the flat path that an older index can still prove belongs to an exact Errand. */
export function legacyCompletedErrandPath(address: CompletedErrandAddress): string {
  return `.arc/completed/${address.placement.quarter}/errand-${address.slug}.md`;
}

/** An unbound path in the old layout is never authority to apply a correction. */
export function legacyCompletedErrandMark(path: string): RefusedMark | null {
  if (!isLegacyCompletedErrandPath(path)) return null;
  return { reason: `${path} is at the former flat location for a completed Errand.`,
    remedy: { text: "Keep those bytes, open the matching description in the quarter's errands folder with arc edit, then reapply the correction and run arc save." } };
}
