/** select singleton publication from the exact design unit and its delivery intent */
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { unwrapReviewRecordResult } from "../../../lib/store/kinds/review/access-shared.js";
import { readWorkUnit } from "../../../lib/store/lifecycle-write.js";
import { sameOwner, type OwnerIdentity } from "../../../lib/store/identity.js";
import { SlugSchema } from "../../../lib/kernel/index.js";
import { RepositoryDeliveryPlanStore, RepositoryDeliveryStateStore } from "../../../lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../../lib/delivery/plan.js";
import type { DeliveryPlanV1 } from "../../../lib/delivery/schema.js";
import { validateDeliveryStateAgainstPlan } from "../../../lib/delivery/state.js";
import { RepositoryGitCommonStatePublisher } from "../../../lib/git-common-state.js";
import type { Store } from "../../../lib/store/contract.js";

import { readStoredSubmissionBoundary } from "../../../lib/store/kinds/review/integration-boundary/access.js";
import type { StoredReviewIntegrationBoundary } from "../../../lib/store/kinds/review/integration-boundary/schema.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";

type SingletonOwner = OwnerIdentity & { type: "work-item"; uid: string };

/** guide a singleton back to its head-bound pre-publication route */
export function singletonPrePublicationRequired(name: string, condition: string): ReviewOwnerSelectionError {
  const argv = ["arc", "review", "pre-publication", name];
  return new ReviewOwnerSelectionError("invalid-input", condition, {
    text: "Start pre-publication review from the linked checkout", argv,
  });
}

/** describe a singleton's stored Candidate-era boundary */
export function olderSingletonBoundary(name: string): ReviewOwnerSelectionError {
  return singletonPrePublicationRequired(name, `The design unit \`${name}\` has an older publication boundary.`);
}

/** stop before using an older singleton boundary as live review authority */
export async function refuseOlderSingletonBoundary(input: ReviewInvocationInput & ReviewInvocationContext,
  name: string, baseBranch: string, boundary: StoredReviewIntegrationBoundary | null): Promise<void> {
  if (boundary !== null && boundary.schemaVersion !== 3 && await readSingletonPublicationOwner(input, name, baseBranch) !== null) {
    throw olderSingletonBoundary(name);
  }
}

/** check the bound design unit before a review command uses any saved authority */
export async function requireCurrentReviewPublication(input: ReviewInvocationInput & ReviewInvocationContext,
  baseBranch?: string): Promise<void> {
  const { workItem, cwd, store } = input;
  if (!store.capabilities.stateOffBranch || workItem?.type !== "work-item") return;
  const primary = await readWorkUnit(store, workItem.name, workItem);
  if (primary.status === "refused" && primary.refusal.code === "not-found") return;
  const owner = unwrapReviewRecordResult(store, primary).reference.owner;
  const boundary = await readStoredSubmissionBoundary(cwd, owner.name, { store, owner });
  if (boundary === null || boundary.schemaVersion === 3) return;
  await refuseOlderSingletonBoundary({ ...input, workItem: owner }, owner.name,
    baseBranch ?? (await readConfigSettings(cwd)).settings["branch.base"], boundary);
}

/** require a Candidate-based vehicle before using Candidate review authority */
export async function requireCandidateReviewVehicle(input: ReviewInvocationInput, baseBranch: string): Promise<void> {
  const { workItem, store, projectId } = input;
  if (workItem?.type !== "work-item" || store?.capabilities.stateOffBranch !== true || projectId === undefined) return;
  const primary = await readWorkUnit(store, workItem.name, workItem);
  if (primary.status === "refused" && primary.refusal.code === "not-found") return;
  const owner = unwrapReviewRecordResult(store, primary).reference.owner;
  if (await readSingletonPublicationOwner({ ...input, store, projectId, workItem: owner }, owner.name, baseBranch) === null) return;
  throw singletonPrePublicationRequired(owner.name, "The selected review belongs to a retained Candidate.");
}

/** resolve the native singleton before any managed review subject is read */
export async function readSingletonPublicationOwner(input: ReviewInvocationInput & ReviewInvocationContext,
  name: string, baseBranch: string): Promise<SingletonOwner | null> {
  if (!input.store.capabilities.stateOffBranch) return null;
  const owner = input.workItem;
  if (owner?.type !== "work-item" || owner.name !== name || owner.uid === undefined) {
    throw new ReviewOwnerSelectionError("invalid-input", "Publication requires the exact design-unit generation.",
      { text: "Select the linked design unit, then retry." });
  }
  const primary = unwrapReviewRecordResult(input.store, await readWorkUnit(input.store, name, owner));
  const delivery = await readPrivateDeliveryIntent(input, owner, primary.aliases, baseBranch).catch(() => undefined);
  if (delivery === undefined) {
    throw new ReviewOwnerSelectionError("corrupt-state", "The design unit's delivery intent is unavailable.",
      { text: "Restore the delivery plan inventory, then retry." });
  }
  return delivery ? null : { ...owner, type: "work-item", uid: owner.uid };
}

async function readPrivateDeliveryIntent(input: ReviewInvocationInput & ReviewInvocationContext, owner: OwnerIdentity,
  aliases: readonly string[] | undefined, baseBranch: string): Promise<boolean | undefined> {
  const publisher = input.reads?.publisher ?? new RepositoryGitCommonStatePublisher(input.exec, input.cwd);
  const plans = await new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec).enumerateCurrentReadOnly();
  if (plans.status === "refused") return undefined;
  const exact = plans.value.filter(plan => plan.workUnitId === owner.name);
  if (exact.length > 1) return undefined;
  const plan = exact[0];
  if (plan !== undefined) {
    const state = await new RepositoryDeliveryStateStore(publisher).read(plan.planId);
    if (state.status === "refused") return undefined;
    return state.value === null || validateDeliveryStateAgainstPlan(state.value.value, plan).status === "valid" ? true : undefined;
  }
  const formerNames = aliases === undefined ? undefined : new Set(aliases);
  const possible = plans.value.filter(candidate => formerNames?.has(candidate.workUnitId) !== false);
  return readFormerDeliveryIntent(input.store, possible, owner, baseBranch, aliases !== undefined);
}

async function readFormerDeliveryIntent(store: Store, plans: readonly DeliveryPlanV1[], owner: OwnerIdentity, baseBranch: string,
  hasAliasEvidence: boolean): Promise<false | undefined> {
  if (plans.length === 0) return false;
  if (baseBranch === "") return undefined;
  for (const plan of plans) {
    const found = await store.lookup({ kind: "slug", slug: SlugSchema.parse(plan.workUnitId) });
    if (found.status === "refused") {
      if (!hasAliasEvidence && found.refusal.code === "not-found") continue;
      return undefined;
    }
    const { reference } = found.result;
    // a claimed former name needs repair if it still leads here or is held by a different kind of record
    if (sameOwner(reference.owner, owner) || (hasAliasEvidence && reference.kind !== "work-item/meta")) return undefined;
  }
  return false;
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
  if (await readSingletonPublicationOwner(input, workItem.name, inputTarget.baseRef) === null) return undefined;
  if (boundary !== null) throw olderSingletonBoundary(workItem.name);
  return singletonPublicationLineage(workItem.uid, inputTarget.headSha);
}
