/** version-bound entry admission and companion plans for a full start */
import { attemptDecision, type DecisionPlan, type ReadRecord } from "./decision.js";
import { judgeCameBack } from "./came-back.js";
import { prepareCaptureMove, readErrandAdoptionResume, resolveErrandDescription, resuming, type ErrandAdoption } from "./errand-adoption.js";
import { shareEntryReadings, type EntryReadings } from "./entry-readings.js";
import { openErrandHolding } from "./errand-home.js";
import { entryOutsideErrand } from "./errand-put-back.js";
import { leaveInFlight, unreadInFlight } from "./in-flight-check.js";
import type { EntryVerdict, LeftVerdict } from "./left-entry.js";
import { rowsInList } from "./listing.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { findNamedEntry } from "./named-entry.js";
import { formatErrandOffer } from "./offer-reference.js";
import { selectQueueExecutionOffer, type QueueExecutionOffer } from "./offer.js";
import { dropStartedQueueMember } from "./errand-queue-drop.js";
import { readQueueAndGrant } from "./queue-grants.js";
import type { QueueState } from "./queue-storage.js";
import type { QueueReference } from "./queue-ranks.js";
import { leavingReceipt, listCoordinate } from "./receipts.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";
import { planStartGrant, type StartApproval, type StartPlace } from "../autonomy/start-grant.js";
import type { OrdinaryErrandRecord } from "../errand/identity-transitions.js";
import { SlugSchema } from "../kernel/schema/slug.js";
import { sameReference } from "../store/identity.js";
import { entryGrantReference, sameEntryGrant, type EntryGrantRecords } from "../store/kinds/autonomy/index.js";
import { writePullNotices } from "../store/pull-consumption.js";
import type { StoreRecord } from "../store/read.js";
import type { Mutation, RecordObservation } from "../store/write.js";

/** entry writes and the records they were decided from */
export interface ErrandEntryPlan { writes: readonly Mutation[]; observations: readonly RecordObservation[];
  /** what a start does with the approval its entry has; absent where it has none, and for any other command */
  approval?: StartApproval }
/** what an Errand's claim says of itself, as the open that makes it hands it to the plan */
export type StartClaim = Pick<OrdinaryErrandRecord, "claimId" | "intent">;
/** the entry and generation named by a full start */
export interface FullErrandEntryRequest { slug: string; from: string; ownerUid: string; expectedVersion?: string; fromOffer?: boolean }
/** entry admission ready to go again in the claim's transaction, or an existing generation to resume */
export interface FullErrandEntryAdmission extends ErrandAdoption { ownerUid: string; planCompanions?: (primary: StoreRecord | null, claim?: StartClaim) => Promise<EntryVerdict<ErrandEntryPlan>>;
  /** say why the start may not resume an Errand that names this entry as its origin; absent when the entry had already left
   * its inbox for that Errand, which the start then resumes */
  refuseRecorded?: () => Promise<LeftVerdict> }

/** the capture named by an Errand start and any version or offer its caller expects */
export type StartEntry = QueueReference & { expectedVersion?: string; fromOffer?: boolean };
/** `grant` is what the person's records hold of an approval for the entry, or null where they hold nothing */
type StartRecords = { source: ResolvedEntryList; queue: QueueState; grant: EntryGrantRecords | null; readings: EntryReadings };
/** which command takes the entry. only a start has anything to do with its approval, as the start first read it */
export type EntryTaker = { readonly command: "link" } | { readonly command: "open"; readonly approval: EntryGrantRecords | null; readonly claim: StartClaim };

/** bind a full start to its capture's version before claim, and carry the same identity and version into each attempt */
export async function prepareFullErrandStart(input: FullErrandEntryRequest, context: InboxContext): Promise<EntryVerdict<FullErrandEntryAdmission>> {
  const named = parseStartEntry(input.from, input.expectedVersion, input.fromOffer);
  if (named.status === "refused") return named;
  const entry = named.result;
  const notices = new Set<string>();
  const bound = { ...context, writeNotice: (line: string) => {
    if (!notices.has(line)) writePullNotices([line], context.writeNotice);
    notices.add(line);
  } };
  const read = await readErrandStartRecords(entry, bound);
  if (read.status === "refused") return read;
  const checked = await judgeErrandStartEntry(entry, read.result, bound);
  if (checked.status === "refused") {
    const rows = rowsInList(read.result.source);
    if (checked.refusal.errand !== input.slug || input.expectedVersion !== undefined
      || rows.status !== "ok" || rows.result.some(({ id }) => id === entry.id)) return checked;
    // the holder can have ended since: this read only resumes, because a start needs its entry and queue checked again
    const resume = await readErrandAdoptionResume(input.slug, input.from, entry.id, read.result.source, bound);
    if (resume.status === "refused") return resume;
    return resume.result === null ? checked : { status: "ok", result: { ...resume.result, ownerUid: input.ownerUid } };
  }
  const destination = await resolveErrandDescription(input.slug, bound, input.ownerUid);
  if (destination.status === "refused") return destination;
  const prior = await priorEndedErrand(entry, read.result, bound);
  if (prior.status === "refused") return prior;
  const version = checked.result.version;
  const resumed = resuming(destination.result.primary);
  return { status: "ok", result: { origin: { title: input.from, sourceDigest: null, executeBound: false, version },
    writes: [], ownerUid: input.ownerUid, ...resumed, ...prior.result,
    refuseRecorded: () => refuseAvailableEntry({ ...entry, expectedVersion: version }, { command: "open", slug: input.slug }, bound),
    ...(resumed.resumes === undefined ? { planCompanions: (_, claim) => {
      if (claim === undefined) throw new Error("A start is planned for the claim it makes");
      return planErrandCapture({ ...entry, expectedVersion: version }, bound, () => ({ status: "ok", result: { list: destination.result } }),
        { command: "open", approval: read.result.grant, claim });
    } } : {}) } };
}

/** say why an Errand that names an entry as its origin may not be resumed for it, when the caller read that entry in its
 * inbox: another session has taken or changed it since, or it is still there and the Errand no longer holds it
 * @param entry - the entry at the version its caller holds
 * @param caller - the command that asks, and the Errand it names
 */
export async function refuseAvailableEntry(entry: StartEntry, caller: { command: "open" | "link"; slug: string }, context: InboxContext): Promise<LeftVerdict> {
  // the version decides here, whatever the queue offers by now
  const again = await readErrandStartRecords({ ...entry, fromOffer: false }, context);
  if (again.status === "refused") return again;
  const judged = await judgeErrandStartEntry(entry, again.result, context);
  return judged.status === "refused" ? judged
    : entryOutsideErrand({ inbox: entry.inbox, row: judged.result }, again.result.queue, caller, context);
}

/** read a qualified capture name with the version and offer the caller expects */
export function parseStartEntry(from: string, expectedVersion?: string, fromOffer?: boolean): EntryVerdict<StartEntry> {
  const match = /^(personal|project):([0-9a-f]{8})$/u.exec(from);
  if (match === null) return failure("invalid-input", "An inbox origin must be personal:<id> or project:<id>.",
    "Read arc inbox personal or arc inbox project and use its qualified ID.");
  return { status: "ok", result: { inbox: match[1] === "personal" ? "personal" : "project", id: match[2] ?? "", expectedVersion: expectedVersion, fromOffer: fromOffer } };
}

/** decide which version a partial Errand will hold before it occupies the checkout */
export async function preparePartialErrandStart(from: string, entry: StartEntry, context: InboxContext): Promise<EntryVerdict<ErrandAdoption>> {
  const read = await readErrandStartRecords(entry, context);
  if (read.status === "refused") return read;
  const checked = await judgeErrandStartEntry(entry, read.result, context);
  if (checked.status === "refused") return checked;
  const prior = await priorEndedErrand(entry, read.result, context);
  if (prior.status === "refused") return prior;
  return { status: "ok", result: { origin: { title: from, sourceDigest: null, executeBound: false, version: checked.result.version },
    writes: [], ...prior.result } };
}

/** read a start's inbox and queue, and confirm an offered entry is still the queue's selection */
export async function readErrandStartRecords(entry: StartEntry, context: InboxContext): Promise<EntryVerdict<StartRecords>> {
  const readings = shareEntryReadings(context);
  const read = await readQueueAndGrant(entry.id, context);
  if (read.status === "refused") return read;
  const { queue, grant } = read.result;
  if (entry.fromOffer) {
    const { nextOffer } = await selectQueueExecutionOffer(queue, context, null, readings);
    if (nextOffer?.key !== `${entry.inbox}:${entry.id}`) return offerChanged(nextOffer);
  }
  const source = await readings.list(entry.inbox);
  return source.status === "refused" ? source : { status: "ok", result: { source: source.result, queue, grant, readings } };
}

function offerChanged(currentOffer: QueueExecutionOffer["nextOffer"]): LeftVerdict {
  const condition = currentOffer === null ? "The queue has no current offer." : `The queue now offers ${formatErrandOffer(currentOffer)}.`;
  const refused = failure("offer-changed", condition,
    "Read arc errand next --json and decide again. To start the current offer, pass its key and version with --from-offer.");
  return { status: "refused", refusal: { ...refused.refusal, currentOffer } };
}

/** check the capture's version, current home and any partial Errand holding it in this clone */
export async function judgeErrandStartEntry({ inbox, id, expectedVersion }: StartEntry, { source, readings }: StartRecords,
  context: InboxContext): Promise<EntryVerdict<InboxRow>> {
  const entry = { list: inbox, id, expectedVersion };
  const found = await findNamedEntry(entry, source, context, readings.receipts, readings.home);
  if (found.status === "refused") return found;
  const partial = await readings.partial(), warning = unreadInFlight(partial);
  if (warning !== null) writePullNotices([warning.reason], context.writeNotice);
  const inFlight = leaveInFlight(entry, { row: found.result, inbox }, partial);
  if (inFlight !== null) return inFlight;
  const judged = await judgeCameBack(entry, found.result, source, context, readings.receipts, readings.home);
  if (judged.status === "ok" || (judged.refusal.code !== "entry-held" && judged.refusal.code !== "entry-moved")) return judged;
  // a receipt can arrive after the inbox was read, so a survivor needs a reading after the receipt too
  const current = await resolveEntryList(inbox, context);
  if (current.status === "refused") return current;
  if (current.result.saved?.version === source.saved?.version) return judged;
  const fresh = await findNamedEntry(entry, current.result, context, readings.receipts, readings.home);
  return fresh.status === "refused" ? fresh : judgeCameBack(entry, fresh.result, current.result, context, readings.receipts, readings.home);
}

/** retain the existing notice when an inbox survivor's former Errand can be named */
export async function priorEndedErrand(entry: StartEntry, { source, readings }: StartRecords, context: InboxContext): Promise<EntryVerdict<{ closed?: string }>> {
  const receipts = await readings.receipts();
  if (receipts.status === "refused") return receipts;
  const left = leavingReceipt(receipts.result, entry.id, source)?.destination.list;
  if (left === undefined || left === "personal" || left === "project") return { status: "ok", result: {} };
  const found = await openErrandHolding(entry.id, listCoordinate(source), context);
  return found.status === "refused" ? found : { status: "ok", result: { ...(found.result.closed === undefined ? {} : { closed: found.result.closed }) } };
}

/** recheck the capture, then plan its move and queue drop inside the caller's Errand transition. a start also holds the
 * entry's approval to what it first read, and takes it along */
export async function planErrandCapture(entry: StartEntry, context: InboxContext, destination: () =>
  EntryVerdict<{ list: ResolvedEntryList; observed?: readonly ReadRecord[] }>
  | Promise<EntryVerdict<{ list: ResolvedEntryList; observed?: readonly ReadRecord[] }>>, taker: EntryTaker): Promise<EntryVerdict<ErrandEntryPlan>> {
  const attempt = await attemptDecision({
    entries: [entry],
    whenLeft: "write-nothing",
    read: async () => {
      const read = await readErrandStartRecords(entry, context);
      return read.status === "refused" ? read : { status: "ok", result: { records: read.result, observed: [read.result.source, read.result.queue] } };
    },
    judge: (named, records) => judgeErrandStartEntry(named, records, context),
    plan: async ([row], { source, queue, grant }) => {
      if (row === undefined) throw new Error("Expected the entry that passed admission");
      const target = await destination();
      if (target.status === "refused") return target;
      const move = await prepareCaptureMove(target.result.list, source, row, context);
      if (move.status === "refused") return move;
      const writes = [...move.result.writes, ...await dropStartedQueueMember(queue, entry, context)], { list, observed = [] } = target.result;
      if (taker.command === "link") return { status: "ok", result: { result: undefined, writes, observed } };
      return planApproval(entry, { ...taker, found: grant, queue, list, row, writes, observed }, context);
    },
  });
  if (attempt.status === "refused") return attempt;
  const { planned, left: [left] } = attempt.result;
  if (left !== undefined) return { status: "refused", refusal: left.refusal };
  if (planned === null) throw new Error("Expected Errand entry writes");
  const { result: approval, writes, observations } = planned;
  return { status: "ok", result: { writes, observations, ...approval === undefined ? {} : { approval } } };
}

/** what one attempt at a start has read and planned, before the entry's approval joins it */
interface PlannedStart extends Omit<Extract<EntryTaker, { command: "open" }>, "command"> {
  /** the approval as this attempt finds it */
  readonly found: EntryGrantRecords | null;
  readonly queue: QueueState; readonly list: ResolvedEntryList; readonly row: InboxRow;
  readonly writes: readonly Mutation[]; readonly observed: readonly ReadRecord[];
}

/** add what becomes of the entry's approval. the batch holds to it as it was read, and to there being none, so that no
 * approval given, changed or taken back meanwhile is passed over or left behind */
async function planApproval(entry: StartEntry, { approval, found, claim, queue, list, row, writes, observed }: PlannedStart,
  context: InboxContext): Promise<InboxOutcome<DecisionPlan<StartEntry, StartApproval | undefined>>> {
  if (!sameEntryGrant(approval, found)) return failure("approval-changed", `The approval of entry ${entry.inbox}:${entry.id} changed while it was being started, so nothing was written.`,
    "Run the same command again. It goes by the approval that stands then.");
  const held = { reference: entryGrantReference(SlugSchema.parse(context.identity), entry.id), saved: found?.saved ?? null };
  if (found === null) return { status: "ok", result: { result: undefined, writes, observed: [...observed, held] } };
  const description = writes.find(write => sameReference(write.reference, list.reference));
  if (description?.action !== "put") throw new Error("A start writes the description its entry goes to");
  const started = await planStartGrant({ approval: found, version: row.version, queued: queue.members.some(({ id, inbox }) => id === entry.id && inbox === entry.inbox),
    errand: { ...claim, owner: list.reference.owner }, description: description.content }, placeOf(context));
  // a conflict with no grant beside it goes only where another write names it
  const naming = writes.map(write => write === description && started.unresolved.length > 0 ? { ...write, resolves: [...write.resolves ?? [], ...started.unresolved] } : write);
  return { status: "ok", result: { result: started.outcome, writes: [...naming, ...started.writes], observed: [...observed, held] } };
}

function placeOf({ checkout, identity, now, random = Math.random }: InboxContext): StartPlace {
  if (checkout === undefined) throw new Error("A start from an approved entry needs the checkout it runs in");
  return { checkoutRoot: checkout.root, exec: checkout.exec, identity: SlugSchema.parse(identity), now, random };
}
