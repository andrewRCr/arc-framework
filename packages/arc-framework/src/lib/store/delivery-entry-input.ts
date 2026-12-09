/** Stored metadata authority and reporting coordinates for read-only delivery inspection. */
import type { Store } from "./contract.js";
import type { StoreRecord } from "./read.js";
import type { StoreResult } from "./refusal.js";
import type { OwnerIdentity } from "./identity.js";
import { readWorkUnit, readLifecycleMetaFields } from "./lifecycle-write.js";
import { WorkUnitReadPlacementSchema } from "./placement.js";
import { workItemArtifactPath } from "./lifecycle-storage.js";
import { describeRecordConflicts } from "./conflict-diagnostics.js";

/** Exact work-item generation and its task kind's projected path, never a file-read authority. */
interface StoredDeliveryEntryInput { primary: StoreRecord; taskListPath: string }

/** Read delivery's selected primary and require a task-list binding without following a metadata path. */
export async function readStoredDeliveryEntryInput(checkoutRoot: string, store: Store, name: string,
  owner?: OwnerIdentity): Promise<StoreResult<StoredDeliveryEntryInput>> {
  const read = await readWorkUnit(store, name, owner);
  if (read.status === "refused") return read;
  const primary = read.result, fields = readLifecycleMetaFields(primary);
  if (fields.status === "refused") return fields;
  if (fields.result.taskList === null || primary.conflicts.length > 0) return { status: "refused", refusal: {
    code: "record-malformed", class: "recoverable", reference: primary.reference, rule: "delivery.task-list-binding",
    condition: fields.result.taskList === null ? "Task list unavailable." : `Delivery metadata has unresolved conflicts.${describeRecordConflicts(primary.conflicts)}`,
    remedy: {
      text: "Restore the design unit's task-list binding and resolve any named metadata conflicts, "
        + "then retry inspection.",
    },
  } };
  return { status: "ok", result: { primary, taskListPath: await workItemArtifactPath(checkoutRoot, primary.reference.owner.name, "tasks",
    WorkUnitReadPlacementSchema.parse(primary.placement), fields.result.cohort) } };
}
