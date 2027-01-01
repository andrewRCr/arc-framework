/** exact merged-tail finalization for ordinary v3 Errands */

import { caughtErrorMessage as message } from "../errors.js";
import type { EntryRefusal } from "../inbox/left-entry.js";
import type { LocusChangeRequestV1 } from "../locus/schema/index.js";
import { projectLocusIdentity, type TransientIdentityRecord } from "./identity-record.js";
import type { OrdinaryErrandRecord } from "./identity-transitions.js";
import type { ChangeRequestLifecycleEvidence } from "./change-request-lifecycle.js";
import type { ErrandErrorCode, ErrandRefusalReason } from "./result-common.js";
import {
  createTerminalEntryRefusal,
  createTerminalOperationOutcome,
  type TerminalOperationOutcome,
} from "./terminal-result.js";

type IdentityRead =
  | { kind: "ready"; record: TransientIdentityRecord | null }
  | { kind: "refused"; reason: string }
  | { kind: "error"; message: string };

/**
 * the exact completion evidence close finalizes against, paired with the record that owns it.
 *
 * an Errand that left first carries its change request on the record; one that stayed in its
 * checkout through its own merge carries none, so the coordinates are observed at finalization
 * instead. an unchanged Errand carries the exact head proven equal across its branch and base.
 * every arm reaches later cleanup and retirement through this target.
 */
export type CloseTarget =
  | {
      readonly kind: "merged";
      readonly record: OrdinaryErrandRecord;
      readonly changeRequest: LocusChangeRequestV1;
      readonly recordedHeadAncestry?: "locally-proven";
    }
  | {
      readonly kind: "unchanged-base";
      readonly record: OrdinaryErrandRecord;
      readonly headSha: string;
    };

export type CloseTargetResolution =
  | { kind: "resolved"; changeRequest: LocusChangeRequestV1; recordedHeadAncestry?: "locally-proven" }
  | { kind: "unchanged-base"; headSha: string }
  | { kind: "refused"; reason: ErrandRefusalReason; message: string }
  | { kind: "error"; message: string };

export type CloseRefCleanupResult =
  | {
      kind: "applied" | "idempotent";
      /** head of the local Errand branch this cleanup deleted, when it deleted one */
      deletedLocalHead?: string;
    }
  | { kind: "refused"; reason: ErrandRefusalReason; message: string }
  | { kind: "error"; message: string };

/** durable exact-target retention completed before close deletes preservation refs */
export type CloseTargetRetentionResult =
  | { kind: "applied" | "idempotent"; target: CloseTarget }
  | { kind: "refused"; reason: ErrandRefusalReason; message: string }
  | { kind: "error"; message: string };

export type CloseInboxResult =
  | {
      kind: "removed" | "absent";
      nextOffer: Extract<TerminalOperationOutcome, { outcome: "applied" | "idempotent" }>["nextOffer"];
    }
  | { kind: "refused"; reason: string }
  | { kind: "error"; message: string };

type RetirementResult =
  | { kind: "applied" | "idempotent" }
  | { kind: "refused"; reason: string }
  | { kind: "error"; message: string };

/** renewable proof that a base-context close still occupies its authorized checkout state */
export type CloseAuthorityResult =
  | {
      kind: "valid";
      /** a registered checkout still on the Errand branch after its local ref is gone */
      displacedCheckout?: string;
    }
  | { kind: "refused"; reason: ErrandRefusalReason; message: string }
  | { kind: "error"; message: string };

export interface CloseAuthorityGuard {
  /** registered checkout the settled close continues from */
  readonly checkoutPath: string;
  revalidate(): Promise<CloseAuthorityResult>;
}

/** checkout and role settlement completed before identity-bearing state may retire */
export type CloseLocusSettlementResult =
  | {
      kind: "applied" | "idempotent";
      guard: CloseAuthorityGuard | null;
      parentCheckoutPath: string | null;
    }
  | { kind: "refused"; reason: ErrandRefusalReason; message: string }
  | { kind: "error"; message: string };

/**
 * what local occupancy permits for the exact Errand under close.
 *
 * required rather than optional: an omitted reading would silently restore the unguarded path, in
 * which host truth alone authorized deleting refs beneath a checkout another session still holds.
 */
export type CloseOccupancyResult =
  | { kind: "clear"; settle(): Promise<CloseLocusSettlementResult> }
  | { kind: "refused"; entryRefusal: EntryRefusal }
  | { kind: "refused"; reason: ErrandRefusalReason; message: string }
  | { kind: "error"; message: string };

export interface CloseOrdinaryErrandDependencies {
  readIdentity(): Promise<IdentityRead>;
  resolveTarget(record: OrdinaryErrandRecord): Promise<CloseTargetResolution>;
  readLifecycle(target: CloseTarget): Promise<ChangeRequestLifecycleEvidence>;
  readOccupancy(target: CloseTarget): Promise<CloseOccupancyResult>;
  retainTarget(target: CloseTarget): Promise<CloseTargetRetentionResult>;
  cleanupRefs(target: CloseTarget, guard: CloseAuthorityGuard | null): Promise<CloseRefCleanupResult>;
  removeInbox(
    record: OrdinaryErrandRecord,
    parentCheckoutPath: string | null,
    settlementCheckoutPath: string | null,
  ): Promise<CloseInboxResult>;
  retire(target: CloseTarget, lifecycle: ChangeRequestLifecycleEvidence | null): Promise<RetirementResult>;
}

export interface CloseOrdinaryErrandOptions {
  slug: string;
  protection: "full" | "partial";
  dependencies: CloseOrdinaryErrandDependencies;
}

/** finalize one identity-only completion without treating branch shape as merge proof */
export async function closeOrdinaryErrand(
  options: CloseOrdinaryErrandOptions,
): Promise<TerminalOperationOutcome> {
  if (options.protection !== "full") {
    return refusal("full-protection-required", "Errand close requires full branch protection.");
  }
  const slug = options.slug.trim();
  if (slug === "") return refusal("identity-conflict", "Errand slug must be non-empty.");

  let read: IdentityRead;
  try {
    read = await options.dependencies.readIdentity();
  } catch (error) {
    return failure("locus.errand-close.identity-read", message(error));
  }
  if (read.kind === "refused") return refusal("identity-conflict", read.reason);
  if (read.kind === "error") return failure("locus.errand-close.identity-read", read.message);
  if (read.record === null) return alreadyFinalized(slug);
  if (!isCloseableOrdinary(read.record) || read.record.slug !== slug) {
    return refusal("identity-conflict", `Identity '${slug}' is not a closeable ordinary v3 Errand.`);
  }
  const record = read.record;

  let resolution: CloseTargetResolution;
  try {
    resolution = await options.dependencies.resolveTarget(record);
  } catch (error) {
    return failure("locus.errand-close.change-request", message(error));
  }
  if (resolution.kind === "refused") return refusal(resolution.reason, resolution.message);
  if (resolution.kind === "error") return failure("locus.errand-close.change-request", resolution.message);
  const target: CloseTarget = resolution.kind === "unchanged-base"
    ? { kind: "unchanged-base", record, headSha: resolution.headSha }
    : {
        kind: "merged",
        record,
        changeRequest: resolution.changeRequest,
        ...(resolution.recordedHeadAncestry === undefined
          ? {}
          : { recordedHeadAncestry: resolution.recordedHeadAncestry }),
      };

  let lifecycle: ChangeRequestLifecycleEvidence | null = null;
  if (target.kind === "merged") {
    try {
      lifecycle = await options.dependencies.readLifecycle(target);
    } catch (error) {
      return failure("locus.errand-close.host", message(error));
    }
    if (lifecycle.kind !== "merged" || !sameChangeRequest(lifecycle, target.changeRequest)) {
      return refusal(
        lifecycle.kind === "open" || lifecycle.kind === "requested-work"
          ? "change-request-open"
          : "change-request-unverifiable",
        `Exact host truth is '${lifecycle.kind}', not merged.`,
      );
    }
  }

  // read immediately before the first destructive step: ref deletion, capture removal, and
  // retirement all proceed on host truth, which says nothing about who holds the checkout
  let occupancy: CloseOccupancyResult;
  try {
    occupancy = await options.dependencies.readOccupancy(target);
  } catch (error) {
    return failure("locus.errand-close.occupancy", message(error));
  }
  if (occupancy.kind === "refused") return "entryRefusal" in occupancy
    ? createTerminalEntryRefusal("errand-close", occupancy.entryRefusal) : refusal(occupancy.reason, occupancy.message);
  if (occupancy.kind === "error") return failure("locus.errand-close.occupancy", occupancy.message);

  let settlement: CloseLocusSettlementResult;
  try {
    settlement = await occupancy.settle();
  } catch (error) {
    return failure("locus.errand-close.occupancy", message(error));
  }
  if (settlement.kind === "refused") return refusal(settlement.reason, settlement.message);
  if (settlement.kind === "error") return failure("locus.errand-close.occupancy", settlement.message);

  return finalizeAuthorizedClose({
    options,
    target,
    lifecycle,
    settlement,
    slug,
  });
}

async function finalizeAuthorizedClose(input: {
  options: CloseOrdinaryErrandOptions;
  target: CloseTarget;
  lifecycle: ChangeRequestLifecycleEvidence | null;
  settlement: Extract<CloseLocusSettlementResult, { kind: "applied" | "idempotent" }>;
  slug: string;
}): Promise<TerminalOperationOutcome> {
  const { options, lifecycle, settlement, slug } = input;
  let { target } = input;
  const guard = settlement.guard;

  let retained: CloseTargetRetentionResult;
  try {
    retained = await options.dependencies.retainTarget(target);
  } catch (error) {
    return failure("locus.errand-close.identity", message(error));
  }
  if (retained.kind === "refused") return refusal(retained.reason, retained.message);
  if (retained.kind === "error") return failure("locus.errand-close.identity", retained.message);
  if (!sameRetainedTarget(target, retained.target)) {
    return failure("locus.errand-close.identity", "Retained close evidence does not match the exact target.");
  }
  target = retained.target;
  const record = target.record;

  let refs: CloseRefCleanupResult;
  try {
    refs = await options.dependencies.cleanupRefs(target, guard);
  } catch (error) {
    return failure("locus.errand-close.refs", message(error));
  }
  if (refs.kind === "refused") return refusal(refs.reason, refs.message);
  if (refs.kind === "error") return failure("locus.errand-close.refs", refs.message);

  const captureAuthority = await revalidateCloseAuthority(guard);
  if (captureAuthority.kind === "refused") {
    return refusal(captureAuthority.reason, captureAuthority.message);
  }
  if (captureAuthority.kind === "error") {
    return failure("locus.errand-close.occupancy", captureAuthority.message);
  }
  let displacedCheckout = captureAuthority.displacedCheckout;

  let inbox: CloseInboxResult;
  try {
    inbox = await options.dependencies.removeInbox(
      record,
      settlement.parentCheckoutPath,
      guard?.checkoutPath ?? null,
    );
  } catch (error) {
    return failure("locus.errand-close.inbox", message(error));
  }
  if (inbox.kind === "error") return failure("locus.errand-close.inbox", inbox.message);
  if (inbox.kind === "refused") {
    return refusal("identity-conflict", `Errand refs were cleaned up, but capture settlement refused: ${inbox.reason}`);
  }

  const retirementAuthority = await revalidateCloseAuthority(guard);
  if (retirementAuthority.kind === "refused") {
    return refusal(retirementAuthority.reason, retirementAuthority.message);
  }
  if (retirementAuthority.kind === "error") {
    return failure("locus.errand-close.occupancy", retirementAuthority.message);
  }
  displacedCheckout = retirementAuthority.displacedCheckout ?? displacedCheckout;

  let retired: RetirementResult;
  try {
    retired = await options.dependencies.retire(target, lifecycle);
  } catch (error) {
    return failure("locus.errand-close.identity", message(error));
  }
  if (retired.kind === "refused") {
    return refusal("identity-conflict", `Errand refs were cleaned up, but identity retirement refused: ${retired.reason}`);
  }
  if (retired.kind === "error") return failure("locus.errand-close.identity", retired.message);

  const outcome = settlement.kind === "applied" || retained.kind === "applied" || refs.kind === "applied"
    || inbox.kind === "removed" || retired.kind === "applied"
    ? "applied"
    : "idempotent";
  return createTerminalOperationOutcome({
    outcome,
    operation: "errand-close",
    identity: projectLocusIdentity(record),
    nextOffer: inbox.nextOffer,
    recommendedPromptText: (target.kind === "unchanged-base"
      ? `Completed Errand '${slug}' without a tracked change, so nothing was published, and retired its identity.`
      : `Finalized merged Errand '${slug}' and retired its identity.`)
      + (displacedCheckout === undefined ? "" : ` ${describeDisplacedCheckout(displacedCheckout, record.branch, refs.deletedLocalHead)}`),
  });
}

/** name a checkout left on the deleted Errand branch and, when this close deleted it, the command that puts it back */
function describeDisplacedCheckout(path: string, branch: string, deletedHead: string | undefined): string {
  if (deletedHead === undefined) return `Checkout '${path}' is on branch '${branch}', which no longer exists.`;
  return `Checkout '${path}' switched onto branch '${branch}' as the close deleted it, so it has no commit. `
    + `Run git branch ${branch} ${deletedHead} to put it back on the Errand's last commit; its edits stay as they are.`;
}

function sameRetainedTarget(previous: CloseTarget, retained: CloseTarget): boolean {
  if (previous.kind !== retained.kind
    || previous.record.slug !== retained.record.slug
    || previous.record.claimId !== retained.record.claimId
    || previous.record.branch !== retained.record.branch) {
    return false;
  }
  if (previous.kind === "unchanged-base" || retained.kind === "unchanged-base") {
    return previous.kind === "unchanged-base"
      && retained.kind === "unchanged-base"
      && previous.headSha === retained.headSha;
  }
  if (retained.record.state !== "awaiting-merge"
    || !sameChangeRequestCoordinates(previous.changeRequest, retained.changeRequest)) {
    return false;
  }
  if (sameChangeRequestCoordinates(previous.changeRequest, retained.record.changeRequest)) return true;
  return previous.record.state === "awaiting-merge"
    && previous.recordedHeadAncestry === "locally-proven"
    && retained.recordedHeadAncestry === "locally-proven"
    && sameChangeRequestCoordinates(previous.record.changeRequest, retained.record.changeRequest)
    && sameChangeRequestCoordinatesExceptHead(previous.changeRequest, retained.record.changeRequest);
}

async function revalidateCloseAuthority(guard: CloseAuthorityGuard | null): Promise<CloseAuthorityResult> {
  if (guard === null) return { kind: "valid" };
  try {
    return await guard.revalidate();
  } catch (error) {
    return { kind: "error", message: message(error) };
  }
}

/**
 * states a merged tail can be finalized from: `awaiting-merge` when the identity already
 * carries exact change-request coordinates, or `open` when the checkout stayed through its
 * own merge. a paused Errand has no change request to finalize and resumes instead.
 */
function isCloseableOrdinary(record: TransientIdentityRecord): record is OrdinaryErrandRecord {
  return record.kind === "errand" && record.purpose === "errand"
    && (record.state === "awaiting-merge" || record.state === "open");
}

function sameChangeRequest(
  evidence: ChangeRequestLifecycleEvidence,
  changeRequest: LocusChangeRequestV1,
): boolean {
  return sameChangeRequestCoordinates(evidence.changeRequest, changeRequest);
}

function sameChangeRequestCoordinates(
  left: LocusChangeRequestV1,
  changeRequest: LocusChangeRequestV1,
): boolean {
  return left.repositoryRef === changeRequest.repositoryRef && left.hostRef === changeRequest.hostRef
    && left.baseRef === changeRequest.baseRef && left.headRef === changeRequest.headRef
    && left.headSha === changeRequest.headSha;
}

function sameChangeRequestCoordinatesExceptHead(
  left: LocusChangeRequestV1,
  changeRequest: LocusChangeRequestV1,
): boolean {
  return left.repositoryRef === changeRequest.repositoryRef && left.hostRef === changeRequest.hostRef
    && left.baseRef === changeRequest.baseRef && left.headRef === changeRequest.headRef;
}

function alreadyFinalized(slug: string): TerminalOperationOutcome {
  return createTerminalOperationOutcome({
    outcome: "idempotent",
    operation: "errand-close",
    identity: null,
    nextOffer: null,
    recommendedPromptText: `Errand '${slug}' is already finalized.`,
  });
}

function refusal(reason: ErrandRefusalReason, text: string): TerminalOperationOutcome {
  return createTerminalOperationOutcome({
    outcome: "refused",
    operation: "errand-close",
    reason,
    recommendedPromptText: text,
  });
}

function failure(code: ErrandErrorCode, text: string): TerminalOperationOutcome {
  return createTerminalOperationOutcome({
    outcome: "error",
    operation: "errand-close",
    error: { code, message: text || "Errand close failed" },
    recommendedPromptText: "Inspect the retained Errand identity and exact ref evidence before retrying.",
  });
}
