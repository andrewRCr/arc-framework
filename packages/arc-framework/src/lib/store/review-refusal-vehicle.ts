/** Recover the vehicle for a refusal raised while reading review facts without their primary. */
import { deserializeTransientIdentityRecord } from "../errand/identity-record.js";
import type { Store } from "./contract.js";
import { recordReferences, type OwnerIdentity } from "./identity.js";
import { FrontlineReviewWorkError, type FrontlineReviewVehicle } from "./kinds/review/stored-frontline.js";

/** The exact work item's vehicle, if its primary can be read. */
export async function frontlineReviewVehicle(store: Pick<Store, "read">,
  owner: OwnerIdentity): Promise<FrontlineReviewVehicle | undefined> {
  if (owner.type !== "work-item") return undefined;
  try {
    const primary = await store.read({ reference: recordReferences["work-item/meta"](owner) });
    const record = primary.status === "ok" ? primary
      : await store.read({ reference: recordReferences["work-item/record"](owner) });
    if (record.status !== "ok") return undefined;
    if (record.result.reference.kind === "work-item/meta") return "unit";
    const decoded = deserializeTransientIdentityRecord(record.result.content, record.result.reference.owner.name);
    if (decoded.kind === "valid") return decoded.record.kind === "errand" ? "Errand" : "unit";
  } catch {
    // A primary read failure cannot replace the original refusal.
  }
  return undefined;
}

/** Fill in the vehicle from the raiser's lookup, else from the exact work item when its primary can be read. */
export async function completeFrontlineReviewVehicle(error: FrontlineReviewWorkError,
  store: Pick<Store, "read"> | undefined, owner: OwnerIdentity | undefined): Promise<void> {
  await error.completeVehicle();
  if (error.vehicle !== undefined || store === undefined || owner === undefined) return;
  error.vehicle = await frontlineReviewVehicle(store, owner);
}

/** A rejection handler that fills a shared refusal's vehicle from the work item its step ran for, then rethrows. */
export function completingFrontlineReviewVehicle(
  owner: () => { store?: Pick<Store, "read"> | undefined; workItem?: OwnerIdentity | undefined },
): (error: unknown) => Promise<never> {
  return async error => {
    if (error instanceof FrontlineReviewWorkError) {
      const { store, workItem } = owner();
      await completeFrontlineReviewVehicle(error, store, workItem);
    }
    throw error;
  };
}
