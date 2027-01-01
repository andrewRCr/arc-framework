/** the merge of two changed copies of a list whose headings are its items: what an item says and where it stands merge apart,
 * so that a move in one copy and an edit in the other both hold */
import type { TextConflictRecord } from "../conflict.js";
import { BLANK_END, outcomeBlocks, type OutcomeListConfig } from "./entries.js";
import { entryIdProblem } from "./entry-ids.js";
import { orderItems, unmovedItems } from "./item-order.js";
import { withoutHeading } from "./last-list.js";
import { mergeLineText, type MergeTextInput, type MergeTextResult } from "./line-merge.js";
import { entryConflict, mapConflicts, textConflict } from "./merge-conflicts.js";
import { chooseConfirmation } from "./order-confirmation.js";
import { LAST, OUTCOMES, readOutcomeDocument, TOP, type HeldItem, type OutcomeDocument, type PlacedItem } from "./outcome-document.js";
import { threeWay, type Copies } from "./three-way.js";

/** the documents of one merge */
type Sides = Copies<OutcomeDocument>;
/** what the merge makes of an item: its text, and the place it ends up in */
interface ChosenItem extends PlacedItem { readonly bytes: string }

/** merge two changed copies of an outcome list, keeping the current side's version of an item or a line they clash over
 * @param input - the base and the two copies
 * @param config - the list's grammar
 * @returns the merged document, its last list last, and the clashes. which copy is called current decides nothing but the
 *   version of a clash that the document shows. when one copy alone differs from the base, the document is that copy.
 * @throws when an item of the base or of a copy has no ID, or two of one kind share one
 */
export function mergeOutcomeText(input: MergeTextInput, config: OutcomeListConfig): MergeTextResult {
  const sides = { base: readOutcomeDocument(input.base, config), current: readOutcomeDocument(input.current, config), incoming: readOutcomeDocument(input.incoming, config) };
  const changed = threeWay(sides.base.content, sides.current.content, sides.incoming.content);
  if (changed !== undefined) return { content: changed, conflicts: [] };
  const conflicts: TextConflictRecord[] = [], chosen = chooseItems(sides, input, conflicts), arranged = arrange(sides, chosen);
  const top = mergeTopText(input, sides, config, chosen), last = mergeLastText(input, sides, config, arranged.order.at(-1) !== LAST);
  conflicts.push(...top.conflicts, ...last.conflicts);
  const texts = new Map([...chosen].map(([key, { bytes }]) => [key, bytes]));
  texts.set(TOP, top.content);
  if (last.content !== undefined) texts.set(LAST, last.content);
  const content = joinBlocks(arranged, texts, chosen, sides);
  if (entryIdProblem(content, config) === undefined) return { content, conflicts };
  const { base, current, incoming } = input;
  return { content: current, conflicts: [], wholeRecord: { base, current, incoming } };
}

/** choose each item's text and place. a removal wins over a move alone and gives way to an edit. */
function chooseItems({ base, current, incoming }: Sides, input: MergeTextInput, conflicts: TextConflictRecord[]): Map<string, ChosenItem> {
  const chosen = new Map<string, ChosenItem>();
  for (const key of new Set([...base.items.keys(), ...current.items.keys(), ...incoming.items.keys()])) {
    const original = base.items.get(key), left = current.items.get(key), right = incoming.items.get(key);
    const apart = !sameText(left, right) && !sameText(left, original) && !sameText(right, original);
    const item = apart ? left ?? right : sameText(left, original) ? right : left;
    if (item === undefined) continue;
    if (apart && left !== undefined && right !== undefined) conflicts.push(entryConflict(input, item.entry.id ?? "", original?.entry, left.entry, right.entry));
    chosen.set(key, { bytes: item.entry.bytes, place: choosePlace(original, left, right) ?? item.place });
  }
  return withOutcomes(chosen, [current, incoming]);
}

/** bring back whole each outcome that one copy took out and an entry ends up under */
function withOutcomes(chosen: ReadonlyMap<string, ChosenItem>, copies: readonly OutcomeDocument[]): Map<string, ChosenItem> {
  const all = new Map(chosen);
  for (const { place } of chosen.values()) {
    const outcome = all.has(place) ? undefined : copies.map(({ items }) => items.get(place)).find(item => item !== undefined);
    if (outcome !== undefined) all.set(place, { bytes: outcome.entry.bytes, place: OUTCOMES });
  }
  return all;
}

function sameText(one: HeldItem | undefined, other: HeldItem | undefined): boolean { return one?.entry.bytes === other?.entry.bytes; }

/** choose the place that the copy which moved an item gave it. when both moved it apart, an outcome goes before none, the
 * space above the first outcome before the last list, and of two outcomes the one with the smaller ID is taken. */
function choosePlace(original: HeldItem | undefined, left: HeldItem | undefined, right: HeldItem | undefined): string | undefined {
  if (left === undefined || right === undefined) return (left ?? right)?.place;
  const rank = (place: string) => place === TOP ? 1 : place === LAST ? 2 : 0;
  return threeWay(original?.place, left.place, right.place)
    ?? [left.place, right.place].sort((one, other) => rank(one) - rank(other) || (one < other ? -1 : 1))[0];
}

/** the blocks of the merged document in order, and those that all three documents have and neither copy moved */
interface Arrangement { readonly order: readonly string[]; readonly settled: ReadonlySet<string> }

/** put every block in its place: the outcomes in their one order, each with the entries that end up under it */
function arrange({ base, current, incoming }: Sides, chosen: ReadonlyMap<string, ChosenItem>): Arrangement {
  const settled = new Set([TOP, OUTCOMES, ...[base, current, incoming].every(({ texts }) => texts.has(LAST)) ? [LAST] : []]);
  const group = (place: string): string[] => {
    const held = (items: ReadonlyMap<string, { readonly place: string }>) => [...items].flatMap(([key, item]) => item.place === place ? [key] : []);
    const before = held(base.items), ours = held(current.items), theirs = held(incoming.items), unmoved = new Set(unmovedItems(before, theirs));
    for (const key of unmovedItems(before, ours)) if (unmoved.has(key)) settled.add(key);
    return orderItems({ base: before, current: ours, incoming: theirs, kept: new Set(held(chosen)) });
  };
  const order = [TOP, ...group(TOP), ...group(OUTCOMES).flatMap(outcome => [outcome, ...group(outcome)]), LAST, ...group(LAST)];
  return { order, settled };
}

/** merge the text above the first item. the line that says when the order was confirmed is out of it meanwhile, and what it
 * then reads follows from the order that the merge makes. */
function mergeTopText(input: MergeTextInput, sides: Sides, config: OutcomeListConfig, chosen: ReadonlyMap<string, ChosenItem>): MergeTextResult {
  const { confirmation } = config;
  const topOf = ({ texts }: OutcomeDocument) => texts.get(TOP) ?? "";
  const lines = { base: confirmation.take(topOf(sides.base)), current: confirmation.take(topOf(sides.current)), incoming: confirmation.take(topOf(sides.incoming)) };
  const { content, conflicts } = mergeTexts(input, sides, { config, place: TOP }, { base: lines.base.rest, current: lines.current.rest, incoming: lines.incoming.rest });
  const { at, rest } = lines.base, isAtEnd = at === lineCount(rest), taken = lineCount(topOf(sides.base)) - lineCount(rest);
  return { content: confirmation.put(content, chooseConfirmation(sides, lines, chosen), lines, lineEnd(sides)),
    conflicts: mapConflicts(conflicts, line => line < at || isAtEnd ? line : line + taken) };
}

/** which of the two texts around the items one is, and the list's grammar */
interface TextPlace { readonly config: OutcomeListConfig; readonly place: typeof TOP | typeof LAST }

/** merge one text of the documents by lines, as every list merges the text around its entries. where that would cut a comment
 * open, whichever version of a clash is taken, the whole text is one clash instead: an item below an open comment is hidden
 * from every reader, and a heading let out of one is an item that nobody wrote. */
function mergeTexts(input: MergeTextInput, sides: Sides, at: TextPlace, { base, current, incoming }: Copies<string>): MergeTextResult {
  // a document with no line end takes the others', or its stand-in text would differ from theirs by the line end alone
  const written = (text: string, { newline = lineEnd(sides) }: OutcomeDocument) => text === "" ? "" : `${text}${newline}`;
  const texts = { ...input, base: written(base, sides.base), current: written(current, sides.current), incoming: written(incoming, sides.incoming) };
  const merged = mergeLines(texts, sides), other = merged.conflicts.length === 0 ? merged : mergeLines({ ...texts, current: texts.incoming, incoming: texts.current }, sides);
  const isCut = [merged, other].some(({ content }) => !isWhole(content, at)) && isWhole(current, at) && isWhole(incoming, at);
  return isCut ? { content: current, conflicts: [textConflict(texts)] } : merged;
}

/** tell whether a text around the items leaves an item below it to be read, and shows no heading but the last list's own */
function isWhole(text: string, { config, place }: TextPlace): boolean {
  const kinds = outcomeBlocks(`${text}\n\n### Below`, config).map(({ kind }) => kind);
  return kinds.join(" ") === (place === LAST ? "top last-list entry" : "top entry");
}

/** merge a text by lines, except that blank lines never clash: one stands where both copies left nothing else. the result has
 * no blank line at its end. */
function mergeLines(texts: MergeTextInput, sides: Sides): MergeTextResult {
  const isBlank = (conflict: TextConflictRecord) => `${conflict.current.content}${conflict.incoming.content}`.trim() === "";
  let { content, conflicts } = mergeLineText(texts);
  if (conflicts.some(isBlank)) {
    const blank = lineEnd(sides).slice(0, -1);
    ({ content, conflicts } = mergeLineText({ ...texts, conflictMarkers: { length: 0,
      render: drawn => [...drawn.current.lines, ...drawn.incoming.lines].join("").trim() === "" ? [blank] : drawn.current.lines } }));
  }
  return { content: `${content}${content.endsWith("\n") ? "" : "\n"}`.replace(BLANK_END, ""), conflicts: conflicts.filter(conflict => !isBlank(conflict)) };
}

/** merge the last list's own text. its heading stays when that text, an entry or a clash over the text needs it, and goes or
 * comes as one copy changed it otherwise. */
function mergeLastText(input: MergeTextInput, sides: Sides, config: OutcomeListConfig, hasEntries: boolean): { content: string | undefined; conflicts: TextConflictRecord[] } {
  const has = ({ texts }: OutcomeDocument) => texts.has(LAST), textOf = ({ texts }: OutcomeDocument) => texts.get(LAST) ?? `## ${config.lastList}`;
  if (![sides.base, sides.current, sides.incoming].some(has)) return { content: undefined, conflicts: [] };
  // a document without the list stands in with the bare heading, so that only what is written below it can clash
  const { content, conflicts } = mergeTexts(input, sides, { config, place: LAST }, { base: textOf(sides.base), current: textOf(sides.current), incoming: textOf(sides.incoming) });
  const stays = hasEntries || conflicts.length > 0 || withoutHeading(content, config.lastList) !== "" || threeWay(has(sides.base), has(sides.current), has(sides.incoming));
  return { content: stays ? content : undefined, conflicts: inLastList(conflicts, input.base, config) };
}

/** place the clashes over the last list's text by the lines of the base as it was stored, whose last list may stand anywhere
 * in it, or at its end when it has none */
function inLastList(conflicts: TextConflictRecord[], base: string, config: OutcomeListConfig): TextConflictRecord[] {
  const list = outcomeBlocks(base, config).find(({ kind }) => kind === "last-list");
  if (list === undefined) {
    const end = lineCount(base);
    return conflicts.map(conflict => "baseVersion" in conflict ? { ...conflict, base: "", location: { kind: "hunk", start: end, end } } : conflict);
  }
  const first = lineCount(base.slice(0, list.start)), lines = lineCount(base.slice(list.start, list.end));
  return mapConflicts(conflicts, line => first + Math.min(line, lines));
}

function lineCount(text: string): number { return text === "" ? 0 : text.replace(/\n$/u, "").split("\n").length; }

/** write the blocks one after the other. between two that neither copy moved, the blank lines are those of the copy that
 * changed them. one blank line stands everywhere else, so on each side of an item that moved, was added or came back, and
 * of an outcome's whole group when the outcome did. */
function joinBlocks({ order, settled }: Arrangement, texts: ReadonlyMap<string, string>, chosen: ReadonlyMap<string, ChosenItem>, sides: Sides): string {
  const { base, current, incoming } = sides, newline = lineEnd(sides), blocks = order.filter(key => texts.has(key));
  const isUnmoved = (key: string, next: string): boolean => {
    const place = chosen.get(key)?.place ?? key;
    return settled.has(key) && settled.has(next) && (settled.has(place) || chosen.get(next)?.place === place);
  };
  let content = "";
  for (const [index, key] of blocks.entries()) {
    const text = texts.get(key) ?? "", next = blocks[index + 1];
    content += text;
    if (next === undefined) return content + (threeWay(base.end, current.end, incoming.end) ?? newline);
    const gap = isUnmoved(key, next) ? threeWay(base.gaps.get(key), current.gaps.get(key), incoming.gaps.get(key)) : undefined;
    // only a text above the first item that says nothing goes without a line end
    content += gap !== undefined && (text === "" || gap.includes("\n")) ? gap : text === "" ? "" : `${newline}${newline}`;
  }
  return content;
}

/** choose the line end for what the merge writes itself */
function lineEnd({ base, current, incoming }: Sides): "\n" | "\r\n" {
  return threeWay(base.newline, current.newline ?? base.newline, incoming.newline ?? base.newline)
    ?? ([current.newline, incoming.newline].includes("\r\n") ? "\r\n" : "\n");
}
