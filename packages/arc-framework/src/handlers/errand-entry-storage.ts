/** Capability-selected entry plans keep lifecycle handlers focused on their runtime operation. */
import { randomUUID } from "node:crypto";
import { legacyInboxEntryDigest } from "../lib/store/legacy-inbox-origin.js";
import type { OpenOrdinaryErrandExecution } from "../lib/errand/open.js";
import { forbidsRun, type UnusedApproval } from "../lib/autonomy/start-grant.js";
import { askAboutStart } from "../lib/autonomy/start-ask.js";
import { reportStartApproval, reportUndoneRun } from "../lib/autonomy/start-report.js";
import { SlugSchema } from "../lib/kernel/index.js";
import { removePartialOrigin, type EntryRemoval } from "../lib/inbox/partial-origin.js";
import { selectCloseQueueOffer, type CloseQueueOffer } from "../lib/inbox/close-offer.js";
import { dropPartialErrandQueueMember } from "../lib/inbox/errand-queue-drop.js";
import { readQueueWithApprovals } from "../lib/inbox/queue-grants.js";
import { resolveInboxEntryOperand } from "../lib/inbox-entry-operand.js";
import { bindStoreSyncPort } from "../lib/store/operational-sync.js";
import { consumePull, writePullNotices } from "../lib/store/pull-consumption.js";
import { parseStartEntry, prepareFullErrandStart, preparePartialErrandStart, type OfferedStart } from "../lib/inbox/errand-start-entry.js";
import { prepareErrandLinkEntry, type ErrandLinkAdmission } from "../lib/inbox/errand-link-entry.js";
import { prepareErrandAdoption } from "../lib/inbox/errand-adoption.js";
import { prepareErrandReturn, type ErrandReturn } from "../lib/inbox/errand-return.js";
import type { ErrandOpenInput } from "../lib/errand/open-input.js";
import type { ErrandStoreOptions } from "../lib/errand/store-runtime.js";
import type { ErrandInboxOrigin } from "../lib/errand/inbox-origin.js";
import { createErrandEntryRefusalResult, createErrandOperationResult, type ErrandOperationResult } from "../lib/errand/operation-result.js";
import { errandErrorCode } from "../lib/errand/result-common.js";
import type { PartialErrandInboxSettlement } from "../lib/errand/partial-settle-runtime.js";
import type { EntryVerdict, LeftVerdict } from "../lib/inbox/left-entry.js";
import { failure } from "../lib/inbox/refusals.js";
import type { InboxContext } from "../lib/inbox/types.js";
import type { StoreRecord } from "../lib/store/read.js";
import type { Mutation } from "../lib/store/write.js";

/** Invocation's capture basis and atomic companions. */
export interface HandlerErrandAdoption { origin: ErrandInboxOrigin | null; writes: Mutation[]; closed?: string; resumes?: string; repeated?: true; ownerUid?: string; planCompanions?: ErrandStoreOptions["planCompanions"];
  refuseRecorded?: ErrandLinkAdmission["refuseRecorded"] }
/** a handler's selected entry or free-text concern */
export interface HandlerErrandAdoptionInput extends OfferedStart { slug: string; literal?: string; intent?: string; protection?: "full" | "partial";
  /** the open as it was asked for, which its result can have to say again */
  open?: ErrandOpenInput }

/** pull state and select an exact adoption plan or entry refusal before lifecycle mutation */
export async function prepareHandlerErrandAdoption(input: HandlerErrandAdoptionInput, context: InboxContext,
  legacy: () => Promise<ErrandInboxOrigin>, operation: "errand-open" | "errand-link" = "errand-open"): Promise<EntryVerdict<HandlerErrandAdoption>> {
  const selected = input.literal !== undefined;
  if (!context.store.capabilities.stateOffBranch) {
    return refuseUncheckedOptions(input, operation) ?? { status: "ok", result: { origin: selected ? await legacy() : null, writes: [] } };
  }
  const pulled = consumePull(await (context.sync ?? bindStoreSyncPort(context.store)).pull());
  writePullNotices(pulled.notices, context.writeNotice);
  if (pulled.kind === "stop") throw new Error(pulled.reason);
  const { slug, expectedVersion, fromOffer, onApproval, literal } = input;
  if (input.protection === "full" && literal !== undefined) {
    return prepareFullErrandStart({ slug, from: literal, ownerUid: randomUUID(), expectedVersion, fromOffer, onApproval }, context);
  }
  if (input.protection === "partial" && literal !== undefined) {
    const named = parseStartEntry(literal, input);
    return named.status === "refused" ? named : preparePartialErrandStart(literal, named.result, context);
  }
  const from = selected ? resolveInboxEntryOperand({ literal, stateOffBranch: true }) : undefined;
  if (operation === "errand-link" && from !== undefined) return prepareErrandLinkEntry({ slug, from, expectedVersion }, context);
  return prepareErrandAdoption({ slug, from, intent: input.intent, partial: input.protection === "partial" }, context);
}

/** refuse the entry options that an inbox kept in the checkout has nothing to check against */
function refuseUncheckedOptions({ slug, expectedVersion, fromOffer, onApproval }: HandlerErrandAdoptionInput, operation: "errand-open" | "errand-link"): LeftVerdict | null {
  const given = [...(expectedVersion === undefined ? [] : ["--expected-version"]), ...(fromOffer ? ["--from-offer"] : []), ...(onApproval ? ["--on-approval"] : [])];
  return given.length === 0 ? null : failure("invalid-input", `An inbox kept in the checkout has no entry versions, so ${given.join(" and ")} cannot be checked.`,
    `Run \`arc ${operation === "errand-open" ? "errand open" : "errand link"} ${slug} --from-inbox <title>\` with the capture's title and without ${given.join(" or ")}.`);
}

/** distinguish a completed entry refusal from an unexpected preparation failure at the handler boundary */
export async function prepareErrandEntryOperation(operation: "errand-open" | "errand-link", input: HandlerErrandAdoptionInput, context: InboxContext,
  legacy: () => Promise<ErrandInboxOrigin>): Promise<{ kind: "ready"; adoption: HandlerErrandAdoption } | { kind: "finished"; result: ErrandOperationResult }> {
  try {
    const prepared = await prepareHandlerErrandAdoption(input, context, legacy, operation);
    if (prepared.status === "ok") return { kind: "ready", adoption: prepared.result };
    const result = createErrandEntryRefusalResult(operation, prepared.refusal);
    return { kind: "finished", result: await reportUnusedApproval(result, prepared.refusal.unused, context, input.open) };
  } catch (error) {
    return { kind: "finished", result: createErrandOperationResult({ outcome: "error", operation,
      error: { code: errandErrorCode(operation, "inbox"), message: error instanceof Error ? error.message : String(error) },
      recommendedPromptText: "Resolve the reported input or configuration error before retrying." }) };
  }
}

/** finish post-open queue cleanup while preserving the successful opening result, and say that an approval of the entry gave no run */
export async function completePartialQueueDrop(result: ErrandOperationResult, partial: boolean, context: InboxContext): Promise<ErrandOperationResult> {
  if (!context.store.capabilities.stateOffBranch || !partial || (result.outcome !== "applied" && result.outcome !== "idempotent")) return result;
  const named = parseStartEntry(result.originEntry ?? "");
  if (named.status === "refused") return result;
  let problem: string;
  try {
    const written = await dropPartialErrandQueueMember(named.result, context);
    if (written.status === "ok") return written.result.approved ? await reportForbiddenStart(result, named.result.id, context) : result;
    const { condition, remedy } = written.refusal;
    problem = `${condition} ${remedy.text}`;
  } catch (error) {
    problem = error instanceof Error ? error.message : String(error);
  }
  return { ...result, recommendedPromptText: `${result.recommendedPromptText} The Errand remains open. `
    + `Queue cleanup failed. ${problem} Remove ${result.originEntry} from the queue with arc errand queue set. `
    + "If the queue has an open conflict, the set asks you to settle it by name." };
}

/** put the question where a start with nobody asked could not use its entry's approval, and leave any other result as it is */
async function reportUnusedApproval(result: ErrandOperationResult, unused: UnusedApproval | undefined, { store, identity, now, random = Math.random, checkout }: InboxContext,
  open: ErrandOpenInput | undefined): Promise<ErrandOperationResult> {
  if (unused === undefined) return result;
  if (checkout === undefined || open === undefined) throw new Error("An open runs in a checkout, by its command line");
  return askAboutStart(result, unused, { store, identity: SlugSchema.parse(identity), checkoutRoot: checkout.root, exec: checkout.exec, now, random, open });
}

/** say in an open's result what became of the approval its entry had and of a run that ended with it, where there is something to say */
export async function reportStartedApproval({ result, approval, unused, runEnd }: Pick<OpenOrdinaryErrandExecution, "result" | "approval" | "unused" | "runEnd">,
  context: InboxContext, open?: ErrandOpenInput): Promise<ErrandOperationResult> {
  if (unused !== undefined) return reportUnusedApproval(result, unused, context, open);
  const { store, identity, now, random = Math.random, checkout } = context;
  if (approval !== undefined && checkout === undefined) throw new Error("An open runs in a checkout");
  const reported = approval === undefined || checkout === undefined ? result
    : await reportStartApproval(result, approval, { store, identity: SlugSchema.parse(identity), exec: checkout.exec, now, random });
  return runEnd === undefined ? reported : reportUndoneRun(reported, runEnd);
}

/** a partial Errand has no claim to hold a grant, and the protection that makes it partial lets no run be given */
async function reportForbiddenStart(result: ErrandOperationResult, entry: string, context: InboxContext): Promise<ErrandOperationResult> {
  if (context.checkout === undefined) throw new Error("An open runs in a checkout");
  return reportStartedApproval({ result, approval: await forbidsRun(entry, context.checkout.root) ?? undefined }, context);
}

/** plan a return only once the owning transition has read the current Errand */
export function planHandlerErrandReturn(slug: string, context: InboxContext,
  onPlanned?: (plan: ErrandReturn) => void): ((primary: StoreRecord | null) => Promise<EntryVerdict<ErrandReturn>>) | undefined {
  if (!context.store.capabilities.stateOffBranch) return undefined;
  return async primary => {
    const prepared = await prepareErrandReturn(slug, context, primary ?? undefined);
    if (prepared.status === "ok") onPlanned?.(prepared.result);
    return prepared;
  };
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
  offer: CloseQueueOffer | null;
}> {
  // An unreadable queue refuses before the capture is removed, so the refusal leaves the inbox as it found it.
  const queued = await readQueueWithApprovals(context);
  if (queued.status === "refused") return { outcome: { kind: "refused", entryRefusal: queued.refusal }, disposition: "retained", offer: null };
  const removed = await removePartialOrigin(binding, context, legacyDigest);
  if (removed.status === "refused") return { outcome: { kind: "refused", entryRefusal: removed.refusal }, disposition: "retained", offer: null };
  const offer = await selectCloseQueueOffer(queued.result, context, binding.parentCheckoutPath, { partial: binding.errand,
    ...(removed.result.disposition === "removed" ? { removed: removed.result.entry } : {}) });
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
