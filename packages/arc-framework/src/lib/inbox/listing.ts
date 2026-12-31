/** one completeness-preserving reader for every route source and destination list */
import { SlugSchema } from "../kernel/index.js";
import { describeMalformedEntry, MALFORMED_ENTRY_REMEDY, parseEntryList, type MalformedListEntry, type ParsedEntryList } from "../store/kinds/entry-list.js";
import { maskComments } from "../store/concurrency/entries.js";
import type { StoreRecord } from "../store/read.js";
import { listInboxEntriesNamingTarget } from "../user-sync/inbox-target.js";
import { readNamedTargets } from "../store/kinds/entry-fields.js";
import { memberOf, readingCommand } from "./direction-name.js";
import { refuseDirectionListing } from "./direction-refusals.js";
import { resolveEntryList, failure, isDirection, type NamedList, type ResolvedEntryList } from "./lists.js";
import { markSurvivors } from "./survivors.js";
import { inboundPendingFigures, setAsidePending } from "./pending.js";
import type { InboxContext, InboxResult, InboxRow, InboxRefusal, InboxOutcome, RefusedInboxResult } from "./types.js";
import { inboxListStep } from "../store/pre-flip-steps.js";

/** list a semantic inbox or work item's entry list
 * @param input - list selector and optional personal capture target
 * @param context - store and identity binding
 * @returns versioned rows or a repairable refusal
 */
export async function listInbox(input: { list: string; target?: string }, context: InboxContext): Promise<InboxResult> {
  const unreadable = findListingObstacle(input, context) ?? refuseDirectionListing(input.list)?.refusal ?? null;
  if (unreadable !== null) return refuseInboxListing(input.list, unreadable);
  if (input.target !== undefined && !SlugSchema.safeParse(input.target).success) return refuseInboxListing(input.list,
    failure("invalid-input", "The target must be a design-unit slug.",
      "Use arc inbox personal --target <slug>.").refusal);
  if (input.target !== undefined && input.list !== "personal") return refuseInboxListing(input.list,
    failure("invalid-input", "Only the personal inbox carries design-unit capture targets.",
      "Use arc inbox personal --target <slug>.").refusal);
  const resolved = await resolveEntryList(input.list, context);
  if (resolved.status === "refused") return refuseInboxListing(input.list, resolved.refusal);
  const malformed: MalformedListEntry[] = [];
  const rows = rowsInList(resolved.result, malformed);
  if (rows.status === "refused") return refuseInboxListing(input.list, rows.refusal);
  const marked = await markGateSurvivors(rows.result, resolved.result, input.target, malformed, context);
  if (marked.status === "refused") return refuseInboxListing(input.list, marked.refusal);
  const selected = filterTarget(marked.result, resolved.result, input.target);
  if (selected.status === "refused") return refuseInboxListing(input.list, selected.refusal);
  return { schemaVersion: 1, mode: "inbox", state: input.target === undefined ? "listed" : selected.result.length ? "named" : "clear", list: input.list,
    ...(input.target === undefined ? {} : { target: input.target }), entries: selected.result,
    ...inboundFigures(resolved.result, rows.result, malformed, context),
    ...(malformed.length === 0 ? {} : { malformed: malformed.map(namedMalformedEntry) }),
  };
}

/** look for what keeps every inbox from being listed, before anything is read
 * @param input - list selector and optional personal capture target
 * @param context - store and identity binding
 * @returns why no inbox can be listed here, or null
 */
export function findListingObstacle(input: { list: string; target?: string }, { store, identity }: Pick<InboxContext, "store" | "identity">): InboxRefusal | null {
  if (!store.capabilities.stateOffBranch) return failure("unsupported", "arc inbox requires stateOffBranch capability.", inboxListStep(input.list, input.target)).refusal;
  if (!SlugSchema.safeParse(identity).success) return failure("identity-missing", "A valid ARC identity is required to read inbox receipts.", "Configure your ARC identity, then retry.").refusal;
  return null;
}

/** the rows of each saved list already parsed, so that a request parses it once however many of its entries it names */
const rowsRead = new WeakMap<StoreRecord, InboxOutcome<InboxRow[]>>();

/** parse an already resolved list, retaining its record mutation basis on every row
 * @param list - record and declared grammar
 * @param malformed - when given, receives the entries the grammar refuses, which are left out of the rows, in place of a
 * refusal of the whole list
 * @returns exact entries or a malformed-list refusal
 */
export function rowsInList(list: NamedList, malformed?: MalformedListEntry[]): InboxOutcome<InboxRow[]> {
  if (list.saved === null) return { status: "ok", result: [] };
  if (malformed !== undefined) return parseRows({ ...list, saved: list.saved }, malformed);
  const rows = rowsRead.get(list.saved) ?? parseRows({ ...list, saved: list.saved });
  rowsRead.set(list.saved, rows);
  return rows;
}

/** what to do about a list that gives no rows, by what is wrong with it, for a direction document that a command shows and for any
 * other list */
const REPAIRS = {
  unreadable: { direction: (shows: string) => `Correct what is named in the document's file and run arc save. Then read the order again with \`${shows}\` and retry.`, other: "Repair the entry list, then list it again." },
  "no-id": { direction: (shows: string) => `Run arc save, which gives each item its ID. Then read the order again with \`${shows}\` and retry.`, other: "Persist the list through its store to stamp entry IDs, then list it again." },
  "repeated-id": { direction: (shows: string) => `\`${shows}\` shows both items. Take the _Id:_ line off the newer one in the document's file and run arc save, which gives it one of its own. Then retry.`, other: "Give each entry a unique _Id:_ before routing it." },
} as const;

function parseRows(list: NamedList & { saved: StoreRecord }, malformed?: MalformedListEntry[]): InboxOutcome<InboxRow[]> {
  const parsed = parseEntryList(list.saved.content, list.kind), repair = (defect: keyof typeof REPAIRS): string => isDirection(list) ? REPAIRS[defect].direction(readingCommand(list.selector)) : REPAIRS[defect].other;
  let document: ParsedEntryList;
  if (parsed.success) document = parsed.data;
  else if (malformed !== undefined && parsed.readable !== undefined) {
    malformed.push(...parsed.readable.malformed);
    document = parsed.readable;
  } else return failure("record-malformed", parsed.error,
    parsed.readable === undefined ? repair("unreadable") : MALFORMED_ENTRY_REMEDY);
  const entries: InboxRow[] = [];
  for (const row of document.entries) {
    if (row.id === undefined) return failure("record-malformed", `${memberOf(list.selector)} ${row.title} has no valid identity.`, repair("no-id"));
    if (entries.some((entry) => entry.id === row.id)) return failure("record-malformed", `Duplicate entry identity ${row.id}.`, repair("repeated-id"));
    entries.push({ id: row.id, title: row.title, section: row.section, raw: row.bytes, version: row.version, fields: row.fields,
      sourceVersion: list.saved.version, held: row.fields.Hold === "true" });
  }
  return { status: "ok", result: entries };
}

// a set-aside entry may name any unit, so every unit's gate waits for its repair before the receipts are read
async function markGateSurvivors(rows: InboxRow[], list: ResolvedEntryList, target: string | undefined,
  malformed: readonly MalformedListEntry[], context: InboxContext): Promise<InboxOutcome<InboxRow[]>> {
  if (target !== undefined && malformed.length > 0) return failure("record-malformed",
    malformed.map((entry) => `${describeMalformedEntry(entry)}: ${entry.reason}`).join("; "), MALFORMED_ENTRY_REMEDY);
  return markSurvivors(rows, list, context);
}

function filterTarget(rows: InboxRow[], list: ResolvedEntryList, target: string | undefined): InboxOutcome<InboxRow[]> {
  if (target === undefined) return { status: "ok", result: rows };
  const listing = listInboxEntriesNamingTarget(list.saved?.content ?? "", target);
  if (listing.diagnostics.length > 0) return failure("record-malformed", listing.diagnostics.join(" "), "Repair every unreadable capture or stray target line, then retry arc inbox personal --target <slug>.");
  return { status: "ok", result: rows.filter((row) => readNamedTargets(maskComments(row.raw)).some(({ name }) => name === target)) };
}

/** name an entry that its list's grammar refuses, as a listing does beside its rows */
export function namedMalformedEntry(entry: MalformedListEntry): { id?: string; section: string; title: string; reason: string } {
  return { ...(entry.id === undefined ? {} : { id: entry.id }), section: entry.section, title: entry.title, reason: entry.reason };
}

function inboundFigures(list: ResolvedEntryList, rows: InboxRow[], malformed: readonly MalformedListEntry[], context: InboxContext) {
  if (list.kind !== "work-item/inbound") return {};
  // an entry set aside is still unsettled, so it counts and ages with the readable ones
  const pending = inboundPendingFigures([...rows, ...malformed.map(setAsidePending)], context.now());
  const backlog = list.primary?.placement?.kind === "backlog";
  return { pending, ...(backlog && pending.count ? { retriage: { text: `Re-triage ${list.selector}: ${pending.count} inbound entries, oldest ${pending.oldestDate ?? "unknown date"}.` } } : {}) };
}

/** render a refused listing with its original store evidence when available */
export function refuseInboxListing(list: string, refusal: InboxRefusal): RefusedInboxResult {
  return { schemaVersion: 1, mode: "inbox", state: "refused", list, code: refusal.code, reason: refusal.condition, remedy: refusal.remedy,
    ...(refusal.provenance === undefined ? {} : { provenance: refusal.provenance }) };
}
