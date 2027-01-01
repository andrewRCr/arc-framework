/** store role-change composition with caller-owned terminal authority and marker settlement */
import type { PromoteOrdinaryErrandRuntimeOptions } from "./promote-runtime.js";
import { createStorePromotionSteps, type StorePromotionCheckoutResult } from "./promote-store.js";
import { promoteOrdinaryErrand, type PromotionFrameReceipt, type PromotionFrameResult } from "./promote.js";
import { createErrandPromotionResult, type ErrandPromotionResult } from "./promotion-result.js";
import { basename } from "node:path";
import { openOrdinaryErrandAtRuntime } from "./open-runtime.js";
import type { PromotionReentryEvidence } from "./change-request-lifecycle.js";
import { authorizeErrandTerminal } from "./terminal-authority.js";
import { createProjectIdentityReader, resolveProjectIdentity } from "../store/project-identity.js";
import { createLocusPorts } from "../locus/lifecycle-ports.js";
import type { OrdinaryErrandRecord } from "./identity-transitions.js";
import type { Store } from "../store/contract.js";
import type { DerivedLocusFrame } from "../locus/derived-reader.js";
import { recordComposedStoreCapability } from "../store/projection/process-state.js";
import { bindStoreSyncPort } from "../store/operational-sync.js";
import { consumePull, writePullNotices } from "../store/pull-consumption.js";

type StoreRuntimeOptions = PromoteOrdinaryErrandRuntimeOptions & { store: Store };

/** select store promotion steps only after identity and marker exclusivity are available */
export async function promoteStoreErrandAtRuntime(options: PromoteOrdinaryErrandRuntimeOptions,
  settleOccupancy: (frame: PromotionFrameReceipt) => Promise<PromotionFrameResult>): Promise<ErrandPromotionResult> {
  const store = options.store;
  if (store === undefined) return refused("The operational store is unavailable.");
  const pulled = consumePull(await (options.sync ?? bindStoreSyncPort(store)).pull());
  writePullNotices(pulled.notices, options.writeNotice);
  if (pulled.kind === "stop") return refused(pulled.reason);
  const project = await resolveProjectIdentity(options.projectId ?? createProjectIdentityReader(store));
  if (project.status !== "ready") return refused(`${project.reason} ${project.remedy.text}`);
  const frame = await options.readFrame();
  if (frame.entering.kind !== "selected") return refused("The entering checkout could not be resolved.");
  const bound = { ...options, store };
  const cwd = frame.entering.row.checkout.path;
  const primaryPath = frame.primaryAvailability.checkoutPath ?? cwd;
  const reentry = options.reentry === undefined ? undefined : {
    cwd,
    run: (record: OrdinaryErrandRecord, evidence: PromotionReentryEvidence, uid: string) =>
      reenterForPromotion(bound, { cwd, primaryPath }, record, evidence, uid),
  };
  const steps = createStorePromotionSteps({ ...bound, repository: project.id, reentry,
    checkout: (record, mode, uid) => selectCheckout(bound, record, mode, uid) });
  return promoteOrdinaryErrand({ ...options, allowAwaitingMerge: reentry !== undefined, dependencies: { ...steps,
    settleInbox: (receipt) => Promise.resolve({ ...receipt, originEntry: null, originEntrySourceDigest: null }), settleOccupancy } });
}
async function reenterForPromotion(options: StoreRuntimeOptions, paths: { cwd: string; primaryPath: string }, source: OrdinaryErrandRecord,
  evidence: PromotionReentryEvidence, uid: string): Promise<StorePromotionCheckoutResult> {
  if (options.reentry === undefined || source.state !== "awaiting-merge") {
    return { kind: "refused", reason: "promotion-source-invalid", message: "Promotion re-entry requires the exact awaiting Errand." };
  }
  let note: string | null = null;
  const result = await openOrdinaryErrandAtRuntime({
    ...options, ...options.reentry, onGrantNote: text => { note = text; }, type: undefined, cwd: paths.cwd, inbox: null, syncBase: false,
    createdAt: new Date().toISOString(), repo: basename(paths.primaryPath),
    promotionReentry: evidence,
    plannedResume: uid, expectedResumeGeneration: { claimId: source.claimId, expectedHead: source.changeRequest.headSha },
  });
  if (result.outcome === "refused") return { kind: "refused", reason: "condition" in result ? "identity-conflict" : result.reason,
    message: result.recommendedPromptText };
  if (result.outcome === "error") return { kind: "error", message: result.error.message };
  if (result.allocation === null) return { kind: "refused", reason: "checkout-missing", message: result.recommendedPromptText };
  const selected = await selectCheckout(options, source, "replaceFrame", uid, result.allocation.checkoutPath);
  return selected.kind === "ready" ? { ...selected, resumedNote: note } : selected;
}

async function selectCheckout(options: StoreRuntimeOptions, record: OrdinaryErrandRecord,
  mode: "replaceFrame" | "recoverPromoted", uid: string, checkoutPath?: string): Promise<StorePromotionCheckoutResult> {
  const frame = await options.readFrame(checkoutPath);
  const branch = `${options.type}/${options.name}`;
  const selected = mode === "recoverPromoted" ? selectRecoveryCheckout(frame, record, uid, branch)
    : await selectTerminalCheckout(options, record, frame);
  if (selected.kind !== "ready") return selected;
  const ports = options.locusPorts ?? createLocusPorts({ cwd: selected.checkoutPath, exec: options.exec, store: options.store });
  const exclusive = await ports.checkMarkerExclusivity({ kind: "owner", uid, names: { current: options.name, former: [] }, checkoutPath: selected.checkoutPath });
  if (exclusive.kind === "refused") return { kind: "refused", reason: "authority-unresolved", message: exclusive.reason };
  recordComposedStoreCapability(selected.checkoutPath, options.store.capabilities.stateOffBranch);
  return selected;
}
async function selectTerminalCheckout(options: StoreRuntimeOptions, record: OrdinaryErrandRecord, frame: DerivedLocusFrame): Promise<StorePromotionCheckoutResult> {
  const authority = await authorizeErrandTerminal({
    store: options.store, frame, operation: "promote", subject: { kind: "errand", slug: record.slug, claimId: record.claimId },
    confirmForeignGeneration: options.confirmForeignGeneration,
    retryArguments: ["--name", options.name, "--type", options.type, "--floor", options.floor,
      ...(options.priority === undefined ? [] : ["--priority", options.priority]), ...(options.class === undefined ? [] : ["--class", options.class])] });
  if (authority.kind === "confirmation-required") {
    if (authority.subject.kind !== "errand") return { kind: "refused", reason: "role-conflict", message: "Promotion selected an incompatible subject." };
    return { ...authority, kind: "confirmation-required", subject: authority.subject };
  }
  if (authority.kind === "refused") return { kind: "refused", reason: ["identity-conflict", "authority-unresolved", "generation-mismatch"].includes(authority.reason)
    ? authority.reason as "identity-conflict" | "authority-unresolved" | "generation-mismatch" : "role-conflict", message: authority.message };
  if (authority.row === null || authority.checkoutPath === null) return { kind: "refused", reason: "checkout-missing", message: "Promotion requires the exact Errand checkout." };
  if (authority.row.checkout.branch !== record.branch) return { kind: "refused", reason: "promotion-source-invalid", message: "The Errand checkout moved off its branch." };
  return { kind: "ready", checkoutPath: authority.checkoutPath, allocation: authority.row.checkout.primary ? "primary" : "spawned", parentCheckoutPath: authority.parentCheckoutPath };
}
function refused(message: string): ErrandPromotionResult {
  return createErrandPromotionResult({ outcome: "refused", operation: "errand-promote", subject: null, checkoutPath: null,
    generation: null, reason: "authority-unresolved", recommendedPromptText: message });
}

function selectRecoveryCheckout(frame: Awaited<ReturnType<PromoteOrdinaryErrandRuntimeOptions["readFrame"]>>, record: OrdinaryErrandRecord,
  uid: string, branch: string): StorePromotionCheckoutResult {
  const rows = frame.roster.filter((row) => row.subject?.kind === "work-unit" ? row.subject.uid === uid
    : row.subject?.kind === "errand" && row.subject.key === record.slug && row.subject.claimId === record.claimId);
  const row = rows[0];
  if (row === undefined) return { kind: "refused", reason: "checkout-missing",
    message: "Promoted design-unit checkout is unavailable." };
  if (rows.length > 1) return { kind: "refused", reason: "duplicate-locus",
    message: "Promoted design-unit session locus is ambiguous." };
  if (row.checkout.branch !== branch && row.checkout.branch !== record.branch) return { kind: "refused", reason: "promotion-source-invalid", message: "The promotion checkout is on neither the Errand branch nor the work branch." };
  return { kind: "ready", checkoutPath: row.checkout.path, allocation: row.checkout.primary ? "primary" : "spawned", parentCheckoutPath: row.parentCheckoutPath };
}
