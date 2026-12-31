/** where the entries of one request land: each move in turn, over the lists as the moves before it leave them */
import { localCalendarDate } from "../local-calendar-date.js";
import { sameReference } from "../store/identity.js";
import { invalidEntryFieldValue } from "../store/kinds/entry-fields.js";
import type { RoutingReceipt } from "../store/kinds/routing-receipt.js";
import type { Mutation } from "../store/write.js";
import { mayReplaceEntry } from "./admission.js";
import { carryTo, leaveCameBack, type CameBack } from "./came-back.js";
import { carriedEntry } from "./carry.js";
import type { EntryOptions } from "./entry-options.js";
import { unfitField } from "./entry-text.js";
import { changedEntry, type EntryName, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import { draftList, finishDraft, putIn, takeOut, type DraftRow, type ListDraft } from "./list-draft.js";
import { readWritten } from "./list-readback.js";
import { rowsInList } from "./listing.js";
import type { ResolvedEntryList } from "./lists.js";
import { movedEntry, moveReceipt, type LandedEntry } from "./mover.js";
import { listCoordinate, routingReceiptMutations, sameRoutingList, type RoutingCoordinate } from "./receipts.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxRow } from "./types.js";

/** one entry to move: where it is, the version its mover saw, and where it goes */
export interface MoveRequest extends EntryName { expectedVersion: string; to: string; section?: string;
  /** the version of the copy at its new home that a late edit replaces, which its mover compared it with */
  homeVersion?: string;
  /** labels, an opening and a decision, as the caller gave them */
  options: EntryOptions }

/** a move that its lists allow as they were read: the entry, its two lists, and where it had gone if an edit brought it back */
export interface ReadyMove { request: MoveRequest; source: ResolvedEntryList; destination: ResolvedEntryList;
  entry: InboxRow; section: string; options: EntryOptions; back: CameBack | null }

/** an entry at its destination, under the ID and at the version it has there */
export interface PlacedEntry { entryId: string; version: string; destination: RoutingCoordinate; carried?: "replaced" | "cited" }

/** every write of the moves that land, and why each other one is left. a move that is left has no part in the writes.
 * `rowsIn` gives what a list that the request read holds once they have landed. */
export interface PlacedMoves { writes: Mutation[]; placed: ReadonlyMap<ReadyMove, PlacedEntry>; left: { move: ReadyMove; refusal: LeftVerdict["refusal"] }[];
  rowsIn: (list: ResolvedEntryList) => DraftRow[] }

/** what only trying the moves together shows, which the next try starts from: a move that its lists would not read back
 * with, and the moves that would bring one ID to one list */
interface Findings { unfit: Map<ReadyMove, LeftVerdict>; shared: Set<ReadyMove> }

/** one try: the lists as its moves so far leave them, and what each move wrote */
interface Trial { drafts: ListDraft[]; landed: Map<ReadyMove, LandedEntry>; earlier: RoutingReceipt[]; receipts: Mutation[] }

/** plan the moves of one request in the order given, each list written once. a move that cannot land with the rest is
 * left, and the others are planned again without it, so that nothing it did is kept.
 * @param moves - the moves that their lists allow
 * @param receipts - every receipt as it was read
 * @param context - identity, keys, random source and a clock that stands still
 */
export async function placeMoves(moves: readonly ReadyMove[], receipts: readonly RoutingReceipt[], context: InboxContext): Promise<PlacedMoves> {
  const findings: Findings = { unfit: new Map(), shared: new Set() };
  // each further try rests on one more finding about these moves, so there is a last one
  for (;;) {
    const trial: Trial = { drafts: [], landed: new Map(), earlier: [...receipts], receipts: [] };
    const left: PlacedMoves["left"] = [], known = findings.shared.size;
    for (const move of moves) {
      const verdict = findings.unfit.get(move) ?? await placeMove(move, trial, findings, context);
      if (verdict.status === "refused") left.push({ move, refusal: verdict.refusal });
    }
    const writes = findings.shared.size > known ? null : finishTrial(trial, findings);
    if (writes !== null) return { writes: [...writes, ...trial.receipts], placed: placedEntries(trial), left, rowsIn: list => [...draftOf(trial, list).rows.values()] };
  }
}

/** try one move over the lists as they stand, which it changes only when it lands */
async function placeMove(move: ReadyMove, trial: Trial, findings: Findings, context: InboxContext): Promise<EntryVerdict<true>> {
  const { request, source, destination, entry, section, options } = move, into = draftOf(trial, destination), from = draftOf(trial, source);
  const standing = from.rows.get(entry.id);
  if (standing === undefined) throw new Error(`${request.list}:${entry.id} was taken out before its own move`);
  if (standing.version !== entry.version) return changedEntry(request, standing.version);
  const copy = judgeCopy(move, trial, findings, context.identity);
  if (copy.status === "refused") return copy;
  // an edit that takes a copy's place leaves its own fields behind
  const unfit = copy.result !== null && mayReplaceEntry(destination, context.identity) ? null : leaveUnfitField(move);
  if (unfit !== null) return unfit;
  const now = context.now(), input = { source, destination, entry, section, options };
  const landing = copy.result === null ? { status: "ok" as const, result: { id: entry.id, raw: movedEntry(input, context.identity, now) } }
    : await carriedEntry(input, copy.result, new Set(into.rows.keys()), context);
  if (landing.status === "refused") return landing;
  const written = { id: landing.result.id, section, raw: landing.result.raw, options: { asked: options, since: localCalendarDate(now) } };
  const read = readWritten(written, destination);
  if (read.status === "refused") return read;
  takeOut(from, entry.id);
  putIn(into, written, read.result);
  const receipt = moveReceipt(input, trial.earlier, now);
  trial.earlier.push(receipt);
  trial.receipts.push(...routingReceiptMutations([source, destination], receipt, context));
  trial.landed.set(move, landing.result);
  return { status: "ok", result: true };
}

/** why the destination cannot take one of the entry's fields as it is written, or null when it can take them all */
function leaveUnfitField({ request, destination, entry }: ReadyMove): LeftVerdict | null {
  const unfit = unfitField(entry.raw, destination.kind);
  return unfit === null ? null : failure("invalid-text", `Entry ${request.list}:${entry.id} has a field that ${request.to} cannot take, on the line "${unfit.line}". ${invalidEntryFieldValue(unfit.field, unfit.value)}`,
    `Clear it with \`arc entry edit ${entry.id} --in ${request.list} --expected-version ${entry.version} --clear ${unfit.field}\`, or correct that line in the projected list and run arc save. Then list the entry again and retry.`);
}

/** judge the entry by what its destination now holds under its ID
 * @returns the copy that takes its edit, or null for an entry that joins the list by itself; or why it is left
 */
function judgeCopy(move: ReadyMove, trial: Trial, findings: Findings, identity: string): EntryVerdict<DraftRow | null> {
  const { request, source, destination, entry } = move, into = draftOf(trial, destination), copy = into.rows.get(entry.id) ?? null;
  const back = move.back === null ? null : asItStands(move.back, entry.id, trial, identity);
  if (back !== null && copy !== null && sameRoutingList(back.place.coordinate, listCoordinate(destination))) {
    return refuseCarry(request, entry, copy, back) ?? { status: "ok", result: copy };
  }
  // no listing marks an entry on a work item's list, so from there one that came back moves as any other
  if (back !== null && source.inbox !== null) return leaveCameBack({ ...request, version: entry.version }, back);
  if (request.homeVersion !== undefined) return failure("invalid-input", `The move replaces no copy of ${request.list}:${entry.id} in ${request.to}, so --home-version names nothing.`, "Leave out --home-version.");
  if (into === draftOf(trial, source)) return { status: "ok", result: null };
  const rival = findRival(move, trial, findings);
  if (rival !== null) return idClash(entry, `${rival.entry.title}, which the same request moves there from ${rival.request.list},`, destination.selector);
  return copy === null ? { status: "ok", result: null } : idClash(entry, copy.title, destination.selector);
}

/** find another move that would bring the same ID to the same list. a second one leaves both, the one that landed first
 * included, so finding it calls for another try. */
function findRival(move: ReadyMove, { landed }: Trial, { shared }: Findings): ReadyMove | null {
  const rivals = (other: ReadyMove): boolean => other !== move && other.entry.id === move.entry.id && sameReference(other.destination.reference, move.destination.reference);
  const known = [...shared].find(rivals);
  if (known !== undefined) return known;
  const rival = [...landed].find(([other, { carried }]) => rivals(other) && carried === undefined)?.[0] ?? null;
  if (rival !== null) shared.add(rival).add(move);
  return rival;
}

/** an entry that came back, with the copy at its home as the moves before this one leave it */
function asItStands(back: CameBack, id: string, { drafts }: Trial, identity: string): CameBack {
  const home = drafts.find(({ list }) => sameReference(list.reference, back.home.reference));
  return home === undefined ? back : { ...back, carry: carryTo(back, home.rows.get(id), identity) };
}

/** why an edit may not be carried to the copy at its destination: the mover has not compared that copy, or it has changed */
function refuseCarry(request: MoveRequest, entry: InboxRow, copy: DraftRow, back: CameBack): LeftVerdict | null {
  if (request.homeVersion === undefined) return back.carry?.homeVersion === undefined ? null : leaveCameBack({ ...request, version: entry.version }, back);
  return request.homeVersion === copy.version ? null : changedEntry({ list: request.to, id: copy.id }, copy.version, "--home-version");
}

/** refuse an entry whose ID another entry already has at its destination, or would have */
function idClash(entry: InboxRow, held: string, destination: string): LeftVerdict {
  return failure("id-clash", `Entry ${entry.id} (${entry.title}) clashes with ${held} in ${destination}.`, "Add its text as a new entry, which gets an ID of its own, on standard input to `arc route --to <destination>`, then remove the source at its listed version.");
}

function draftOf(trial: Trial, list: ResolvedEntryList): ListDraft {
  const known = trial.drafts.find(draft => sameReference(draft.list.reference, list.reference));
  if (known !== undefined) return known;
  const rows = rowsInList(list);
  if (rows.status === "refused") throw new Error(`${list.selector} was judged from entries that it does not give`);
  const draft = draftList(list, rows.result);
  trial.drafts.push(draft);
  return draft;
}

/** write out every list the try changed, or note each move at fault for the next one and return null */
function finishTrial({ drafts, landed }: Trial, { unfit }: Findings): Mutation[] | null {
  const writes: Mutation[] = [], known = unfit.size;
  for (const draft of drafts) {
    const finished = finishDraft(draft);
    if (finished.unfit !== null) unfit.set(moveAtFault(draft, finished.unfit.id, landed), finished.unfit.verdict);
    else if (finished.write !== null) writes.push(finished.write);
  }
  return unfit.size > known ? null : writes;
}

function moveAtFault({ list }: ListDraft, id: string, landed: Trial["landed"]): ReadyMove {
  const isList = (other: ResolvedEntryList): boolean => sameReference(other.reference, list.reference), moves = [...landed];
  const fault = moves.find(([{ destination }, entry]) => isList(destination) && entry.id === id) ?? moves.find(([{ source, entry }]) => isList(source) && entry.id === id);
  if (fault === undefined) throw new Error(`No move changed ${list.selector}:${id}, which would not read back`);
  return fault[0];
}

/** describe each entry by what its list holds in the end, since a later move can carry an edit to it */
function placedEntries(trial: Trial): Map<ReadyMove, PlacedEntry> {
  return new Map([...trial.landed].map(([move, { id, carried }]) => {
    const version = draftOf(trial, move.destination).rows.get(id)?.version;
    if (version === undefined) throw new Error(`${move.request.to} does not hold ${id}, which was moved there`);
    return [move, { entryId: id, version, destination: listCoordinate(move.destination, move.section), ...(carried === undefined ? {} : { carried }) }];
  }));
}
