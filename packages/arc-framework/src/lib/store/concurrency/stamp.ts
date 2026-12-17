/** Stable managed entry IDs drawn only from a caller-provided random source. */
import {
  entryFieldSpans, fieldSpanValue, htmlComments, maskOpaque, rejoinEntryList, splitEntryList, triggerEnd, type EntryFieldSpan,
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
    used.add(id);
    return {...part,id,bytes:insertEntryId(part,config,id)};
  });
  return rejoinEntryList({parts});
}


/** insert one entry's managed ID line in its kind's line form after its last managed field holding a value, outside any
 * comment
 * @param entry - the entry, which carries no ID
 * @param config - entry grammar and managed fields
 * @param id - the ID to insert
 * @returns the entry's bytes with the ID line inserted
 */
export function insertEntryId(entry: ListEntry, config: EntryListConfig, id: string): string {
  const offset = idOffset(entry.bytes, config);
  const before = entry.bytes.slice(0, offset);
  const newline = before.endsWith("\r\n") || (!before.endsWith("\n") && entry.bytes.includes("\r\n")) ? "\r\n" : "\n";
  const idLine = `${config.shape === "heading" ? "- " : ""}_Id:_ \`${id}\``;
  return insertOutsideComment(entry.bytes, offset, [idLine], newline);
}

// the ID follows the kind's last managed field, else the heading or the removal trigger
function idOffset(bytes: string, config: EntryListConfig): number {
  const last = entryFieldSpans(bytes, config.shape).filter((span) => placesId(span, bytes, config)).at(-1);
  if (last !== undefined) return last.end;
  const lines = [...maskOpaque(bytes).matchAll(/[^\n]*(?:\n|$)/gu)].filter((line) => line[0].length > 0);
  const texts = lines.map((line) => line[0]);
  const line = lines[config.shape === "field-header" ? removalTriggerEnd(texts) : headingEnd(texts)];
  if (line === undefined) throw new Error("Entry has no header");
  return line.index + line[0].length;
}

// in a list that declares managed fields, only a managed field holding a value places the ID
function placesId(span: EntryFieldSpan, bytes: string, config: EntryListConfig): boolean {
  if (config.managedFields === undefined) return true;
  if (fieldSpanValue(span) === undefined) return false;
  if (config.managedFields.includes(span.field)) return true;
  // a disposition that opens the body leads the managed group
  const heading = bytes.indexOf("\n");
  return config.shape === "heading" && span.field === "Disposition" && heading >= 0 && maskOpaque(bytes).slice(heading, span.start).trim() === "";
}

function removalTriggerEnd(lines: readonly string[]): number {
  const trigger = lines.findIndex((line) => /^[_*]Remove when:/u.test(line.trim()));
  if (trigger < 0) throw new Error("Field-header entry has no removal trigger");
  return triggerEnd(lines, trigger);
}

function headingEnd(lines: readonly string[]): number {
  let position = 0;
  // an indented line after the ID would continue its value
  while (/^[ \t]+\S/u.test(lines[position + 1] ?? "")) position++;
  return position;
}

/** insert whole lines into an entry at a line boundary, moving the insertion before any comment it would fall inside
 * @param bytes - one entry's text
 * @param offset - where the lines go, at the start of a line or the text's end
 * @param lines - the lines to insert
 * @param newline - the entry's line ending
 * @returns the entry with the lines inserted
 */
export function insertOutsideComment(bytes: string, offset: number, lines: readonly string[], newline: string): string {
  // a comment left open runs to the text's end, so an insertion there would fall inside it
  const comment = htmlComments(bytes).find((candidate) => candidate.start < offset && (offset < candidate.end || !candidate.closed));
  if (comment !== undefined) offset = comment.start;
  const prefix = offset > 0 && bytes[offset-1] !== "\n" ? newline : "";
  const suffix = offset < bytes.length ? newline : "";
  const inserted = prefix+lines.join(newline)+suffix;
  return bytes.slice(0,offset)+inserted+bytes.slice(offset);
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
