/** abandon and failed-open rollback share the same observed-version return plan */
import type { StoreRecord } from "../store/read.js";
import type { Mutation, RecordObservation } from "../store/write.js";
import { RecordVersionSchema, sameReference, sameOwner } from "../store/identity.js";
import { resolveEntryList, resolveWorkItemList, readPrimaryList, failure, type ResolvedEntryList } from "./lists.js";
import { attemptDecision, listRecords, type DecisionPlan, type ReadRecord } from "./decision.js";
import { readBackMove } from "./list-readback.js";
import { rowsInList } from "./listing.js";
import { latestReceiptFrom, latestRoutingReceipt, listCoordinate, readRoutingReceipts, sameRoutingList, type RoutingCoordinate, type SavedReceipt } from "./receipts.js";
import type { RoutingReceipt } from "../store/kinds/routing-receipt.js";
import { openErrandHolding } from "./errand-home.js";
import { guardPrimaries, prepareEntryMove } from "./mover.js";
import { prepareReceiptRemovals } from "./old-receipts.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";
import { entryConflictRefusal } from "./conflicts.js";
type ReturnSummary = { disposition: "retained" | "absent"; returned: string[]; held: { id: string; errand: string }[] };
/** description returns and the exact record versions they were read from */
export interface ErrandReturn extends ReturnSummary { writes: Mutation[]; observations: readonly RecordObservation[] }

/** plan every description return, using the exact primary when a transition has already read it */
export async function prepareErrandReturn(slug: string, context: InboxContext, primary?: StoreRecord): Promise<InboxOutcome<ErrandReturn>> {
  const attempt = await attemptDecision({
    entries: [], whenLeft: "write-nothing",
    read: async () => {
      const found = primary === undefined ? await resolveWorkItemList(slug, context) : await readPrimaryList(slug, primary, context);
      if (found.status === "refused") return found;
      if (found.result.kind !== "work-item/description") return failure("invalid-input", `${slug} is not an Errand.`, "Name the Errand to abandon.");
      return { status: "ok", result: { records: found.result, observed: listRecords(found.result) } };
    },
    judge: () => ({ status: "ok", result: null }),
    plan: (_, source) => planDescriptionReturn(source, context),
  });
  if (attempt.status === "refused") return attempt;
  const { planned } = attempt.result;
  if (planned === null) throw new Error("Expected an Errand return plan");
  return { status: "ok", result: { ...planned.result, writes: [...planned.writes], observations: planned.observations } };
}

async function planDescriptionReturn(original: ResolvedEntryList, context: InboxContext): Promise<InboxOutcome<DecisionPlan<never, ReturnSummary>>> {
  let source = original;
  const conflict = await entryConflictRefusal(source, undefined, context);
  if (conflict !== null) return conflict;
  const result: ReturnSummary = { disposition: "absent", returned: [], held: [] };
  if (source.primary?.placement?.kind === "completed") return { status: "ok", result: { result, writes: [] } };
  const entries = rowsInList(source);
  if (entries.status === "refused") return entries;
  const writes: Mutation[] = [], observed: ReadRecord[] = [];
  const destinations = new Map<string, ResolvedEntryList>();
  let receipts: readonly SavedReceipt[] = [];
  for (const entry of entries.result) {
    const prepared = await prepareReturnEntry(entry, source, destinations, context);
    if (prepared.status === "refused") return prepared;
    if (prepared.result.kind === "held") { result.held.push({ id: entry.id, errand: prepared.result.errand }); continue; }
    const { destination, writes: moves } = prepared.result;
    ({ receipts } = prepared.result);
    if (!destinations.has(destination.selector)) observed.push(...listRecords(destination));
    for (const write of moves) mergeWrite(writes, write);
    destinations.set(destination.selector, overlay(destination, moves));
    source = overlay(source, moves);
    result.returned.push(entry.id);
  }
  writes.push(...await prepareReceiptRemovals(writes, receipts, context));
  result.disposition = result.returned.length ? "retained" : "absent";
  return { status: "ok", result: { result, writes, observed } };
}

type ReturnEntry = { kind: "held"; errand: string } | { kind: "move"; destination: ResolvedEntryList; writes: Mutation[]; receipts: readonly SavedReceipt[] };
async function prepareReturnEntry(entry: InboxRow, source: ResolvedEntryList, destinations: ReadonlyMap<string, ResolvedEntryList>, context: InboxContext): Promise<InboxOutcome<ReturnEntry>> {
  const receipts = await readRoutingReceipts(context), here = listCoordinate(source);
  if (receipts.status === "refused") return receipts;
  const latest = latestReceiptFrom(receipts.result, entry.id, here), origin = latest?.source;
  const holdingScope = origin !== null && origin !== undefined && ["personal", "project"].includes(origin.list) ? origin : here;
  const holder = await openErrandHolding(entry.id, holdingScope, context);
  if (holder.status === "refused") return holder;
  if (holder.result.held !== null && (source.primary === null || !sameOwner(holder.result.held.reference.owner, source.primary.reference.owner))) return { status: "ok", result: { kind: "held", errand: holder.result.held.slug } };
  const previous = (citedArrival(entry, here, receipts.result) ?? latest)?.source;
  const original = previous?.list === "project" || (previous?.list === "personal" && previous.identity === context.identity);
  const selector = original ? previous.list : "personal";
  // an overlay over an absent list has synthetic bytes, but its stored absence can still carry conflicts
  const resolved = await resolveEntryList(selector, context);
  if (resolved.status === "refused") return resolved;
  const conflict = await entryConflictRefusal(resolved.result, entry.id, context);
  if (conflict !== null) return conflict;
  return returnToDestination(entry, source, destinations.get(selector) ?? resolved.result, original ? previous.section : undefined, context);
}

/** the latest receipt that brought here the entry this one cites. an edit that was carried here joined under an ID of its
 * own, which its receipt does not name, so it came from where the entry it cites did. */
function citedArrival({ fields: { Cites: cited } }: InboxRow, here: RoutingCoordinate, receipts: readonly RoutingReceipt[]): RoutingReceipt | null {
  return cited === undefined ? null : latestReceiptFrom(receipts.filter(({ destination }) => sameRoutingList(destination, here)), cited, here);
}

async function returnToDestination(entry: InboxRow, source: ResolvedEntryList, destination: ResolvedEntryList, previousSection: string | undefined, context: InboxContext): Promise<InboxOutcome<ReturnEntry>> {
  const held = rowsInList(destination);
  if (held.status === "refused") return held;
  const duplicate = held.result.find(row => row.id === entry.id);
  if (duplicate !== undefined) {
    const receipt = await latestRoutingReceipt(entry.id, listCoordinate(destination), context);
    if (receipt.status === "refused") return receipt;
    const survivor = sameRoutingList(receipt.result?.source ?? null, listCoordinate(destination))
      && sameRoutingList(receipt.result?.destination ?? null, listCoordinate(source));
    const remedy = survivor
      ? `Carry the survivor with \`arc route ${entry.id} --from ${destination.selector} --expected-version ${duplicate.version} --to ${listCoordinate(source).list}\`, then retry the abandon.`
      : `Add the text of the inbox entry as a new entry, which gets an ID of its own, on standard input to \`arc route --to <destination>\`, then remove its original ID ${duplicate.id} at listed version ${duplicate.version} from ${destination.selector}; retry the abandon.`;
    const refused = failure("id-clash", `Return entry ${entry.title} (${entry.id}) clashes with ${duplicate.title} in ${destination.selector}.`, remedy);
    return { status: "refused", refusal: { ...refused.refusal, foundVersion: duplicate.version } };
  }
  const section = previousSection ?? (destination.inbox === "project" ? "Inbox" : "Errand");
  const move = { source, destination, entry, section, preserveCreated: true };
  const prepared = await prepareEntryMove(move, context);
  if (prepared.status === "refused") return prepared;
  const unread = readBackMove(move, prepared.result);
  if (unread !== null) return unread;
  const guarded = guardPrimaries(prepared.result.writes, [source, destination]);
  return guarded.status === "refused" ? guarded : { status: "ok", result: { kind: "move", destination, writes: guarded.result, receipts: prepared.result.receipts } };
}

function mergeWrite(writes: Mutation[], write: Mutation): void {
  const index = writes.findIndex(prior => sameReference(prior.reference, write.reference));
  if (index < 0) writes.push(write);
  else if (write.action === "put") writes[index] = { ...write, expected: writes[index]?.expected ?? null };
}
function overlay(list: ResolvedEntryList, writes: readonly Mutation[]): ResolvedEntryList {
  const write = writes.find(value => value.action === "put" && sameReference(value.reference, list.reference));
  return write?.action !== "put" ? list : { ...list, saved: { ...list.saved, reference: list.reference, content: write.content,
    version: list.saved?.version ?? RecordVersionSchema.parse("new"), formatVersion: 1, conflicts: list.saved?.conflicts ?? [], fields: list.saved?.fields } };
}
