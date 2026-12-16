/** One completeness-preserving reader for every route source and destination list. */
import { SlugSchema } from "../kernel/index.js";
import { describeMalformedEntry, MALFORMED_ENTRY_REMEDY, withoutSetAsideEntries, parseEntryList, type MalformedListEntry, type ParsedEntryList } from "../store/kinds/entry-list.js";
import { maskComments } from "../store/concurrency/entries.js";
import { listInboxEntriesNamingTarget } from "../user-sync/inbox-target.js";
import { readEntryField, targetNamedByLine, validEntryFieldValue } from "../store/kinds/entry-fields.js";
import { resolveEntryList, failure, type ResolvedEntryList } from "./lists.js";
import { markSurvivors } from "./survivors.js";
import { inboundPendingFigures, setAsidePending } from "./pending.js";
import type { InboxContext, InboxResult, InboxRow, InboxRefusal, InboxOutcome } from "./types.js";
import { inboxListStep } from "../store/pre-flip-steps.js";

/** List a semantic inbox or work item's entry list.
 * @param input - List selector and optional personal capture target.
 * @param context - Store and identity binding.
 * @returns Versioned rows or a repairable refusal.
 */
export async function listInbox(input: { list: string; target?: string }, context: InboxContext): Promise<InboxResult> {
  if (!context.store.capabilities.stateOffBranch) return refused(input.list, failure("unsupported", "arc inbox requires stateOffBranch capability.", inboxListStep(input.list, input.target)).refusal);
  if (!SlugSchema.safeParse(context.identity).success) return refused(input.list, failure("identity-missing", "A valid ARC identity is required to read inbox receipts.", "Configure your ARC identity, then retry.").refusal);
  if (input.target !== undefined && !SlugSchema.safeParse(input.target).success) return refused(input.list,
    failure("invalid-input", "The target must be a design-unit slug.",
      "Use arc inbox personal --target <slug>.").refusal);
  if (input.target !== undefined && input.list !== "personal") return refused(input.list,
    failure("invalid-input", "Only the personal inbox carries design-unit capture targets.",
      "Use arc inbox personal --target <slug>.").refusal);
  const resolved = await resolveEntryList(input.list, context);
  if (resolved.status === "refused") return refused(input.list, resolved.refusal);
  const malformed: MalformedListEntry[] = [];
  const rows = rowsInList(resolved.result, malformed);
  if (rows.status === "refused") return refused(input.list, rows.refusal);
  const marked = await markSurvivors(rows.result, resolved.result, context);
  if (marked.status === "refused") return refused(input.list, marked.refusal);
  const selected = filterTarget(marked.result, resolved.result, input.target, malformed);
  if (selected.status === "refused") return refused(input.list, selected.refusal);
  return { schemaVersion: 1, mode: "inbox", state: input.target === undefined ? "listed" : selected.result.length ? "named" : "clear", list: input.list,
    ...(input.target === undefined ? {} : { target: input.target }), entries: selected.result,
    ...inboundFigures(resolved.result, rows.result, malformed, context),
    ...(malformed.length === 0 ? {} : { malformed: malformed.map(namedMalformedEntry) }),
  };
}

/** Parse an already resolved list, retaining its record mutation basis on every row.
 * @param list - Record and declared grammar.
 * @param malformed - when given, receives the entries the grammar refuses, which are left out of the rows, in place of a
 * refusal of the whole list
 * @returns Exact entries or a malformed-list refusal.
 */
export function rowsInList(list: ResolvedEntryList, malformed?: MalformedListEntry[]): InboxOutcome<InboxRow[]> {
  if (list.saved === null) return { status: "ok", result: [] };
  const parsed = parseEntryList(list.saved.content, list.kind);
  let document: ParsedEntryList;
  if (parsed.success) document = parsed.data;
  else if (malformed !== undefined && parsed.readable !== undefined) {
    malformed.push(...parsed.readable.malformed);
    document = parsed.readable;
  } else return failure("record-malformed", parsed.error,
    parsed.readable === undefined ? "Repair the entry list, then list it again." : MALFORMED_ENTRY_REMEDY);
  const entries: InboxRow[] = [];
  for (const row of document.entries) {
    if (row.id === undefined) return failure("record-malformed", `Entry ${row.title} has no valid identity.`, "Persist the list through its store to stamp entry IDs, then list it again.");
    if (entries.some((entry) => entry.id === row.id)) return failure("record-malformed", `Duplicate entry identity ${row.id}.`, "Give each entry a unique _Id:_ before routing it.");
    entries.push({ id: row.id, title: row.title, section: row.section, raw: row.bytes, version: row.version, fields: row.fields,
      sourceVersion: list.saved.version, held: row.fields.Hold === "true" });
  }
  return { status: "ok", result: entries };
}

function filterTarget(rows: InboxRow[], list: ResolvedEntryList, target: string | undefined,
  malformed: readonly MalformedListEntry[]): InboxOutcome<InboxRow[]> {
  if (target === undefined) return { status: "ok", result: rows };
  const unsettled = malformed.filter((entry) => mayNameTarget(entry, target));
  if (unsettled.length > 0) return failure("record-malformed",
    unsettled.map((entry) => `${describeMalformedEntry(entry)}: ${entry.reason}`).join("; "), MALFORMED_ENTRY_REMEDY);
  // the set-aside entries were judged above, so only stray lines are left to find
  const content = list.saved?.content ?? "";
  const listing = listInboxEntriesNamingTarget(malformed.length === 0 ? content : withoutSetAsideEntries(content, list.kind), target);
  if (listing.diagnostics.length > 0) return failure("record-malformed", listing.diagnostics.join(" "), "Repair every unreadable capture or stray target line, then retry arc inbox personal --target <slug>.");
  return { status: "ok", result: rows.filter((row) => maskComments(row.raw).split("\n").some((line) => targetNamedByLine(line) === target)) };
}

// the target readers disagree on a refused entry, so it decides a unit's gate when its text mentions the unit at all, or
// when it is a capture with no valid target line
function mayNameTarget(entry: MalformedListEntry, target: string): boolean {
  if (new RegExp(`(?<![\\w-])${target}(?![\\w-])`, "iu").test(entry.bytes)) return true;
  return entry.section === "Work Unit" && !maskComments(entry.bytes).split("\n").some((line) => {
    const value = readEntryField(line, "WU_Target");
    return value !== undefined && validEntryFieldValue("WU_Target", value);
  });
}

function namedMalformedEntry(entry: MalformedListEntry): { id?: string; section: string; title: string; reason: string } {
  return { ...(entry.id === undefined ? {} : { id: entry.id }), section: entry.section, title: entry.title, reason: entry.reason };
}

function inboundFigures(list: ResolvedEntryList, rows: InboxRow[], malformed: readonly MalformedListEntry[], context: InboxContext) {
  if (list.kind !== "work-item/inbound") return {};
  // an entry set aside is still unsettled, so it counts and ages with the readable ones
  const pending = inboundPendingFigures([...rows, ...malformed.map(setAsidePending)], context.now());
  const backlog = list.primary?.placement?.kind === "backlog";
  return { pending, ...(backlog && pending.count ? { retriage: { text: `Re-triage ${list.selector}: ${pending.count} inbound entries, oldest ${pending.oldestDate ?? "unknown date"}.` } } : {}) };
}

function refused(list: string, refusal: InboxRefusal): InboxResult {
  return { schemaVersion: 1, mode: "inbox", state: "refused", list, code: refusal.code, reason: refusal.condition, remedy: refusal.remedy,
    ...(refusal.provenance === undefined ? {} : { provenance: refusal.provenance }) };
}
