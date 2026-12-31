/** the insertion form of arc route for a direction document: one new outcome or entry, put where the command says */
import { itemFields, maskComments, type ListEntry } from "../store/concurrency/entries.js";
import { insertEntryId } from "../store/concurrency/stamp.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { changeEntryFields, drawEntryId } from "../store/kinds/entry-fields.js";
import { parseEntryList } from "../store/kinds/entry-list.js";
import { entryConflictRefusal } from "./conflicts.js";
import { listRecords, type InboxDecision } from "./decision.js";
import { finishDraft, openDraft, putAt } from "./direction-draft.js";
import type { DirectionName } from "./direction-name.js";
import { workOutPlace, type AskedPlace, type ItemToPlace } from "./direction-place.js";
import { openCommentAt } from "./entry-text.js";
import { rowsInList } from "./listing.js";
import { resolveDirection, type ResolvedDirection } from "./lists.js";
import { listCoordinate, type RoutingCoordinate } from "./receipts.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** a new item's text, the document it goes in, and the place it is to have there, or null for the end */
export interface AddRequest { to: DirectionName; content: string; place: AskedPlace | null }
/** the item as it was added */
export interface AddedItem { entryId: string; destination: RoutingCoordinate }

const seeTemplate = (list: string): string => `\`arc route --template --to ${list}\` prints the shape of each.`;

/** what an add reads and plans. its item is new, so the request names none, but its place is worked out from the document, so
 * the document is among the records it is decided from.
 * @param request - the item and its place
 * @param context - store, identity and random source
 */
export function addDecision({ to, content, place }: AddRequest, context: InboxContext): InboxDecision<never, ResolvedDirection, never, AddedItem> {
  return {
    entries: [], whenLeft: "write-nothing", judge: entry => entry,
    async read() {
      const list = await resolveDirection(to, context);
      return list.status === "refused" ? list : { status: "ok", result: { records: list.result, observed: listRecords(list.result) } };
    },
    async plan(_passed, list) {
      const rows = rowsInList(list);
      if (rows.status === "refused") return rows;
      const draft = openDraft(list), item = readNewItem(content, { list, taken: rows.result.map(({ id }) => id), newline: draft.source.newline ?? "\n" }, context.random ?? Math.random);
      if (item.status === "refused") return item;
      const { id, role, raw } = item.result, conflict = await entryConflictRefusal(list, id, context);
      if (conflict !== null) return conflict;
      const at = workOutPlace(place, { role }, draft.order, list.selector);
      if (at.status === "refused") return at;
      const write = finishDraft(putAt(draft, id, at.result, raw), id);
      return write.status === "refused" ? write : { status: "ok", result: { writes: [write.result], result: { entryId: id, destination: listCoordinate(list) } } };
    },
  };
}

/** read the one item that a text holds, and draw it an ID. one that the text brings belongs to the item it was copied from. */
function readNewItem(content: string, { list, taken, newline }: { list: ResolvedDirection; taken: readonly string[]; newline: string }, random: () => number): InboxOutcome<{ id: string; raw: string } & Pick<ItemToPlace, "role">> {
  const text = content.replace(/\r?\n/gu, newline), parsed = parseEntryList(text, list.kind);
  if (!parsed.success) return failure("invalid-input", parsed.error, `Correct the item, then retry. ${seeTemplate(list.selector)}`);
  const { entries: [item, ...others], parts } = parsed.data;
  if (item === undefined || others.length > 0) return failure("invalid-input", `The text holds ${item === undefined ? "no item" : `${others.length + 1} items`}, and one is added at a time.`,
    `Give one outcome under a \`##\` heading or one entry under a \`###\` heading, then retry. ${seeTemplate(list.selector)}`);
  const around = parts.flatMap(part => part.kind === "entry" ? [] : [part.bytes]), open = [item.bytes, ...around].some(part => openCommentAt(part) !== null);
  if (open) return failure("invalid-text", `The text of ${JSON.stringify(item.title)} opens a comment and never closes it, which would hide what follows it.`, "Close the comment with `-->`, or take it out, then retry.");
  if (around.some(part => maskComments(part).trim() !== "")) return failure("invalid-text", `The text has lines above ${JSON.stringify(item.title)}, which would not be kept.`,
    "Leave them out, or put them under the item's heading, then retry. The options --before, --after and --under give its place.");
  const id = drawEntryId(new Set([...taken, ...item.id === undefined ? [] : [item.id]]), random);
  return { status: "ok", result: { id, role: item.item?.role ?? "entry", raw: withId(item, id, list) } };
}

function withId(item: ListEntry, id: string, { kind }: ResolvedDirection): string {
  const config = ENTRY_CONFIGS[kind];
  return item.id === undefined ? insertEntryId(item, config, id) : changeEntryFields(item.bytes, { Id: id }, itemFields(config));
}
