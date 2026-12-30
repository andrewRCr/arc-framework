/** ordinary v3 Errand inbox-link composition */

import { projectLocusIdentity, type TransientIdentityRecord } from "./identity-record.js";
import type { IdentityTransactionOutcome } from "./identity-transaction.js";
import {
  ORDINARY_ERRAND_INBOX_LINK_CONFLICT_REASON,
  type OrdinaryErrandRecord,
  type OrdinaryErrandTransition,
} from "./identity-transitions.js";
import type { ErrandErrorCode } from "./result-common.js";
import {
  createErrandEntryRefusalResult,
  createErrandOperationResult,
  type ErrandOperationResult,
} from "./operation-result.js";
import type { ErrandInboxOrigin } from "./inbox-origin.js";
import type { LeftVerdict } from "../inbox/left-entry.js";
import { SlugSchema } from "../kernel/index.js";

type LinkTransition = Extract<OrdinaryErrandTransition, { kind: "link" }>;

/** exact identity and inbox evidence boundaries for one v3 late-link operation */
export interface LinkOrdinaryErrandDependencies {
  readIdentity(slug: string): Promise<IdentityTransactionOutcome<TransientIdentityRecord | null>>;
  /** say why an Errand that already names the link's entry as its origin is not linked to it; absent when that Errand held
   * the entry before the link read it */
  refuseRecorded?: () => Promise<LeftVerdict>;
  transact(request: LinkTransition): Promise<IdentityTransactionOutcome<OrdinaryErrandRecord | null>>;
}

/** complete v3 late-link request after the live inbox entry has been inspected under lock */
export interface LinkOrdinaryErrandOptions {
  slug: string;
  inbox: ErrandInboxOrigin;
  updatedAt: string;
  dependencies: LinkOrdinaryErrandDependencies;
}

/** link one exact open v3 ordinary Errand generation to one live inbox generation */
export async function linkOrdinaryErrand(
  options: LinkOrdinaryErrandOptions,
): Promise<ErrandOperationResult> {
  const requestedSlug = options.slug.trim();
  if (requestedSlug === "") return linkRefusal("identity-conflict", "Errand slug must be non-empty.");
  const parsedSlug = SlugSchema.safeParse(requestedSlug);
  if (!parsedSlug.success) return linkRefusal("identity-conflict", "Errand slug must be valid.");
  const slug = parsedSlug.data;
  let basis: IdentityTransactionOutcome<TransientIdentityRecord | null>;
  try {
    basis = await options.dependencies.readIdentity(slug);
  } catch (error) {
    return linkError("locus.errand-link.basis", errorMessage(error));
  }
  if (basis.kind === "error") return linkError(`locus.errand-link.${basis.stage}`, basis.message);
  if (basis.kind === "refused") return linkRefusal("identity-conflict", basis.reason);
  const record = basis.value;
  if (record === null) return linkRefusal("identity-conflict", `Errand identity '${slug}' does not exist.`);
  if (!isOrdinaryErrand(record)) {
    return linkRefusal("identity-conflict", `Identity '${slug}' is not a current ordinary Errand.`);
  }
  if (record.state !== "open") {
    return linkRefusal("identity-conflict", `Errand '${slug}' is not open.`);
  }
  const relink = record.origin === "inbox" ? await refuseRelink(record, options) : null;
  if (relink !== null) return relink;
  let outcome: IdentityTransactionOutcome<OrdinaryErrandRecord | null>;
  try {
    outcome = await options.dependencies.transact({
      kind: "link",
      previous: record,
      originEntry: options.inbox.title,
      originEntrySourceDigest: options.inbox.sourceDigest,
      updatedAt: options.updatedAt,
    });
  } catch (error) {
    return linkError("locus.errand-link.identity", errorMessage(error));
  }
  if (outcome.kind === "refused") {
    if (outcome.entryRefusal !== undefined) return createErrandEntryRefusalResult("errand-link", outcome.entryRefusal);
    return linkRefusal(
      outcome.reason === ORDINARY_ERRAND_INBOX_LINK_CONFLICT_REASON
        ? "inbox-link-conflict"
        : "identity-conflict",
      outcome.reason,
    );
  }
  if (outcome.kind === "error") return linkError(`locus.errand-link.${outcome.stage}`, outcome.message);
  if (outcome.value === null) return linkError("locus.errand-link.identity", "Identity transaction returned no record");
  return createErrandOperationResult({
    outcome: outcome.kind,
    operation: "errand-link",
    allocation: null,
    subject: { kind: "errand", key: slug, claimId: outcome.value.claimId },
    identity: projectLocusIdentity(outcome.value),
    originEntry: outcome.value.originEntry,
    originEntrySourceDigest: outcome.value.origin === "inbox"
      ? outcome.value.originEntrySourceDigest
      : null,
    nextOffer: null,
    recommendedPromptText: outcome.kind === "applied"
      ? `Linked Errand '${slug}' to inbox capture '${outcome.value.originEntry}'.`
      : `Errand '${slug}' is already linked to inbox capture '${outcome.value.originEntry}'.`,
  });
}

/** refuse to link an Errand that is linked to another capture, or that did not hold this one when the link read it */
async function refuseRelink({ slug, originEntry, originEntrySourceDigest }: Extract<OrdinaryErrandRecord, { origin: "inbox" }>,
  { inbox, dependencies }: LinkOrdinaryErrandOptions): Promise<ErrandOperationResult | null> {
  if (originEntry !== inbox.title || originEntrySourceDigest !== inbox.sourceDigest) {
    return linkRefusal("inbox-link-conflict", `Errand '${slug}' is already linked to another inbox capture.`);
  }
  try {
    const left = await dependencies.refuseRecorded?.();
    return left === undefined ? null : createErrandEntryRefusalResult("errand-link", left.refusal);
  } catch (error) {
    return linkError("locus.errand-link.inbox", errorMessage(error));
  }
}

function linkRefusal(
  reason: "identity-conflict" | "inbox-link-conflict",
  message: string,
): ErrandOperationResult {
  return createErrandOperationResult({
    outcome: "refused",
    operation: "errand-link",
    reason,
    recommendedPromptText: message,
  });
}

function linkError(code: ErrandErrorCode, message: string): ErrandOperationResult {
  return createErrandOperationResult({
    outcome: "error",
    operation: "errand-link",
    error: { code, message: message || "Errand link failed" },
    recommendedPromptText: "Re-read the inbox and identity evidence before retrying.",
  });
}

function isOrdinaryErrand(record: TransientIdentityRecord): record is OrdinaryErrandRecord {
  return record.kind === "errand" && record.purpose === "errand";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
