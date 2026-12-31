/** Restore malformed entries from the selected base while retaining independent raw edits. */
import { BLANK_END, outcomeBlocks, splitEntryList, type EntryListConfig, type ListEntry, type OutcomeListConfig } from "../concurrency/entries.js";
import { entrySection, retainEntrySections } from "../concurrency/entry-sections.js";
import { entryFrame } from "../concurrency/entry-frame.js";
import { orderEntries } from "../concurrency/entry-order.js";
import { scanMarkers, type MalformedMarkerSpan } from "./marker-scan.js";

interface EntrySpan { start: number; end: number; entry: ListEntry }
/** A malformed raw range and the stable entry identity whose edit it withholds. */
export interface RefusedEntrySpan { start: number; end: number; id: string | undefined; role?: "outcome" | "entry" }

/** Locate an enclosing or immediately following entry using an offset-preserving recognition view. In a list whose headings
 * are its items, controls inside a text around the items belong to no entry, and there is no range to hold back alone. */
export function malformedEntries(content: string, grammar: EntryListConfig, malformed: readonly MalformedMarkerSpan[],
  controls: readonly { start: number; end: number }[], identities: ReadonlyMap<number, string>): RefusedEntrySpan[] | null {
  let view = content;
  for (const control of [...controls].sort((a, b) => b.start - a.start)) {
    view = view.slice(0, control.start) + view.slice(control.start, control.end).replace(/[^\n]/gu, " ") + view.slice(control.end);
  }
  const entries = entrySpans(view, grammar);
  const ranges: RefusedEntrySpan[] = [];
  for (const span of malformed) {
    const id = identities.get(span.start);
    const after = entries.find(entry => entry.start >= span.start);
    const enclosing = entries.find(entry => entry.start <= span.start && entry.start + entry.entry.bytes.length > span.start);
    const target = id === undefined ? enclosing ?? after : entries.find(entry => entry.entry.id === id);
    if (target === undefined || grammar.shape === "outcomes" && enclosing === undefined && isInsideText(view, grammar, span.start)) return null;
    const identity = id ?? target.entry.id;
    const first = identity === undefined ? target : entries.find(entry => entry.entry.id === identity) ?? target;
    const next = entries.find(entry => entry.start > first.start && (span.complete ? entry.start >= span.end
      : identity === undefined || entry.entry.id !== identity));
    const limit = grammar.shape === "outcomes" ? lastListAfter(view, grammar, first.start) : entrySection(view, first.entry.section)?.end;
    const boundary = next === undefined ? undefined : controls.find(control => control.start >= span.end
      && control.end <= next.start && content[control.start] === "<");
    const end = Math.min(boundary?.start ?? next?.start ?? content.length, limit ?? content.length);
    const start = Math.min(span.start, first.start);
    ranges.push({ start, end, id: identity, ...first.entry.item === undefined ? {} : { role: first.entry.item.role } });
  }
  return ranges.sort((a, b) => a.start - b.start).filter((range, index, all) => index === 0 || range.start >= (all[index - 1]?.end ?? 0));
}

/** tell whether a text around an outcome list's items goes on below a point in it, so that the point is not just above the
 * next item */
function isInsideText(view: string, config: OutcomeListConfig, at: number): boolean {
  const block = outcomeBlocks(view, config).find(({ start, end }) => start <= at && at < end);
  return (block?.kind === "top" || block?.kind === "last-list") && view.slice(at, block.end).trim() !== "";
}

/** find where the last list opens below an item, which ends that item's range. its heading is no entry, so no later one says so. */
function lastListAfter(view: string, config: OutcomeListConfig, from: number): number | undefined {
  return outcomeBlocks(view, config).find(({ kind, start }) => kind === "last-list" && start > from)?.start;
}

/** Remove only refused raw ranges, then restore their base entries by section and surviving identity anchors. Null when
 * that would file other entries of an outcome list under an outcome they do not stand below. */
export function restoreMalformedEntries(content: string, base: string, grammar: EntryListConfig, ranges: readonly RefusedEntrySpan[], markerLength: number): string | null {
  if (grammar.shape === "outcomes") return restoreInPlace(content, base, grammar, ranges);
  let result = content;
  for (const range of [...ranges].reverse()) result = result.slice(0, range.start) + result.slice(range.end);
  const original = entrySpans(base, grammar).map(span => span.entry);
  const restore = original.filter(entry => entry.id !== undefined && ranges.some(range => range.id === entry.id));
  if (restore.length === 0) return result;
  const frame = entryFrame(base, grammar);
  result = retainEntrySections(result, new Map(restore.map(entry => [entry.id ?? "", entry])), [frame]);
  for (const entry of restore) result = insertBaseEntry(result, original, entry, grammar, markerLength);
  return result;
}

/** give each held-back item of an outcome list its base text where it stands in the file. the order is then the one the
 * person sees, and an outcome keeps the entries below it. a new entry, which the base lacks, is left out. null for a new
 * outcome, and for an item that was the other kind, since the entries below it would change their outcome. */
function restoreInPlace(content: string, base: string, config: OutcomeListConfig, ranges: readonly RefusedEntrySpan[]): string | null {
  const originals = new Map(entrySpans(base, config).flatMap(({ entry }) => entry.id === undefined ? [] : [[entry.id, entry] as const]));
  let result = "", cursor = 0;
  for (const { start, end, id, role } of ranges) {
    const entry = id === undefined ? undefined : originals.get(id), blank = BLANK_END.exec(content.slice(start, end))?.[0] ?? "";
    if (role !== (entry?.item?.role ?? "entry")) return null;
    result += content.slice(cursor, start) + (entry === undefined ? "" : `${entry.bytes}${blank === "" ? "\n" : blank}`);
    if (id !== undefined) originals.delete(id);
    cursor = end;
  }
  return result + content.slice(cursor);
}

function insertBaseEntry(content: string, base: readonly ListEntry[], entry: ListEntry, grammar: EntryListConfig, markerLength: number): string {
  const incoming = insertionAnchors(content, grammar, markerLength);
  const selected = new Map([...incoming.map(span => span.entry), entry].flatMap(value => value.id === undefined ? [] : [[value.id, value] as const]));
  const order = orderEntries(base, base, incoming.map(span => span.entry), selected, entry.section);
  const position = order.indexOf(entry.id ?? "");
  const next = order.slice(position + 1).map(id => incoming.find(span => span.entry.id === id)).find(span => span !== undefined);
  const previous = order.slice(0, position).reverse().map(id => incoming.find(span => span.entry.id === id)).find(span => span !== undefined);
  const offset = next?.start ?? previous?.end ?? entrySection(content, entry.section)?.body ?? content.length;
  const prefix = content.slice(0, offset);
  const boundary = prefix.endsWith("\n\n") ? "" : prefix.endsWith("\n") ? "\n" : "\n\n";
  return prefix + boundary + entry.bytes + (entry.separator || "\n\n") + content.slice(offset);
}

function insertionAnchors(content: string, grammar: EntryListConfig, markerLength: number): EntrySpan[] {
  const scan = scanMarkers(content, markerLength);
  const masked = [...scan.controls, ...scan.sets.map(set => ({
    start: content.indexOf("\n", set.start) + 1 + set.current.length, end: set.end,
  }))];
  let view = content;
  for (const range of masked.sort((a, b) => b.start - a.start)) {
    view = view.slice(0, range.start) + view.slice(range.start, range.end).replace(/[^\n]/gu, " ") + view.slice(range.end);
  }
  return entrySpans(view, grammar).map(entry => {
    const set = scan.sets.find(set => set.start <= entry.start && entry.start < set.end);
    return set === undefined ? entry : { ...entry, start: set.start, end: Math.max(entry.end, set.end) };
  });
}

function entrySpans(content: string, grammar: EntryListConfig): EntrySpan[] {
  let offset = 0;
  return splitEntryList(content, grammar).parts.flatMap(part => {
    const start = offset;
    offset += part.bytes.length + (part.kind === "entry" ? part.separator.length : 0);
    return part.kind === "entry" ? [{ start, end: offset, entry: part }] : [];
  });
}
