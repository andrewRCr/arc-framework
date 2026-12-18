/** select singleton publication from the exact design unit and its delivery intent */
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { unwrapReviewRecordResult } from "../../../lib/store/kinds/review/access-shared.js";
import { readWorkUnit } from "../../../lib/store/lifecycle-write.js";

import { readStoredSubmissionBoundary } from "../../../lib/store/kinds/review/integration-boundary/access.js";
import { RepositoryDeliveryMemberLookup } from "../hosts/local/delivery-member-lookup.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";

type SingletonOwner = { type: "work-item"; name: string; uid: string };

/** resolve the native singleton before any managed review subject is read */
export async function readSingletonPublicationOwner(input: ReviewInvocationInput & ReviewInvocationContext,
  name: string, baseBranch: string): Promise<SingletonOwner | null> {
  if (!input.store.capabilities.stateOffBranch) return null;
  const owner = input.workItem;
  if (owner?.type !== "work-item" || owner.name !== name || owner.uid === undefined) {
    throw new ReviewOwnerSelectionError("invalid-input", "Publication requires the exact design-unit generation.",
      { text: "Select the linked design unit, then retry." });
  }
  unwrapReviewRecordResult(input.store, await readWorkUnit(input.store, name, owner));
  const delivery = await new RepositoryDeliveryMemberLookup({ ...input, readOnly: true }).resolveReservationRecords(name,
    baseBranch === "" ? { status: "unestablished" } : { status: "established", ref: `refs/heads/${baseBranch}` });
  if (delivery.status === "unavailable") {
    throw new ReviewOwnerSelectionError("corrupt-state", "The design unit's delivery intent is unavailable.",
      { text: "Restore the delivery plan inventory, then retry." });
  }
  return delivery.status === "absent" ? { type: owner.type, name: owner.name, uid: owner.uid } : null;
}

/** bind the standard review lane to one design-unit generation and head */
export function singletonPublicationLineage(ownerUid: string, headSha: string) {
  return { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: ownerUid, headSha } as const;
}

export type SingletonPublicationLineage = ReturnType<typeof singletonPublicationLineage>;

/** read the modern lane for a singleton that has entered the head-bound publication path */
export async function readSingletonPublicationLineage(input: ReviewInvocationInput & ReviewInvocationContext,
  inputTarget: { baseRef: string; headSha: string }): Promise<SingletonPublicationLineage | undefined> {
  const { store, workItem } = input;
  if (!store.capabilities.stateOffBranch || workItem?.type !== "work-item" || workItem.uid === undefined) return undefined;
  const boundary = await readStoredSubmissionBoundary(input.cwd, workItem.name, { store, owner: workItem });
  if (boundary?.schemaVersion === 3) return singletonPublicationLineage(workItem.uid, inputTarget.headSha);
  if (boundary !== null || await readSingletonPublicationOwner(input, workItem.name, inputTarget.baseRef) === null) return undefined;
  return singletonPublicationLineage(workItem.uid, inputTarget.headSha);
}
