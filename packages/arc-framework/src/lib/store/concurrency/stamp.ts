/** Stable managed entry IDs drawn only from a caller-provided random source. */
import {
  editLines, entryStructure, fieldInsertion, identityLine, lineIndexAt, rejoinEntryList, splitEntryList, textLines,
  type EntryListConfig, type ListEntry,
} from "./entries.js";

/** Stamp entries missing an identity without rewriting any other bytes.
 * @param content - Document to persist.
 * @param config - Entry grammar and section names.
 * @param random - Independent draws in the half-open interval from zero to one.
 * @returns The document with only missing managed ID lines inserted.
 */
export function stampEntryIds(content: string, config: EntryListConfig, random: () => number): string {
  const split = splitEntryList(content,config);
  const used = new Set(split.parts.flatMap((part) => part.kind === "entry" && part.id !== undefined ? [part.id] : []));
  const parts = split.parts.map((part) => {
    if (part.kind !== "entry" || part.id !== undefined) return part;
    const id = drawId(used,random);
    const bytes = insertEntryId(part,config,id);
    if (bytes === part.bytes) return part;
    used.add(id);
    return {...part,id,bytes};
  });
  return rejoinEntryList({parts});
}

/** insert one entry's managed ID line: in a heading entry's descriptor list after its last managed field, else at the
 * list's end, else as a new list under the heading; in a memory, after its removal trigger
 * @param entry - the entry, which carries no ID
 * @param config - entry grammar
 * @param id - the ID to insert
 * @returns the entry's bytes with the ID line inserted, or unchanged when the entry is malformed and takes no write
 */
export function insertEntryId(entry: ListEntry, config: EntryListConfig, id: string): string {
  const structure = entryStructure(entry.bytes, config.shape);
  if (structure.problem !== undefined) return entry.bytes;
  const line = identityLine(id, config.shape);
  const lines = textLines(entry.bytes);
  if (config.shape === "field-header") return editLines(entry.bytes, new Map(), { before: lineIndexAt(lines, structure.bodyStart), lines: [line] });
  const { before, opens } = fieldInsertion(structure, entry.bytes, { identity: true });
  const next = lines[before]?.text;
  // a paragraph straight after a new list would read as the identity's continuation
  return editLines(entry.bytes, new Map(), { before, lines: opens && next !== undefined && next.trim() !== "" ? [line, ""] : [line] });
}

/** Draw a unique list-local identity using the same primitive as first-persist stamping.
 * @param used - Identities already held in this list.
 * @param random - A random draw in the half-open unit interval.
 * @returns An unused lowercase eight-hex identity.
 */
export function drawId(used: ReadonlySet<string>, random: () => number): string {
  for (let attempt=0;attempt<1024;attempt++) {
    const draw = random();
    if (!Number.isFinite(draw) || draw < 0 || draw >= 1) throw new Error("Random draw must be between zero and one");
    const id = Math.floor(draw*0x100000000).toString(16).padStart(8,"0");
    if (!used.has(id)) return id;
  }
  throw new Error("Random source did not produce a distinct entry ID");
}
