/** when a person last stood behind a direction document's whole order, as the text above its first item says it */
import { BLANK_END, maskComments, outcomeBlocks, type ConfirmationLine, type OutcomeListConfig, type TakenConfirmation } from "../concurrency/entries.js";
import { relocateTextOffsets } from "../concurrency/line-merge.js";
import { itemPlaces } from "../concurrency/outcome-document.js";
import { threeWay, type Copies } from "../concurrency/three-way.js";
import { commentsIn, fieldLines, invalidEntryFieldValue, readEntryField, validEntryFieldValue, type FieldLines } from "./entry-fields.js";

const FIELD = "Order confirmed", UNCONFIRMED = "unconfirmed";
/** the line with its value in backticks and nothing else, comments aside */
const LONE_VALUE = new RegExp(`^- _${FIELD}:_\\s*\`[^\`]*\`\\s*$`, "u");

/** read when the order was last confirmed
 * @param content - the document's text
 * @param config - its grammar
 * @returns a date as YYYY-MM-DD, `unconfirmed`, or undefined for never, which is also what any other value and a line
 *   anywhere but above the first item say
 */
export function readOrderConfirmed(content: string, config: OutcomeListConfig): string | undefined {
  const visible = maskComments(content), line = confirmedLines(visible, config).find(({ written }) => written !== "");
  return line === undefined ? undefined : readOrderValue(visible.slice(line.start, line.end));
}

/** read a date or `unconfirmed` from the line, and nothing from one that says anything else */
function readOrderValue(line: string): string | undefined {
  const value = readEntryField(line, FIELD);
  return value !== undefined && validEntryFieldValue(FIELD, value) ? value : undefined;
}

/** report the first written value that would be refused when saving this document */
export function orderConfirmationProblem(content: string, config: OutcomeListConfig): string | undefined {
  const visible = maskComments(content);
  const invalid = confirmedLines(visible, config).find(({ start, end, written }) =>
    written !== "" && readOrderValue(visible.slice(start, end)) === undefined);
  return invalid === undefined ? undefined : `The text above the first item: ${invalidEntryFieldValue(FIELD, invalid.written)}`;
}

/** set when the order was last confirmed, or take that out, leaving every other byte as it was
 * @param content - the document's text
 * @param value - a date as YYYY-MM-DD, `unconfirmed`, or undefined to take the line out
 * @param config - the document's grammar
 * @returns the document. the value goes over the one that the first line with the label has, and any further line with it
 *   goes. a new line is set apart at the end of the text above the first item, and one that is taken out leaves with the
 *   blank line that set it apart. a comment beside it stays.
 */
export function writeOrderConfirmed(content: string, value: string | undefined, config: OutcomeListConfig): string {
  if (value !== undefined && !validEntryFieldValue(FIELD, value)) throw new Error(invalidEntryFieldValue(FIELD, value));
  const held = confirmedLines(maskComments(content), config);
  if (held.length === 0) return value === undefined ? content : withLine(content, topEnd(content, config), lineOf(value));
  return held.reduceRight((text, lines, index) => value !== undefined && index === 0 ? overLine(text, lines, value) : withoutLine(text, lines), content);
}

/** set the day on a file whose edit added, moved or removed an item, since the whole order was in front of the person who
 * saved it
 * @param content - the file's text, with the IDs that its edit took out back in it. an item without one is a new item.
 * @param before - the text that the file came from, or an empty one for a first document
 * @param today - the machine's local date as YYYY-MM-DD
 * @param config - the document's grammar
 * @returns the text with that day on the line. it is unchanged when no item was added, moved or removed, when it holds no
 *   item. an open question is kept or restored unless the person supplied a date.
 */
export function confirmEditedOrder(content: string, before: string, today: string, config: OutcomeListConfig): string {
  const confirmed = readOrderConfirmed(content, config);
  if (confirmed === UNCONFIRMED) return content;
  if (readOrderConfirmed(before, config) === UNCONFIRMED) {
    return confirmed === undefined ? writeOrderConfirmed(content, UNCONFIRMED, config) : content;
  }
  const order = itemPlaces(content, config);
  if (order.length === 0) return content;
  const isChanged = order.includes(undefined) || order.join("\n") !== itemPlaces(before, config).join("\n");
  return isChanged ? writeOrderConfirmed(content, today, config) : content;
}

/** how a merge takes the line out and puts it back, for a list's grammar to bring along */
export const ORDER_CONFIRMED_LINE: ConfirmationLine = { take: takeLine, put: putLine };

function takeLine(text: string): TakenConfirmation {
  const lines = fieldLines(maskComments(text), [FIELD]), held = lines.find(({ written }) => written !== "") ?? lines[0];
  if (held === undefined) return { rest: text, value: undefined, written: "", comments: "", line: "", at: 0, above: "", below: "" };
  // of several lines the first that says something counts, as it does to the reader
  const other = lines.filter(line => line !== held).at(-1);
  if (other !== undefined) return takeLine(withoutLine(text, other));
  const { start, end, written } = held, line = text.slice(start, end).replace(/\r$/u, ""), head = text.slice(0, start), tail = text.slice(start + line.length);
  const above = BLANK_END.exec(head)?.[0] ?? "", lead = head.slice(0, head.length - above.length), comments = commentsIn(line) ?? "";
  const taken = { value: readOrderValue(maskComments(line)), written, at: lead === "" ? 0 : lead.split("\n").length, above };
  // a comment that goes on below the line stays whole in the text
  if (comments !== "" && !comments.endsWith("-->")) return { ...taken, rest: withoutLine(text, held), comments: "", line: labelled(written), below: "" };
  return { ...taken, rest: cutLine(text, held).replace(BLANK_END, ""), comments, line, below: /^(?:[ \t]*\r?\n)*/u.exec(tail)?.[0] ?? "" };
}

function putLine(text: string, chosen: TakenConfirmation | typeof UNCONFIRMED, taken: Copies<TakenConfirmation>, newline: string): string {
  const { base, current, incoming } = taken, written = chosen === UNCONFIRMED ? `\`${UNCONFIRMED}\`` : chosen.written;
  const comments = threeWay(base.comments, current.comments, incoming.comments) ?? [current.comments, incoming.comments].filter(each => each !== "").sort().join(" ");
  const same = threeWay(base.line, current.line, incoming.line), form = [current, incoming, base].find(({ line }) => line === same);
  const line = form?.written === written && form.comments === comments ? form.line : [written === "" ? "" : labelled(written), comments].filter(each => each !== "").join(" ");
  if (line === "") return text;
  const { row: chosenRow, above, below } = choosePlace(text, taken), rows = text.split("\n").map(each => `${each}\n`);
  // inside a comment nobody would read it, so it goes above the one it would land in
  let row = chosenRow;
  while (endsInComment(rows.slice(0, row).join(""))) row--;
  const before = rows.slice(0, row).join("").replace(BLANK_END, ""), after = rows.slice(row).join("").replace(/^(?:[ \t]*\r?\n)+/u, "").replace(BLANK_END, "");
  const gap = (blank: string) => blank.includes("\n") ? blank : `${newline}${newline}`;
  return `${before}${before === "" ? "" : gap(above)}${line}${after === "" ? "" : gap(below)}${after}`;
}

function endsInComment(text: string): boolean { return !maskComments(`${text}x`).endsWith("x"); }

/** where a line goes in a text: above the row with this number, with these blank lines on its sides */
interface LinePlace extends Pick<TakenConfirmation, "above" | "below"> { readonly row: number }

/** choose the place that a copy gave the line: the one that a copy changed, the higher one when both did, and the end of the
 * text when neither copy has the line */
function choosePlace(text: string, { base, current, incoming }: Copies<TakenConfirmation>): LinePlace {
  const placesOf = (sides: readonly TakenConfirmation[]) => sides.filter(({ line }) => line !== "").map(side => placeIn(text, side));
  const places = placesOf([current, incoming]).sort((one, other) => one.row - other.row || (placeName(one) < placeName(other) ? -1 : 1));
  const before = placesOf([base]).map(placeName);
  return places.find(place => !before.includes(placeName(place))) ?? places[0] ?? { row: text.split("\n").length, above: "", below: "" };
}

function placeName({ row, above, below }: LinePlace): string { return JSON.stringify([row, above, below]); }

/** follow the place of a line from the text it was taken out of to that text once merged. a line below all of it stays so. */
function placeIn(text: string, { rest, at, above, below }: TakenConfirmation): LinePlace {
  if (at === rest.split("\n").length) return { row: text.split("\n").length, above, below };
  const from = `${rest}\n`, to = `${text}\n`, start = from.split("\n").slice(0, at).map(row => `${row}\n`).join("").length;
  return { row: to.slice(0, relocateTextOffsets(from, to, [start])[0]).split("\n").length - 1, above, below };
}

function lineOf(value: string): string { return labelled(`\`${value}\``); }
function labelled(written: string): string { return `- _${FIELD}:_ ${written}`; }

function withLine(content: string, end: number, line: string): string {
  const newline = content.includes("\r\n") ? "\r\n" : "\n", above = content.slice(0, end), below = content.slice(end);
  const blank = BLANK_END.exec(above)?.[0] ?? "", text = above.slice(0, above.length - blank.length), lineEnds = below === "" ? 1 : 2;
  const after = blank.split("\n").length > lineEnds ? blank : newline.repeat(lineEnds);
  return `${text}${text === "" ? "" : `${newline}${newline}`}${line}${after}${below}`;
}

function overLine(content: string, { start, end }: FieldLines, value: string): string {
  const source = content.slice(start, end), visible = maskComments(source), above = content.slice(0, start), below = content.slice(end);
  if (LONE_VALUE.test(visible)) return `${above}${source.slice(0, visible.indexOf("`") + 1)}${value}${source.slice(visible.lastIndexOf("`"))}${below}`;
  const comments = commentsIn(source);
  return `${above}${lineOf(value)}${comments === undefined ? source.endsWith("\r") ? "\r" : "" : ` ${comments}`}${below}`;
}

function withoutLine(content: string, line: FieldLines): string {
  const comments = commentsIn(content.slice(line.start, line.end));
  return comments === undefined ? cutLine(content, line) : `${content.slice(0, line.start)}${comments}${content.slice(line.end)}`;
}

/** cut the line out with everything on it, and the blank line that set it apart */
function cutLine(content: string, { start, end }: FieldLines): string {
  const above = content.slice(0, start), rest = content.slice(end).replace(/^\n/u, "");
  // the blank lines on both sides of the line would stand together, or end the document
  if (above !== "" && !/(?:^|\n)[ \t]*\r?\n$/u.test(above)) return `${above}${rest}`;
  return rest === "" ? above.replace(/(\n)[ \t]*\r?\n$/u, "$1") : `${above}${rest.replace(/^[ \t]*\r?\n/u, "")}`;
}

/** find the lines with the label above the first item */
function confirmedLines(visible: string, config: OutcomeListConfig): FieldLines[] {
  return fieldLines(visible.slice(0, topEnd(visible, config)), config.topFields).filter(({ field }) => field === FIELD);
}

/** where the text above the first item ends, which is also above the last list's heading when that stands first */
function topEnd(content: string, config: OutcomeListConfig): number { return outcomeBlocks(content, config)[0]?.end ?? content.length; }
