/** Capability-selected entry plans keep lifecycle handlers focused on their runtime operation. */
import { randomUUID } from "node:crypto";
import { legacyInboxEntryDigest } from "../lib/store/legacy-inbox-origin.js";
import { removePartialOrigin, type EntryRemoval } from "../lib/inbox/partial-origin.js";
import { selectQueueExecutionOffer, type QueueExecutionOffer } from "../lib/inbox/offer.js";
import { readQueueState } from "../lib/inbox/queue-storage.js";
import { resolveInboxEntryOperand } from "../lib/inbox-entry-operand.js";
import { bindStoreSyncPort } from "../lib/store/operational-sync.js";
import { consumePull, writePullNotices } from "../lib/store/pull-consumption.js";
import { prepareFullErrandStart } from "../lib/inbox/errand-start-entry.js";
import { prepareErrandAdoption } from "../lib/inbox/errand-adoption.js";
import { prepareErrandReturn, type ErrandReturn } from "../lib/inbox/errand-return.js";
import type { ErrandStoreOptions } from "../lib/errand/store-runtime.js";
import type { ErrandInboxOrigin } from "../lib/errand/inbox-origin.js";
import type { ErrandOperationResult } from "../lib/errand/operation-result.js";
import type { PartialErrandInboxSettlement } from "../lib/errand/partial-settle-runtime.js";
import type { InboxContext } from "../lib/inbox/types.js";
import type { Mutation } from "../lib/store/write.js";

/** Invocation's capture basis and atomic companions. */
export interface HandlerErrandAdoption { origin: ErrandInboxOrigin | null; writes: Mutation[]; closed?: string; resumes?: string; ownerUid?: string; planCompanions?: ErrandStoreOptions["planCompanions"] }
/** Select the legacy title adoption or qualified store plan before any lifecycle mutation.
 * @param input - Entry selector or free text concern.
 * @param context - Selected backend and identity.
 * @param legacy - Existing lock-based title reader.
 * @returns Origin and companions.
 */
export async function prepareHandlerErrandAdoption(input: { slug: string; literal?: string; intent?: string; protection?: "full" | "partial";
  expectedVersion?: string; fromOffer?: boolean }, context: InboxContext, legacy: () => Promise<ErrandInboxOrigin>): Promise<HandlerErrandAdoption> {
  const selected = input.literal !== undefined;
  if (!context.store.capabilities.stateOffBranch) return { origin: selected ? await legacy() : null, writes: [] };
  const pulled = consumePull(await (context.sync ?? bindStoreSyncPort(context.store)).pull());
  writePullNotices(pulled.notices, context.writeNotice);
  if (pulled.kind === "stop") throw new Error(pulled.reason);
  const from = selected ? resolveInboxEntryOperand({ literal: input.literal, stateOffBranch: true }) : undefined;
  const { slug, expectedVersion, fromOffer } = input;
  const adopted = input.protection === "full" && from !== undefined
    ? await prepareFullErrandStart({ slug, from, ownerUid: randomUUID(), expectedVersion, fromOffer }, context)
    : await prepareErrandAdoption({ slug, from, intent: input.intent, partial: input.protection === "partial" }, context);
  if (adopted.status === "refused") throw new Error(`${adopted.refusal.code}: ${adopted.refusal.condition} ${adopted.refusal.remedy.text}`);
  return adopted.result;
}
/** Drop partial-start queue references only after the identity-free provision succeeds.
 * @param result - Provision result.
 * @param partial - Protection posture.
 * @param writes - Queue mutation, when a captured entry was queued.
 * @param context - Invocation store.
 * @returns Runtime result, refusing a failed queue write without losing occupancy evidence.
 */
export async function completePartialQueueDrop(result: ErrandOperationResult, partial: boolean, writes: readonly Mutation[], context: InboxContext): Promise<ErrandOperationResult> {
  if (!context.store.capabilities.stateOffBranch || !partial || !writes.length || (result.outcome !== "applied" && result.outcome !== "idempotent")) return result;
  const written = await context.store.batch({ writes: [...writes], provenance: { verb: "errand-open", lifecycleAction: "open" } });
  if (written.status === "refused") return { outcome: "error", operation: "errand-open", error: { code: "locus.errand-open.inbox", message: written.refusal.condition }, recommendedPromptText: written.refusal.remedy.text };
  return result;
}
/** Read a full-protection return plan before destructive cleanup.
 * @param slug - Errand to abandon.
 * @param protection - Active protection.
 * @param context - Invocation backend.
 * @returns No plan on the legacy/partial arms, exact companions otherwise.
 */
export async function prepareHandlerErrandReturn(slug: string, protection: "full" | "partial", context: InboxContext): Promise<ErrandReturn | null> {
  if (!context.store.capabilities.stateOffBranch || protection === "partial") return null;
  const prepared = await prepareErrandReturn(slug, context);
  if (prepared.status === "refused") throw new Error(`${prepared.refusal.condition} ${prepared.refusal.remedy.text}`);
  return prepared.result;
}

/** Settle one partial capture and read its next offer while preserving both reports.
 * @param binding - The closing Errand's name, with the raw version arm or legacy digest arm from terminal authority.
 * @param context - Invocation backend.
 * @param legacyDigest - Compatibility caller's existing exact digest primitive.
 * @returns Exact disposition and queue selection or refusal.
 */
export async function settleStorePartialCapture(
  binding: { errand: string; originEntry: string | null; originEntryVersion?: string; originEntrySourceDigest?: string; parentCheckoutPath: string | null },
  context: InboxContext,
  legacyDigest: (content: string, title: string, expectedDigest?: string) => string = legacyInboxEntryDigest,
): Promise<{
  outcome: Exclude<PartialErrandInboxSettlement, { kind: "error" }>;
  disposition: EntryRemoval["disposition"];
  offer: QueueExecutionOffer | null;
}> {
  // An unreadable queue refuses before the capture is removed, so the refusal leaves the inbox as it found it.
  const queue = await readQueueState(context);
  if (queue.status === "refused") return { outcome: { kind: "refused", reason: `${queue.refusal.condition} ${queue.refusal.remedy.text}` }, disposition: "retained", offer: null };
  const removed = await removePartialOrigin(binding, context, legacyDigest);
  if (removed.status === "refused") return { outcome: { kind: "refused", reason: `${removed.refusal.condition} ${removed.refusal.remedy.text}` }, disposition: "retained", offer: null };
  const offer = await selectQueueExecutionOffer(queue.result, context, binding.parentCheckoutPath);
  return { outcome: { kind: removed.result.disposition === "removed" ? "applied" : "idempotent", nextOffer: offer.nextOffer }, disposition: removed.result.disposition, offer };
}

/** Include the previously ended home which admission observed, without changing its new origin.
 * @param result - Operation result.
 * @param closed - Prior ended Errand, if any.
 * @returns Result with the admission notice in its normal report.
 */
export function reportPriorErrand(result: ErrandOperationResult, closed?: string): ErrandOperationResult {
  return closed === undefined ? result : { ...result, recommendedPromptText: `${result.recommendedPromptText} This capture's prior Errand ${closed} already ended.` };
}
