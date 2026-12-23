/** a new text for an entry, under the heading and the fields it keeps */
import { maskComments, splitEntryList } from "../store/concurrency/entries.js";
import { ENTRY_CONFIGS, type EntryKind } from "../store/kinds/entry-configs.js";
import { joinEntryText, splitEntryText } from "../store/kinds/entry-fields.js";
import { openCommentAt } from "./entry-text.js";
import { failure } from "./refusals.js";
import type { InboxOutcome, InboxRow } from "./types.js";

/** put a new text in place of everything below an entry's fields. its heading, its fields and the list it came from keep
 * their bytes.
 * @param entry - the entry
 * @param given - the text. blank lines around it are dropped, and its line ends become the entry's.
 * @param kind - the grammar of the entry's list
 * @returns the entry's new bytes, or `invalid-text` for a text that is empty or that the list would read as more than text
 */
export function withEntryText({ id, raw }: Pick<InboxRow, "id" | "raw">, given: string, kind: EntryKind): InboxOutcome<string> {
  const newline = raw.includes("\r\n") ? "\r\n" : "\n", { head } = splitEntryText(raw);
  const text = given.replace(/\r?\n/gu, newline).replace(/^(?:[ \t]*\r?\n)+/u, "").trimEnd();
  if (openCommentAt(text) !== null) return failure("invalid-text", `The new text of entry ${id} opens a comment and never closes it, which would hide what follows it.`,
    "Close the comment with `-->`, or take it out, then retry.");
  if (maskComments(text).trim() === "") return failure("invalid-text", `The new text of entry ${id} is empty.`, "Give the text that is to stand below its fields, then retry.");
  if (readsAsText(head, text, kind)) return { status: "ok", result: joinEntryText(head, text) };
  // a line that is at fault only together with others is not found by itself
  const line = text.split(newline).find(each => each.trim() !== "" && !readsAsText(head, `.${newline}${each}`, kind));
  return failure("invalid-text", line === undefined ? `The new text of entry ${id} would not read as text alone.` : `The new text of entry ${id} has a line that would not read as its text: ${line.trim()}`,
    "Reword or indent it. A `##` or `###` heading, a `---` line, a line that holds only a field, and a comment that ends the text each mean something else to the list.");
}

/** whether an entry with this text reads back as one entry with the same heading and fields and just this text */
function readsAsText(head: string, text: string, kind: EntryKind): boolean {
  const raw = joinEntryText(head, text), split = splitEntryText(raw), config = ENTRY_CONFIGS[kind];
  const entries = splitEntryList(`## ${config.sections[0]}\n\n${raw}\n`, config).parts.filter(part => part.kind === "entry");
  return split.head === head && split.text === text && entries.length === 1 && entries[0]?.bytes === raw;
}
