/** select the Errand identity and the reader at its observed pull request head */
import { storeRemedyText } from "../../lib/store/native-refusal.js";
import type { Store } from "../../lib/store/contract.js";
import type { OwnerIdentity } from "../../lib/store/identity.js";
import { acquireStoreErrandsWithFailure } from "../../lib/errand/store-discovery.js";
import { StoreRefusalError } from "../../lib/store/refusal-error.js";
import type { TransientIdentityRecord } from "../../lib/errand/identity-record.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { resolveConfiguredLanePolicy } from "./policy/lane-policy-config.js";
import { selectReviewSources, sourceAwaitingPullRequest } from "./policy/review-source-eligibility.js";
import { projectHostedStatusAwait } from "./status-singleton.js";
import type { LaneProgressProjection } from "./lane-progress.js";
import type { compareStandingReview } from "./runtime/standing-review-comparison.js";
import type { ReviewStatusPolicyJudgment } from "./status-judgment.js";
import type { RoutedReviewObligation } from "./status.js";

type StatusTarget = { readonly repository: string; readonly headRef: string; readonly headSha: string };
/** Exact positive claim, authoritative absence, or the existing status refusal. */
export type ErrandStatusSelection = { readonly kind: "none" } | { readonly kind: "blocked"; readonly detail: string } | {
  readonly kind: "matched";
  readonly record: Extract<TransientIdentityRecord, { kind: "errand"; purpose: "errand" }>;
  readonly workItem?: OwnerIdentity;
};

/**
 * check the exact branch, ordinary purpose, state, and retained repository against the supplied claims
 */
export function matchingOrdinaryErrand(
  records: readonly TransientIdentityRecord[],
  target: StatusTarget,
): ErrandStatusSelection {
  const matching = records.filter((record) => record.branch === target.headRef);
  if (matching.length === 0) return { kind: "none" };
  if (matching.length !== 1) {
    return { kind: "blocked", detail: "The target branch has ambiguous transient identity claims." };
  }
  const record = matching[0];
  if (record?.kind !== "errand" || record.purpose !== "errand"
    || (record.state !== "open" && record.state !== "awaiting-merge")) {
    return { kind: "blocked", detail: "The target branch does not carry an active ordinary Errand identity." };
  }
  if (record.state === "awaiting-merge" && (
    record.changeRequest.repositoryRef.toLowerCase() !== target.repository.toLowerCase()
    || record.changeRequest.headRef !== target.headRef
  )) {
    return { kind: "blocked", detail: "The Errand identity's change request does not match the exact target." };
  }
  return { kind: "matched", record };
}

/**
 * Read this identity's stored claims while retaining the selected primary's exact generation. Another owner's
 * unreadable record never blocks a matched claim; it blocks only absence, which an incomplete listing cannot establish.
 */
export async function readStoredStatusErrandSelection(store: Store, identity: string, target: StatusTarget): Promise<ErrandStatusSelection> {
  const acquired = await acquireStoreErrandsWithFailure(store);
  if ("failure" in acquired && acquired.failure.kind === "refused" && store.capabilities.stateOffBranch) {
    throw new StoreRefusalError(acquired.failure.refusal, true);
  }
  const inventory = acquired.acquisition;
  if (inventory.kind === "absent") return { kind: "none" };
  if (inventory.kind === "error") {
    const failure = "failure" in acquired ? acquired.failure : undefined;
    return { kind: "blocked", detail: failure?.kind === "unreadable"
      ? `${failure.condition} ${storeRemedyText(store, failure.remedy)}` : inventory.message };
  }
  const claims = inventory.records.flatMap((saved) => {
    const record = inventory.decoded.get(saved.reference.owner.name);
    return record?.kind === "errand" && record.purpose === "errand" && record.owner === identity
      ? [{ record, workItem: saved.reference.owner }] : [];
  });
  const selected = matchingOrdinaryErrand(claims.map(claim => claim.record), target);
  if (selected.kind === "none" && (inventory.missed || inventory.diagnostics.length > 0)) return { kind: "blocked",
    detail: `The stored Errand inventory is incomplete. ${inventory.diagnostics.map(item => `${item.condition} ${storeRemedyText(store, item.remedy)}`).join("; ") || "Restore the complete Errand inventory, then retry."}` };
  if (selected.kind !== "matched") return selected;
  const claim = claims.find(claim => claim.record === selected.record);
  if (claim === undefined) throw new Error("The selected Errand primary is unavailable. Retry status.");
  return { ...selected, workItem: claim.workItem };
}

/** resume the one acknowledged hosted request at this Errand claim and target */
export function projectErrandHostedAwait(input: { target: StatusTarget; pullRequest: number; workItem?: OwnerIdentity },
  repositoryId: string, errand: Extract<ErrandStatusSelection, { kind: "matched" }>["record"],
  progress: LaneProgressProjection): RoutedReviewObligation | undefined {
  if (progress.status !== "recorded") return undefined;
  const target = { repository: input.target.repository, headSha: input.target.headSha, pullRequest: input.pullRequest };
  const awaiting = progress.attempts.flatMap(attempt => {
    const vehicle = attempt.hosted?.handle?.vehicle;
    if (vehicle?.kind !== "errand" || vehicle.key !== errand.slug || vehicle.claimId !== errand.claimId
      || vehicle.branch !== errand.branch) return [];
    return projectHostedStatusAwait(attempt, { repositoryId, workItem: input.workItem, target, scope: "errand",
      detail: `Await the ${attempt.sourceId} review already requested on this pull request.` }) ?? [];
  });
  return awaiting.length === 1 ? awaiting[0] : undefined;
}

/** name the first hosted reader where the lane's initial selection uses the pull request */
export async function readFirstErrandStatus(input: Pick<ReviewStatusPolicyJudgment, "sourceId" | "localCodeReaderUnavailable">
  & { cwd: string; target: StatusTarget; pullRequest: number },
  comparison: Awaited<ReturnType<typeof compareStandingReview>> | undefined): Promise<RoutedReviewObligation> {
  const { settings } = await readConfigSettings(input.cwd);
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  const { repository, headSha } = input.target;
  const { sources: selected } = selectReviewSources({ sources, target: { repository, headSha, pullRequest: input.pullRequest },
    localCodeReaderUnavailable: input.localCodeReaderUnavailable,
    ...(input.sourceId === undefined ? {} : { invocation: { mode: "force", sourceId: input.sourceId } }) });
  const hosted = sourceAwaitingPullRequest({ sources: selected, lane: "standard", scope: "whole-target", pullRequest: null });
  const detail = hosted === undefined ? "No standard review is recorded for this Errand head."
    : `Request the first standard review from ${hosted} on the pull request.`;
  return { state: "review-required", detail, comparison };
}
