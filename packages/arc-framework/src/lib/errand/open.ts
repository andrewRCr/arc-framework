/** ordinary v3 Errand open composition */

import type { EntryRefusal, LeftVerdict } from "../inbox/left-entry.js";
import { z } from "zod";

import {
  planLocusAllocation,
  type LocusAllocationPlanningRefusalReason,
} from "../locus/allocator.js";
import type {
  ProvisioningEvidence,
  ProvisionTransientLocusOptions,
  ProvisionTransientLocusResult,
  ProvisioningRefusalReason,
} from "../locus/provisioning.js";
import type { DerivedLocusFrame } from "../locus/derived-reader.js";
import { SlugSchema } from "../kernel/index.js";
import { inFlightItemOfGroup } from "../layout/index.js";
import { uidFormCondition } from "../store/uid-form-name.js";
import { MAX_LOCUS_OPAQUE_CHARS } from "../locus/schema/limits.js";
import {
  createErrandEntryRefusalResult,
  createErrandOperationResult,
  type ErrandOperationResult,
} from "./operation-result.js";
import {
  mintClaimId as mintIdentityClaimId,
  projectLocusIdentity,
  type TransientIdentityRecord,
  TransientIdentityRecordV3Schema,
} from "./identity-record.js";
import type {
  OrdinaryErrandRecord,
  PauseHeadEvidence,
} from "./identity-transitions.js";
import type { ChangeRequestLifecycleEvidence } from "./change-request-lifecycle.js";
import type { ErrandInboxOrigin } from "./inbox-origin.js";
import type { ErrandErrorCode, ErrandRefusalReason } from "./result-common.js";
import { DEFAULT_ERRAND_BRANCH_TYPE, errandBranch, errandBranchType, type ErrandBranchType } from "./branch-type.js";
import type { CapturedOpenEntry, OpenClaimRollback } from "./open-rollback.js";
import { reportFailedOpenEntry, type OpenRollback } from "./open-recovery-report.js";
import { findOpenHere } from "./repeated-open.js";
import type { SpawnLock } from "../git/worktree-removal.js";
import type { RunEndNews } from "../autonomy/run-end.js";
import type { StartApproval, UnusedApproval } from "../autonomy/start-grant.js";

/** accepted slug format and retry guidance shared by core and CLI input refusals */
export const ERRAND_SLUG_INPUT_REMEDY = "Choose a valid, non-empty slug of lowercase alphanumeric segments joined by hyphens "
  + "and retry `arc errand open`.";

type ClaimResult =
  | { kind: "applied" | "idempotent"; record: OrdinaryErrandRecord }
  | { kind: "refused"; reason: string; entryRefusal?: EntryRefusal }
  | { kind: "error"; message: string };

/** a resume that went ahead can have more to say in the open's own result */
export type ResumeResult = (Extract<ClaimResult, { record: OrdinaryErrandRecord }> & { readonly advisory?: string | undefined }) | Exclude<ClaimResult, { record: OrdinaryErrandRecord }>;

export type ResumeAuthorization = PauseHeadEvidence | ChangeRequestLifecycleEvidence;
type IdentityReadResult =
  | { kind: "ready"; record: TransientIdentityRecord | null }
  | { kind: "refused"; reason: string }
  | { kind: "error"; message: string };
type OpenRecoveryResult =
  | { kind: "ready"; expectedBranchHead: string | null }
  | { kind: "refused"; reason: string }
  | { kind: "error"; message: string };
export type ResumeAuthorizationResult =
  | { kind: "authorized"; authorization: ResumeAuthorization; advisory?: string; expectedBranchHead?: string }
  | { kind: "refused"; reason: string }
  | { kind: "error"; message: string };

/** whether a failed open left state that requires its prepared branch to remain available */
export type OpenRollbackDisposition = "not-required" | "complete" | "retained-or-unknown";

/** internal execution result carrying recovery evidence separately from the public mutation result */
export interface OpenOrdinaryErrandExecution {
  readonly result: ErrandOperationResult;
  readonly rollbackDisposition: OpenRollbackDisposition;
  /** the lock the checkout it spawned carries; absent when it opened in the primary or spawned none */
  readonly spawnLock?: { readonly checkoutPath: string; readonly lock: SpawnLock };
  /** what became of the approval that the claim's entry had; absent where it had none or this open made no claim */
  readonly approval?: StartApproval;
  /** the approval that a start with nobody asked could not use, so that it opened nothing; absent for every other open */
  readonly unused?: UnusedApproval;
  /** what a person has to hear of the run that ended where this open undid its claim; absent where there is nothing */
  readonly runEnd?: RunEndNews;
}

/** injected authority and local-provisioning boundaries for ordinary Errand open */
export interface OpenOrdinaryErrandDependencies {
  /** say why an Errand that already names the start's entry as its origin may not be resumed for it; absent when that
   * Errand held the entry before the start read it */
  refuseRecorded?: () => Promise<LeftVerdict>;
  mintClaimId?: () => string;
  readFrame(): Promise<DerivedLocusFrame>;
  readIdentity(): Promise<IdentityReadResult>;
  recoverOpen?: (record: OrdinaryErrandRecord) => Promise<OpenRecoveryResult>;
  authorizeResume?(record: OrdinaryErrandRecord): Promise<ResumeAuthorizationResult>;
  claim(record: OrdinaryErrandRecord): Promise<ClaimResult>;
  resume?(
    record: OrdinaryErrandRecord,
    authorization: ResumeAuthorization,
    updatedAt: string,
  ): Promise<ResumeResult>;
  capturedEntry?: () => CapturedOpenEntry | undefined;
  rollbackClaim(record: OrdinaryErrandRecord): Promise<OpenClaimRollback>;
  rollbackResume?: (
    previous: OrdinaryErrandRecord,
    resumed: OrdinaryErrandRecord,
  ) => Promise<OpenClaimRollback>;
  observeRollbackDisposition?: (disposition: Exclude<OpenRollbackDisposition, "not-required">) => void;
  provision(options: Omit<ProvisionTransientLocusOptions, "dependencies">): Promise<ProvisionTransientLocusResult>;
}

/** complete ordinary Errand open request, independent of CLI rendering */
export interface OpenOrdinaryErrandOptions {
  slug: string;
  /** planned owner UID for a new Errand where state lives off the branch */
  ownerUid?: string;
  /** select a new branch's nature; omission on re-entry preserves the recorded branch */
  type?: ErrandBranchType;
  intent?: string;
  inbox?: ErrandInboxOrigin | null;
  protection: "full" | "partial";
  base: string;
  createdAt: string;
  identityName: string;
  locationTemplate: string;
  repo: string;
  /** placement posture; callers may require a fresh isolated checkout */
  isolation?: "prefer-primary" | "require-isolation";
  /** whether an earlier run of this same start made the Errand, which can then be open in the checkout that asks */
  repeated?: boolean;
  dependencies: OpenOrdinaryErrandDependencies;
}

/** claim, allocate, and provision one ordinary Errand without displacing a WU checkout */
export async function openOrdinaryErrand(
  options: OpenOrdinaryErrandOptions,
): Promise<ErrandOperationResult> {
  const requestedSlug = options.slug.trim();
  if (requestedSlug === "") return openRefusal("identity-conflict", `Errand slug must be non-empty. ${ERRAND_SLUG_INPUT_REMEDY}`);
  const parsedSlug = SlugSchema.safeParse(requestedSlug);
  if (!parsedSlug.success) {
    return openRefusal("identity-conflict", `Errand slug must be valid. ${z.prettifyError(parsedSlug.error)}\n${ERRAND_SLUG_INPUT_REMEDY}`);
  }
  const slug = parsedSlug.data;
  // a work item with a group's name would lay its folder where every checkout reads that group
  if (inFlightItemOfGroup(slug) !== null) {
    return openRefusal("identity-conflict", `Slug \`${slug}\` names the folder that groups in-flight work items of one kind. `
      + "Choose another slug and retry `arc errand open`.");
  }
  const uidForm = uidFormCondition(slug);
  const uidFormRefusal = uidForm === undefined ? null
    : openRefusal("identity-conflict", `${uidForm} Choose another slug and retry \`arc errand open\`.`);
  // partial protection stores no Errand to resume, so there every open takes a new name
  if (uidFormRefusal !== null && options.protection !== "full") return uidFormRefusal;
  const originEntry = options.inbox?.title.trim() || null;
  const originEntrySourceDigest = originEntry === null ? null : options.inbox?.sourceDigest ?? null;

  let frame: DerivedLocusFrame;
  try {
    frame = await options.dependencies.readFrame();
  } catch (error) {
    return openError("locus.errand-open.state", error instanceof Error ? error.message : String(error));
  }
  const parent = warmWorkUnitParent(frame);
  if (parent.kind === "refused") return openRefusal(parent.reason, parent.message);

  let record: OrdinaryErrandRecord | null = null;
  let previousRecord: OrdinaryErrandRecord | null = null;
  let expectedBranchHead: string | null = null;
  let resumeAdvisory: string | null = null;
  let claimKind: "applied" | "idempotent" | null = null;
  if (options.protection === "full") {
    let read: IdentityReadResult;
    try {
      read = await options.dependencies.readIdentity();
    } catch (error) {
      return openError("locus.errand-open.identity-read", error instanceof Error ? error.message : String(error));
    }
    if (read.kind === "refused") return openRefusal("identity-conflict", read.reason);
    if (read.kind === "error") return openError("locus.errand-open.identity-read", read.message);
    const existing = read.record;
    if (existing !== null) {
      if (existing.kind !== "errand" || existing.purpose !== "errand") {
        return openRefusal("identity-conflict", `Identity '${slug}' is not a resumable ordinary v3 Errand.`);
      }
      const continuity = validateResumeContinuity(
        existing,
        options.intent,
        originEntry,
        originEntrySourceDigest,
        options.type,
      );
      if (continuity !== null) return openRefusal("identity-conflict", continuity);
      const unheld = await refuseUnheldEntry(options.dependencies);
      if (unheld !== null) return unheld;
      if (existing.state === "open") {
        const recoverOpen = options.dependencies.recoverOpen;
        if (recoverOpen === undefined) {
          return openError("locus.errand-open.recovery", "Open recovery authority is unavailable");
        }
        let recovery: OpenRecoveryResult;
        try {
          recovery = await recoverOpen(existing);
        } catch (error) {
          return openError("locus.errand-open.recovery", error instanceof Error ? error.message : String(error));
        }
        if (recovery.kind === "refused") return openRefusal("preservation-unproven", recovery.reason);
        if (recovery.kind === "error") return openError("locus.errand-open.recovery", recovery.message);
        expectedBranchHead = recovery.expectedBranchHead;
        record = existing;
        claimKind = "idempotent";
      } else {
        if (options.dependencies.authorizeResume === undefined || options.dependencies.resume === undefined) {
          return openError("locus.errand-open.resume", "Resume authority is unavailable");
        }
        let authorized: ResumeAuthorizationResult;
        try {
          authorized = await options.dependencies.authorizeResume(existing);
        } catch (error) {
          return openError("locus.errand-open.resume-proof", error instanceof Error ? error.message : String(error));
        }
        if (authorized.kind === "refused") {
          return openRefusal(
            existing.state === "paused" ? "preservation-unproven" : "change-request-unverifiable",
            authorized.reason,
          );
        }
        if (authorized.kind === "error") return openError("locus.errand-open.resume-proof", authorized.message);
        let resumed: ResumeResult;
        try {
          resumed = await options.dependencies.resume(existing, authorized.authorization, options.createdAt);
        } catch (error) {
          return openError("locus.errand-open.identity", error instanceof Error ? error.message : String(error));
        }
        if (resumed.kind === "refused") return openRefusal("identity-conflict", resumed.reason);
        if (resumed.kind === "error") return openError("locus.errand-open.identity", resumed.message);
        previousRecord = existing;
        resumeAdvisory = [authorized.advisory, resumed.advisory].filter(Boolean).join(" ") || null;
        expectedBranchHead = authorized.expectedBranchHead ?? resumeHead(existing);
        record = resumed.record;
        claimKind = resumed.kind;
      }
    } else {
      if (uidFormRefusal !== null) return uidFormRefusal;
      const parsed = TransientIdentityRecordV3Schema.safeParse({
        version: 3,
        slug,
        claimId: (options.dependencies.mintClaimId ?? mintIdentityClaimId)(),
        createdAt: options.createdAt,
        updatedAt: options.createdAt,
        kind: "errand",
        purpose: "errand",
        intent: options.intent?.trim() || slug,
        branch: errandBranch(options.type ?? DEFAULT_ERRAND_BRANCH_TYPE, slug, options.ownerUid),
        origin: originEntry === null ? "description" : "inbox",
        originEntry,
        ...(originEntry === null ? {} : { originEntrySourceDigest }),
        state: "open",
        savedHead: null,
        changeRequest: null,
      });
      if (!parsed.success || parsed.data.kind !== "errand" || parsed.data.purpose !== "errand") {
        const condition = parsed.success ? "An ordinary Errand identity is required." : z.prettifyError(parsed.error);
        const remedy = slug.startsWith("groom-")
          ? "Choose another slug and retry `arc errand open`; the groom-* namespace "
            + "has no Errand opener under full protection."
          : "Correct the reported input fields and retry `arc errand open`; choose another slug if its derived branch is invalid.";
        return openRefusal("identity-conflict", `The Errand identity request is invalid.\n${condition}\n${remedy}`);
      }
      record = parsed.data;
      let claimed: ClaimResult;
      try {
        claimed = await options.dependencies.claim(record);
      } catch (error) {
        return openError("locus.errand-open.identity", error instanceof Error ? error.message : String(error));
      }
      if (claimed.kind === "refused") return refusedClaim(claimed);
      if (claimed.kind === "error") return openError("locus.errand-open.identity", claimed.message);
      record = claimed.record;
      claimKind = claimed.kind;
    }
  }

  const subject = { kind: "errand" as const, key: slug, claimId: record?.claimId ?? null };
  const proposal = planLocusAllocation({
    frame,
    protection: options.protection,
    isolation: options.isolation ?? "prefer-primary",
    subject,
  });
  if (proposal.kind === "refused") {
    // allocation refuses before any local effect, so the claim is the only thing this invocation owns
    return rollbackAfterRefusal(
      options, record, previousRecord, claimKind, proposal.reason, { kind: "identity-only" },
    );
  }
  const returnCheckoutPath = parent.checkoutPath
    ?? (proposal.allocation.kind === "primary" ? proposal.allocation.checkoutPath : proposal.allocation.primaryPath);
  let provisioned: ProvisionTransientLocusResult;
  try {
    provisioned = await options.dependencies.provision({
      proposal,
      protection: options.protection,
      identity: record === null ? null : projectLocusIdentity(record),
      ...(record === null ? {
        authority: {
          kind: "partial-errand" as const,
          key: slug,
          ...(options.inbox !== null && options.inbox !== undefined && "version" in options.inbox && options.inbox.version !== undefined
            ? { originEntry: options.inbox.title, originEntryVersion: options.inbox.version }
            : { originEntry, originEntrySourceDigest }),
        },
      } : {}),
      branch: record?.branch ?? null,
      expectedBranchHead,
      base: options.base,
      locationTemplate: options.locationTemplate,
      repo: options.repo,
      spawningIdentity: options.identityName,
      parentCheckoutPath: parent.checkoutPath,
      establishedAt: options.createdAt,
    });
  } catch (error) {
    // a throw carries no evidence, so what provisioning owns is unknown rather than nothing
    return rollbackAfterFailure(
      options, record, previousRecord, claimKind, "locus.errand-open.provision", error, null, proposal.allocation.kind === "spawn",
    );
  }
  if (provisioned.kind === "error") {
    return rollbackAfterFailure(
      options, record, previousRecord, claimKind, "locus.errand-open.provision", provisioned.error,
      provisioned.evidence, proposal.allocation.kind === "spawn",
    );
  }
  if (provisioned.kind === "refused") {
    return rollbackAfterRefusal(
      options, record, previousRecord, claimKind, provisioningReason(provisioned.reason), provisioned.evidence, proposal.allocation.kind === "spawn",
    );
  }
  const resultOriginEntry = record?.origin === "inbox" ? record.originEntry : originEntry;
  const resultOriginEntrySourceDigest = record?.origin === "inbox"
    ? record.originEntrySourceDigest
    : originEntrySourceDigest;
  const directedAdvisory = provisioned.receipt.checkoutPath === returnCheckoutPath
    ? ""
    : " Confirm this session can direct commands to the active checkout before continuing; if it cannot, start a cold session there.";
  return createErrandOperationResult({
    outcome: claimKind === "applied" || provisioned.receipt.disposition === "applied"
      ? "applied"
      : "idempotent",
    operation: "errand-open",
    allocation: { kind: provisioned.receipt.allocation, checkoutPath: provisioned.receipt.checkoutPath },
    subject,
    ...(parent.checkoutPath === null ? {} : { parentCheckoutPath: parent.checkoutPath }),
    identity: record === null ? null : projectLocusIdentity(record),
    originEntry: resultOriginEntry,
    originEntrySourceDigest: resultOriginEntrySourceDigest,
    nextOffer: null,
    recommendedPromptText: `Errand opened at ${provisioned.receipt.checkoutPath}; session home remains `
      + `${returnCheckoutPath}. Run subsequent commands in the active checkout.`
      + (resumeAdvisory === null ? "" : ` ${resumeAdvisory}`)
      + directedAdvisory,
  });
}

/**
 * run ordinary Errand open while retaining the internal rollback disposition for composing callers
 * @param options - claim, allocation, and provisioning inputs
 * @returns the public mutation result plus internal rollback evidence
 */
export async function openOrdinaryErrandWithDisposition(
  options: OpenOrdinaryErrandOptions,
): Promise<OpenOrdinaryErrandExecution> {
  let rollbackDisposition: OpenRollbackDisposition = "not-required";
  const here = options.repeated === true ? await findOpenHere(options.slug, options.dependencies) : null;
  if (here !== null) return { result: here, rollbackDisposition };
  const result = await openOrdinaryErrand({
    ...options,
    dependencies: {
      ...options.dependencies,
      observeRollbackDisposition: (disposition) => {
        rollbackDisposition = disposition;
        options.dependencies.observeRollbackDisposition?.(disposition);
      },
    },
  });
  return { result, rollbackDisposition };
}

function warmWorkUnitParent(frame: DerivedLocusFrame):
  | { kind: "ready"; checkoutPath: string | null }
  | { kind: "refused"; reason: "role-conflict"; message: string } {
  if (frame.entering.kind !== "selected") {
    return {
      kind: "refused",
      reason: "role-conflict",
      message: "Errand open refused: the current session locus is unresolved.",
    };
  }
  const row = frame.entering.row;
  if (row.kind === "free-primary") return { kind: "ready", checkoutPath: null };
  if (row.kind === "work-unit" && row.subject.kind === "work-unit") {
    return { kind: "ready", checkoutPath: row.checkout.path };
  }
  if (row.kind === "transient" && row.subject.kind === "errand") {
    const slug = row.subject.key;
    return {
      kind: "refused",
      reason: "role-conflict",
      message: `Errand '${slug}' is already active. Checkpoint and push it, then run `
        + `arc errand leave ${slug} --state awaiting-merge --json when its PR is open, or `
        + `arc errand leave ${slug} --state paused --json before PR creation. `
        + "Retry this Errand open from the checkout returned by leave.",
    };
  }
  return {
    kind: "refused",
    reason: "role-conflict",
    message: "Errand open refused: settle or leave the active transient before opening another Errand.",
  };
}

function resumeHead(record: OrdinaryErrandRecord): string {
  if (record.state === "paused") return record.savedHead;
  if (record.state === "awaiting-merge") return record.changeRequest.headSha;
  throw new Error("Resume provisioning requires an identity tail");
}

/** refuse to resume an Errand for an entry that it did not hold when the start read it */
async function refuseUnheldEntry({ refuseRecorded }: OpenOrdinaryErrandDependencies): Promise<ErrandOperationResult | null> {
  try {
    const left = await refuseRecorded?.();
    return left === undefined ? null : createErrandEntryRefusalResult("errand-open", left.refusal);
  } catch (error) {
    return openError("locus.errand-open.inbox", error instanceof Error ? error.message : String(error));
  }
}

function validateResumeContinuity(
  record: OrdinaryErrandRecord,
  intent: string | undefined,
  originEntry: string | null,
  originEntrySourceDigest: ErrandInboxOrigin["sourceDigest"] | null,
  type: ErrandBranchType | undefined,
): string | null {
  if (type !== undefined && errandBranchType(record.branch, record.slug) !== type) {
    return resumeContinuityRefusal("Resume cannot change the Errand branch type. Recorded branch: ", record.branch,
      ". Rerun without --type to resume with the recorded branch.");
  }
  const requestedIntent = intent?.trim();
  if (requestedIntent !== undefined && requestedIntent !== "" && requestedIntent !== record.intent) {
    return resumeContinuityRefusal(
      "Resume cannot change the Errand intent. Recorded intent: ", record.intent,
      originEntry === null ? ". Rerun without --intent to resume with the recorded intent."
        : ". Rerun without --intent and --from-inbox to resume with the recorded intent and origin.",
    );
  }
  if (originEntry !== null && (
    record.origin !== "inbox"
    || record.originEntry !== originEntry
    || record.originEntrySourceDigest !== originEntrySourceDigest
  )) {
    return resumeContinuityRefusal(
      "Resume cannot change the originating inbox entry. Recorded inbox entry: ",
      record.origin === "inbox" ? record.originEntry : null,
      ". Rerun without --from-inbox to resume with the recorded origin.",
    );
  }
  return null;
}

function resumeContinuityRefusal(prefix: string, recordedValue: string | null, remedy: string): string {
  if (recordedValue === null) return `${prefix}none (description-origin Errand)${remedy}`;
  const context = JSON.stringify(recordedValue);
  const budget = MAX_LOCUS_OPAQUE_CHARS - prefix.length - remedy.length;
  if (context.length <= budget) return `${prefix}${context}${remedy}`;
  const marker = " (truncated)";
  // JSON escaping uses at most six characters per UTF-16 code unit, plus the enclosing quotes
  const previewLength = Math.floor((budget - marker.length - 2) / 6);
  return `${prefix}${JSON.stringify(recordedValue.slice(0, previewLength))}${marker}${remedy}`;
}

async function rollbackAfterRefusal(
  options: OpenOrdinaryErrandOptions,
  record: OrdinaryErrandRecord | null,
  previousRecord: OrdinaryErrandRecord | null,
  claimKind: "applied" | "idempotent" | null,
  reason: LocusAllocationPlanningRefusalReason,
  evidence: ProvisioningEvidence | null,
  spawned = false,
): Promise<ErrandOperationResult> {
  const rollback = await rollbackIdentity(options, record, previousRecord, claimKind, evidence);
  options.dependencies.observeRollbackDisposition?.(
    rollback.kind === "rolled-back" ? "complete" : "retained-or-unknown",
  );
  const start = `Errand open refused: ${reason}.`;
  const result = rollback.kind === "failed" ? openError("locus.errand-open.rollback", rollback.message)
    : standsAfterRollback(rollback) ? openError("locus.errand-open.rollback", start)
    : openRefusal(reason, rollback.kind === "retained"
      ? `${start} The identity claim is retained because provisioning left ${rollback.residue}.` : start);
  return reportFailedOpenEntry(result, rollback, options.slug, options.dependencies.capturedEntry?.(), spawned);
}

async function rollbackAfterFailure(
  options: OpenOrdinaryErrandOptions,
  record: OrdinaryErrandRecord | null,
  previousRecord: OrdinaryErrandRecord | null,
  claimKind: "applied" | "idempotent" | null,
  code: ErrandErrorCode,
  error: unknown,
  evidence: ProvisioningEvidence | null,
  spawned = false,
): Promise<ErrandOperationResult> {
  const rollback = await rollbackIdentity(options, record, previousRecord, claimKind, evidence);
  options.dependencies.observeRollbackDisposition?.(
    rollback.kind === "rolled-back" ? "complete" : "retained-or-unknown",
  );
  const message = error instanceof Error ? error.message : String(error);
  const result = rollback.kind === "failed" ? openError("locus.errand-open.rollback", rollback.message)
    : openError(standsAfterRollback(rollback) ? "locus.errand-open.rollback" : code,
      rollback.kind === "retained" ? `${message} — the identity claim is retained because provisioning left ${rollback.residue}` : message);
  return reportFailedOpenEntry(result, rollback, options.slug, options.dependencies.capturedEntry?.(), spawned);
}

/** whether undoing the start failed and wrote nothing, so that the claim stands as the start made it */
function standsAfterRollback({ kind }: OpenRollback): boolean {
  return kind === "return-refused" || kind === "undo-failed";
}

/**
 * retire the claim this invocation applied, but only when provisioning owns nothing durable.
 *
 * rollback is authorized by the provisioning evidence, not by the fact that provisioning did not
 * succeed: a marker or an unestablished local state outlives the failure, and retiring
 * the identity under it would leave that residue naming a generation which no longer exists. only
 * `identity-only` proves nothing durable was written; absent evidence is unknown, not absent.
 */
async function rollbackIdentity(
  options: OpenOrdinaryErrandOptions,
  record: OrdinaryErrandRecord | null,
  previousRecord: OrdinaryErrandRecord | null,
  claimKind: "applied" | "idempotent" | null,
  evidence: ProvisioningEvidence | null,
): Promise<OpenRollback> {
  if (record === null) return { kind: "rolled-back" };
  const residue = durableResidue(evidence, record.branch);
  if (residue !== null) return { kind: "retained", residue };
  if (claimKind !== "applied") return { kind: "rolled-back" };
  const rollbackResume = options.dependencies.rollbackResume;
  try {
    let result: OpenClaimRollback;
    if (previousRecord === null) {
      result = await options.dependencies.rollbackClaim(record);
    } else {
      if (rollbackResume === undefined) {
        return { kind: "undo-failed", condition: "Resume rollback authority is unavailable." };
      }
      result = await rollbackResume(previousRecord, record);
    }
    return result.kind === "generation-mismatch"
      ? { kind: "failed", message: "The identity claim changed before rollback." } : result;
  } catch (error) {
    return { kind: "undo-failed", condition: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * describe what provisioning owns that rollback cannot undo, or null when it owns nothing. a marker that could not be
 * parsed is named as such, its checkout never having held the branch; residue with neither names the retained checkout.
 */
function durableResidue(evidence: ProvisioningEvidence | null, branch: string): string | null {
  if (evidence === null) return "an unestablished local provisioning state";
  if (evidence.kind === "identity-only") return null;
  const retained = evidence.markerBytes !== null ? `a worktree marker at ${evidence.checkoutPath}`
    : evidence.kind === "marker-residue" && evidence.malformedMarker === true ? `a malformed worktree marker at ${evidence.checkoutPath}`
      : `the checkout ${evidence.checkoutPath} for branch ${branch}`;
  return `${retained}${evidence.detail === undefined ? "" : `; ${evidence.detail}`}`;
}

function provisioningReason(reason: ProvisioningRefusalReason): LocusAllocationPlanningRefusalReason {
  if (reason === "path-collision" || reason === "marker-conflict") return "topology-unknown";
  return reason;
}

function refusedClaim({ reason, entryRefusal }: Extract<ClaimResult, { kind: "refused" }>): ErrandOperationResult {
  return entryRefusal === undefined ? openRefusal("identity-conflict", reason) : createErrandEntryRefusalResult("errand-open", entryRefusal);
}

function openRefusal(
  reason: ErrandRefusalReason,
  recommendedPromptText: string,
): ErrandOperationResult {
  return createErrandOperationResult({ outcome: "refused", operation: "errand-open", reason, recommendedPromptText });
}

function openError(code: ErrandErrorCode, message: string): ErrandOperationResult {
  return createErrandOperationResult({
    outcome: "error",
    operation: "errand-open",
    error: { code, message: message || "Errand open failed" },
    recommendedPromptText: "Inspect the retained identity or session locus evidence before retrying.",
  });
}
