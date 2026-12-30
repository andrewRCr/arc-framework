/** when a person last stood behind a direction document's whole order, as the text above its first item says it */
import { BLANK_END, maskComments, outcomeBlocks, type OutcomeListConfig } from "../concurrency/entries.js";
import { commentsIn, fieldLines, invalidEntryFieldValue, readEntryField, validEntryFieldValue, type FieldLines } from "./entry-fields.js";

const FIELD = "Order confirmed";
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
  const value = line === undefined ? undefined : readEntryField(visible.slice(line.start, line.end), FIELD);
  return value !== undefined && validEntryFieldValue(FIELD, value) ? value : undefined;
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

function lineOf(value: string): string { return `- _${FIELD}:_ \`${value}\``; }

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

function withoutLine(content: string, { start, end }: FieldLines): string {
  const above = content.slice(0, start), below = content.slice(end), comments = commentsIn(content.slice(start, end));
  if (comments !== undefined) return `${above}${comments}${below}`;
  const rest = below.replace(/^\n/u, "");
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
