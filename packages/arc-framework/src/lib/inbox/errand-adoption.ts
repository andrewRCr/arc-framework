/** entry adoption plans join Errand identity transitions in one batch */
import { randomUUID } from "node:crypto";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../store/identity.js";
import { drawEntryId, writeEntryFields } from "../store/kinds/entry-fields.js";
import type { StoreRecord } from "../store/read.js";
import type { Mutation } from "../store/write.js";
import { isCompletedWorkItemTie, readSlugHistory } from "../store/slug-history.js";
import { resolveEntryList, resolveWorkItemList, failure, withProvenance, type ResolvedEntryList } from "./lists.js";
import { entryHeld, type EntryVerdict } from "./left-entry.js";
import { readBackMove } from "./list-readback.js";
import { rowsInList } from "./listing.js";
import { guardPrimaries, prepareEntryMove, type PreparedEntryMove } from "./mover.js";
import { listCoordinate, latestRoutingReceipt } from "./receipts.js";
import { openErrandHolding } from "./errand-home.js";
import { prepareReceiptRemovals } from "./old-receipts.js";
import { readQueueState, renderQueueSet, type QueueState } from "./queue-storage.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";
import { entryConflictRefusal } from "./conflicts.js";
/** a start reports its exact qualified capture origin. a plan made against a live Errand names that generation's owner
 * UID in `resumes`: the open must resume it, since the plan wrote no description for a new generation. */
export interface ErrandAdoption { origin: { title: string; sourceDigest: null; executeBound: false; version: string } | null; writes: Mutation[]; closed?: string; resumes?: string }
/** inputs shared by a capture plan and a free-text description */
export interface ErrandAdoptionInput { slug: string; from?: string; intent?: string; partial?: boolean; ownerUid?: string }

/** prepare capture adoption or a fresh text description without writing
 * @param input - Errand identity and optional qualified source
 * @param context - invocation's store and identity
 * @returns atomic companion writes and exact origin, or refusal
 */
export async function prepareErrandAdoption(input: ErrandAdoptionInput, context: InboxContext): Promise<EntryVerdict<ErrandAdoption>> {
  if (input.from === undefined) return prepareTextDescription(input, context);
  const read = await readCapture(input.slug, input.from, context);
  if (read.status === "refused") return read;
  const { capture, source } = read.result;
  if (capture.kind === "resume") return input.partial ? entryHeld({ list: source.selector, id: capture.id },
    { slug: input.slug, owner: null }) : resumedCapture(capture);
  const queue = await readQueueState(context);
  return queue.status === "refused" ? queue : planCapture({ ...input, from: input.from }, capture, source, queue.result, context);
}

async function readCapture(slug: string, from: string, context: InboxContext): Promise<EntryVerdict<{ source: ResolvedEntryList; capture: AdoptedCapture }>> {
  const match = /^(personal|project):([0-9a-f]{8})$/u.exec(from);
  if (match === null) return failure("invalid-input", "An inbox origin must be personal:<id> or project:<id>.", "Read arc inbox personal or arc inbox project and use its qualified ID.");
  const source = await resolveEntryList(match[1] ?? "", context);
  if (source.status === "refused") return source;
  const capture = await readAdoptedCapture(slug, from, match[2] ?? "", source.result, context);
  return capture.status === "refused" ? capture : { status: "ok", result: { source: source.result, capture: capture.result } };
}

async function planCapture(input: ErrandAdoptionInput & { from: string }, capture: Extract<AdoptedCapture, { kind: "capture" }>,
  source: ResolvedEntryList, queue: QueueState, context: InboxContext): Promise<InboxOutcome<ErrandAdoption>> {
  const { entry, closed } = capture;
  const { id } = entry, inbox = source.inbox;
  const writes: Mutation[] = [];
  let live: StoreRecord | null = null;
  if (!input.partial) {
    const destination = await resolveErrandDescription(input.slug, context, input.ownerUid);
    if (destination.status === "refused") return destination;
    const prepared = await prepareCaptureMove(destination.result, source, entry, context);
    if (prepared.status === "refused") return prepared;
    writes.push(...prepared.result.writes);
    live = prepared.result.primary;
  }
  if (queue.members.some((member) => member.id === id && member.inbox === inbox)) {
    const rendered = renderQueueSet(queue, queue.members.filter((member) => member.id !== id || member.inbox !== inbox), new Map());
    writes.push({ action: "put", reference: queue.reference, content: rendered.content, expected: queue.saved?.version ?? null });
  }
  return { status: "ok", result: { origin: { title: input.from, sourceDigest: null, executeBound: false, version: entry.version }, writes,
    ...(closed === undefined ? {} : { closed }), ...resuming(live) } };
}

/** name the live generation a plan was made against; a completed or absent primary plans a fresh Errand */
export function resuming(primary: StoreRecord | null): { resumes?: string } {
  return primary === null || primary.placement?.kind === "completed" ? {} : generation(primary.reference);
}

function generation(reference: RecordReference): { resumes?: string } {
  const owner = reference.owner;
  return owner.type === "work-item" && owner.uid !== undefined ? { resumes: owner.uid } : {};
}

/** prepare an entry move into the selected Errand description with exact primary guards */
export async function prepareCaptureMove(destination: ResolvedEntryList, source: ResolvedEntryList, entry: InboxRow,
  context: InboxContext): Promise<InboxOutcome<PreparedEntryMove & { primary: StoreRecord | null }>> {
  const conflict = await entryConflictRefusal(destination, entry.id, context);
  if (conflict !== null) return conflict;
  const held = rowsInList(destination);
  if (held.status === "refused") return held;
  if (held.result.some(row => row.id === entry.id)) return failure("id-clash", `Errand ${destination.selector} already holds ID ${entry.id}.`, "Inspect its description before linking this entry.");
  const move = { source, destination, entry, section: "Description" };
  const prepared = await prepareEntryMove(move, context);
  if (prepared.status === "refused") return prepared;
  const unread = readBackMove(move, prepared.result);
  if (unread !== null) return unread;
  const guarded = guardPrimaries(prepared.result.writes, [source, destination]);
  if (guarded.status === "refused") return guarded;
  const old = await prepareReceiptRemovals(guarded.result, prepared.result.receipts, context);
  return { status: "ok", result: { ...prepared.result, writes: [...guarded.result, ...old], primary: destination.primary } };
}

/** resolve the existing description or plan one under the supplied fresh owner UID */
export async function resolveErrandDescription(slug: string, context: InboxContext, ownerUid: string = randomUUID()): Promise<InboxOutcome<ResolvedEntryList>> {
  const existing = await resolveWorkItemList(slug, context);
  if (existing.status === "ok") {
    // a completed holder, an Errand's or a work unit's, is history: the new Errand takes a fresh UID
    const primary = existing.result.primary;
    if (primary?.placement?.kind === "completed") return historyDescription(slug, [primary.reference], context, ownerUid);
    return existing.result.kind === "work-item/description" ? existing
      : failure("invalid-destination", `${slug} is a design unit.`, "Choose an Errand slug.");
  }
  if (existing.refusal.code === "ambiguous-match") {
    const tie = existing.refusal.provenance;
    return tie !== undefined && "code" in tie && isCompletedWorkItemTie(tie) ? historyDescription(slug, tie.candidates, context, ownerUid) : existing;
  }
  if (existing.refusal.code !== "not-found") return existing;
  const reference = newDescriptionReference(slug, ownerUid);
  const read = await context.store.read({ reference });
  if (read.status === "refused" && read.refusal.code !== "not-found") return { status: "refused", refusal: withProvenance(read.refusal) };
  return { status: "ok", result: { selector: slug, reference, kind: "work-item/description", saved: read.status === "ok" ? read.result : null, primary: null, owner: context.identity, state: "open", inbox: null } };
}

/** every completed work item under the slug is history, unless one still carries conflicts to resolve */
async function historyDescription(slug: string, named: readonly RecordReference[], context: InboxContext, ownerUid: string): Promise<InboxOutcome<ResolvedEntryList>> {
  const history = await readSlugHistory(context.store, slug, named);
  if (history.status === "refused") return { status: "refused", refusal: withProvenance(history.refusal) };
  const conflicts = history.result.flatMap(record => record.conflicts);
  return conflicts.length === 0 ? freshDescription(slug, context, ownerUid) : failure("record-conflicted",
    `The work-item primary has unresolved conflicts: ${conflicts.map(reference => JSON.stringify(reference)).join(", ")}.`,
    "Resolve the named conflict records, then retry the entry command.");
}

function freshDescription(slug: string, context: InboxContext, ownerUid: string): InboxOutcome<ResolvedEntryList> {
  const reference = newDescriptionReference(slug, ownerUid);
  return { status: "ok", result: { selector: slug, reference, kind: "work-item/description", saved: null,
    primary: null, owner: context.identity, state: "open", inbox: null } };
}

function newDescriptionReference(slug: string, ownerUid: string): RecordReference {
  return recordReferences["work-item/description"](OwnerIdentitySchema.parse({ type: "work-item", name: slug, uid: ownerUid }));
}

async function prepareTextDescription(input: ErrandAdoptionInput, context: InboxContext): Promise<InboxOutcome<ErrandAdoption>> {
    if (input.partial) return { status: "ok", result: { origin: null, writes: [] } };
    const destination = await resolveErrandDescription(input.slug, context, input.ownerUid);
    if (destination.status === "refused") return destination;
    if (destination.result.primary !== null) return { status: "ok", result: { origin: null, writes: [], ...resuming(destination.result.primary) } };
    const rows = rowsInList(destination.result);
    if (rows.status === "refused") return rows;
    const id = drawEntryId(new Set(rows.result.map((row) => row.id)), context.random ?? Math.random);
    const raw = writeEntryFields(textDescriptionEntry(input.slug, input.intent), { Id: id });
    const prepared = await prepareEntryMove({ source: null, destination: destination.result, entry: { id, raw, section: "Description" }, section: "Description" }, context);
    return prepared.status === "refused" ? prepared : { status: "ok", result: { origin: null, writes: prepared.result.writes } };

}

function textDescriptionEntry(slug: string, intent?: string): string {
  const text = intent?.trim() ? intent : slug;
  // keep concern lines and field-like prose inside one literal body, outside the entry grammar
  const escaped = text.replace(/[&<>_\\\r\n]/gu, character => `&#${character.charCodeAt(0)};`);
  return `### **${slug}**\n\n<pre><code>${escaped}</code></pre>`;
}

/** a resume names the generation the entry's holder was read live as, even if a later read finds it closed: the open
 * then refuses rather than plan a fresh Errand from a capture its predecessor holds */
type AdoptedCapture = { kind: "resume"; id: string; origin: NonNullable<ErrandAdoption["origin"]>; holder: RecordReference }
  | { kind: "capture"; entry: import("./types.js").InboxRow; closed?: string };
/** recover only the adopted capture an existing Errand already holds */
export async function readErrandAdoptionResume(slug: string, from: string, id: string, source: ResolvedEntryList,
  context: InboxContext): Promise<EntryVerdict<ErrandAdoption | null>> {
  const capture = await readAdoptedCapture(slug, from, id, source, context);
  if (capture.status === "refused") return capture;
  return capture.result.kind === "resume" ? resumedCapture(capture.result) : { status: "ok", result: null };
}

function resumedCapture(capture: Extract<AdoptedCapture, { kind: "resume" }>): { status: "ok"; result: ErrandAdoption } {
  return { status: "ok", result: { origin: capture.origin, writes: [], ...generation(capture.holder) } };
}

async function readAdoptedCapture(slug: string, from: string, id: string, source: ResolvedEntryList, context: InboxContext): Promise<EntryVerdict<AdoptedCapture>> {
  const conflict = await entryConflictRefusal(source, id, context);
  if (conflict !== null) return conflict;
  const holder = await openErrandHolding(id, listCoordinate(source), context);
  if (holder.status === "refused") return holder;
  if (holder.result.held?.slug === slug) {
    const home = await resolveWorkItemList(slug, context);
    if (home.status === "refused") return home;
    const homeConflict = await entryConflictRefusal(home.result, id, context);
    if (homeConflict !== null) return homeConflict;
    const held = rowsInList(home.result);
    if (held.status === "refused") return held;
    const row = held.result.find(value => value.id === id);
    if (row !== undefined) return { status: "ok", result: { kind: "resume", id, origin: { title: from, sourceDigest: null, executeBound: false, version: row.version },
      holder: holder.result.held.reference } };
  }
  if (holder.result.held !== null) return entryHeld({ list: source.selector, id }, holder.result.held);
  const rows = rowsInList(source);
  if (rows.status === "refused") return rows;
  const entry = rows.result.find((row) => row.id === id);
  if (entry === undefined) return missingCapture(from, id, source, context);
  return { status: "ok", result: { kind: "capture", entry, ...(holder.result.closed === undefined ? {} : { closed: holder.result.closed }) } };

}

async function missingCapture(from: string, id: string, source: ResolvedEntryList, context: InboxContext): Promise<EntryVerdict<never>> {
    const latest = await latestRoutingReceipt(id, listCoordinate(source), context);
    if (latest.status === "refused") return latest;
    const refused = failure("entry-gone", `Entry ${from} is gone; ${latest.result === null ? "no receipt names its home" : `its latest home is ${latest.result.destination.list}`}.`, "Inspect that home or choose a listed inbox entry.");
    return latest.result === null ? refused : { status: "refused", refusal: { ...refused.refusal, home: latest.result.destination } };

}
