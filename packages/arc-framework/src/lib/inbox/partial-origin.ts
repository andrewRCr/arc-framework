/** resolve version-bound or pre-flip digest-bound partial captures exactly once */
import { fillingListWarnings } from "../store/filling-lists.js";
import { writePullNotices } from "../store/pull-consumption.js";
import type { RemovalRecord } from "../store/removal-record.js";
import { listRecords, runDecision } from "./decision.js";
import { withoutEntry } from "./entry-text.js";
import type { QueueReference } from "./queue-ranks.js";
import { resolveEntryList } from "./lists.js";
import { rowsInList } from "./listing.js";
import { findNamedEntry } from "./named-entry.js";
import { leaveHiding, removalRecord } from "./removal.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";
import { entryConflictRefusal } from "./conflicts.js";
import { maskComments } from "../store/concurrency/entries.js";
import { matchInboxEntryTitle } from "../store/kinds/entry-fields.js";
/** what became of a closing Errand's entry, with its version now when it stays */
export type EntryRemoval = { disposition: "removed"; entry: QueueReference } | { disposition: "retained" | "absent"; foundVersion?: string };
/** remove the entry a closing partial Errand worked on, using its original source basis and retaining unmatched legacy
 * captures. the removal is recorded as done, by that Errand.
 * @param binding - the Errand's name and its exact authority origin; legacy digest comes from the selected marker
 * @param context - current identity and store
 * @returns exact settlement disposition
 */
export async function removePartialOrigin(binding: { errand: string; originEntry: string | null; originEntryVersion?: string; originEntrySourceDigest?: string }, context: InboxContext, legacyDigest?: (content: string, title: string, expectedDigest?: string) => string): Promise<InboxOutcome<EntryRemoval>> {
  if (binding.originEntry === null) return { status: "ok", result: { disposition: "absent" } };
  const qualified = /^(personal|project):([0-9a-f]{8})$/u.exec(binding.originEntry);
  if (qualified !== null && binding.originEntryVersion !== undefined) return removeFinishedEntry({ inbox: qualified[1] === "project" ? "project" : "personal", id: qualified[2] ?? "", expectedVersion: binding.originEntryVersion }, binding.errand, context);
  const inbox = await resolveEntryList("personal", context);
  if (inbox.status === "refused") return inbox;
  const rows = rowsInList(inbox.result);
  if (rows.status === "refused") return rows;
  const candidates = legacyOriginCandidates(rows.result, binding.originEntry);
  const row = candidates.length === 1 ? candidates[0] : undefined;
  const conflict = await entryConflictRefusal(inbox.result, row?.id, context);
  if (conflict !== null) return conflict;
  if (candidates.length > 1) return { status: "ok", result: { disposition: "retained" } };
  if (row === undefined) return { status: "ok", result: { disposition: "absent" } };
  let matches = false;
  try { matches = legacyDigest?.(inbox.result.saved?.content ?? "", binding.originEntry, binding.originEntrySourceDigest) === binding.originEntrySourceDigest; } catch { /* an unresolvable legacy binding retains its capture */ }
  return matches ? removeFinishedEntry({ inbox: "personal", id: row.id, expectedVersion: row.version }, binding.errand, context)
    : { status: "ok", result: { disposition: "retained", foundVersion: row.version } };
}

/** take a finished entry out of its inbox while it is as the Errand saw it. one that changed or
 * hides others stays, and one that has gone is no failure: where it went holds up no close, so no receipt is read. */
async function removeFinishedEntry(entry: QueueReference & { expectedVersion: string }, errand: string, context: InboxContext): Promise<InboxOutcome<EntryRemoval>> {
  const settled = await runDecision({
    entries: [{ list: entry.inbox, id: entry.id, expectedVersion: entry.expectedVersion }], whenLeft: "write-nothing",
    async read() {
      const list = await resolveEntryList(entry.inbox, context);
      return list.status === "refused" ? list : { status: "ok", result: { records: list.result, observed: listRecords(list.result) } };
    },
    async judge(named, list) {
      const found = await findNamedEntry(named, list, context, () => Promise.resolve({ status: "ok", result: [] }));
      return found.status === "refused" ? found : leaveHiding(list, found.result) ?? found;
    },
    plan: ([row], list) => {
      if (row === undefined) throw new Error("a removal is planned only for an entry that passed");
      return { status: "ok", result: { result: removalRecord(list, row, { kind: "done", reason: errand }, context.identity),
        writes: [{ action: "put", reference: list.reference, expected: list.saved?.version ?? null, content: withoutEntry(list.saved?.content ?? "", list.kind, row.id) }] } };
    },
  }, { store: context.store, provenance: (removal: RemovalRecord) => ({ verb: "errand-close", lifecycleAction: "close", removals: [removal] }) });
  if (settled.status === "refused") return settled;
  const { left: [left], written } = settled.result;
  if (left === undefined) {
    writePullNotices(fillingListWarnings(written?.batch).map(({ reason }) => reason), context.writeNotice);
    return { status: "ok", result: { disposition: "removed", entry: { inbox: entry.inbox, id: entry.id } } };
  }
  const { code, foundVersion } = left.refusal;
  if (code === "entry-gone") return { status: "ok", result: { disposition: "absent" } };
  return code === "changed-entry" || code === "invalid-text" ? { status: "ok", result: { disposition: "retained", foundVersion: foundVersion ?? entry.expectedVersion } } : { status: "refused", refusal: left.refusal };
}

/** find the personal entries that an origin recorded by title alone may name
 * @param rows - the personal inbox's entries
 * @param title - the recorded title
 * @returns every entry with that title, under either reading of its heading
 */
export function legacyOriginCandidates(rows: readonly InboxRow[], title: string): InboxRow[] {
  return rows.filter(entry => entry.title === title
    || matchInboxEntryTitle(maskComments(entry.raw).split("\n")[0] ?? "") === title.trim());
}
