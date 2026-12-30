/** Restore missing entry identities and deterministically replace editor-created duplicates. */
import { CANONICAL_DIGEST_PREFIX, canonicalize, digestBytes } from "../../kernel/canonical/canonical-json.js";
import type { RecordReference } from "../identity.js";
import { ENTRY_ID_FIELD, maskComments, rejoinEntryList, splitEntryList, type EntryListConfig, type ListEntry } from "../concurrency/entries.js";
import { drawId } from "../concurrency/stamp.js";
import { restoreEntryIds } from "./taken-in.js";

/** Draw a repeatable stream from the exact reference, base, and edited content. */
export function createEntryIdStream(reference: RecordReference, base: string, content: string): () => number {
  const seed = digestBytes(Buffer.from(JSON.stringify([canonicalize(reference), base, content]), "utf8"));
  let counter = 0;
  return () => {
    const block = digestBytes(Buffer.from(JSON.stringify([seed, counter++]), "utf8"));
    return Number.parseInt(block.slice(CANONICAL_DIGEST_PREFIX.length, CANONICAL_DIGEST_PREFIX.length + 8), 16) / 0x1_0000_0000;
  };
}

/** Repair duplicates before matching missing IDs, retaining the stream for first-persist stamping. in a list whose headings
 * are its items, one that changed kind since the base takes a new ID in between, since it is another item now. */
export function restoreWriteBackIds(input: {
  reference: RecordReference; base: string; content: string; grammar: EntryListConfig;
}): { content: string; random: () => number } {
  const random = createEntryIdStream(input.reference, input.base, input.content);
  const split = splitEntryList(input.content, input.grammar);
  const used = new Set(split.parts.flatMap(part => part.kind === "entry" && part.id !== undefined ? [part.id] : []));
  const renewed = (part: ListEntry): ListEntry => {
    const id = drawId(used, random);
    used.add(id);
    return { ...part, id, bytes: replaceId(part, id) };
  };
  const seen = new Set<string>();
  const distinct = split.parts.map(part => {
    if (part.kind !== "entry" || part.id === undefined) return part;
    if (seen.has(part.id)) return renewed(part);
    seen.add(part.id);
    return part;
  });
  const changedKind = kindChanges(input.base, input.grammar);
  const parts = distinct.map(part => part.kind === "entry" && changedKind(part) ? renewed(part) : part);
  const content = restoreEntryIds(rejoinEntryList({ parts }), input.base, input.grammar);
  return { content, random };
}

/** tell the items that hold an ID which the base gives to an outcome where they are entries, or to an entry where they are
 * outcomes. a list whose entries stand in sections has one kind of item, and none that changed. */
function kindChanges(base: string, grammar: EntryListConfig): (entry: ListEntry) => boolean {
  if (grammar.shape !== "outcomes") return () => false;
  const kinds = new Map<string, Set<string | undefined>>();
  for (const part of splitEntryList(base, grammar).parts) {
    if (part.kind === "entry" && part.id !== undefined) kinds.set(part.id, new Set([...kinds.get(part.id) ?? [], part.item?.role]));
  }
  return ({ id, item }) => id !== undefined && kinds.get(id)?.has(item?.role) === false;
}

function replaceId(entry: ListEntry, id: string): string {
  const match = ENTRY_ID_FIELD.exec(maskComments(entry.bytes));
  if (match === null) throw new Error("The entry's managed ID has no visible field");
  const offset = match.index + match[0].indexOf("`") + 1;
  return entry.bytes.slice(0, offset) + id + entry.bytes.slice(offset + 8);
}
