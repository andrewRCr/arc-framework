/** the one place of an outcome list's last list: at the end of what is written, wherever its heading was typed */
import { BLANK_END, maskComments, outcomeBlocks, type OutcomeListConfig } from "./entries.js";

const OPEN_COMMENT = /<!--(?![\s\S]*?-->)/u;

/** put an outcome list's last list at its end. a second list under the same heading joins the first: its heading goes, and
 * its text and its entries follow the first one's.
 * @param content - the document's text
 * @param config - its grammar
 * @returns the document with one blank line between any two of its items, headings and texts, and one line end at its end.
 *   it is the same text when the one last list already stands last, when there is none, and when a comment is never closed,
 *   since anything put below that comment would be hidden.
 */
export function withLastListLast(content: string, config: OutcomeListConfig): string {
  const blocks = outcomeBlocks(content, config), first = blocks.findIndex(({ kind }) => kind === "last-list");
  if (first < 0 || blocks.slice(first + 1).every(({ kind }) => kind === "entry") || OPEN_COMMENT.test(content)) return content;
  const before: string[] = [], heads: string[] = [], entries: string[] = [];
  let inLast = false;
  for (const { kind, start, end } of blocks) {
    const text = content.slice(start, end).replace(BLANK_END, "");
    if (kind === "last-list" || kind === "outcome") inLast = kind === "last-list";
    if (kind === "last-list") heads.push(heads.length === 0 ? text : withoutHeading(text, config.lastList));
    else (inLast ? entries : before).push(text);
  }
  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  return [...before, ...heads, ...entries].filter(text => text !== "").join(`${newline}${newline}`) + newline;
}

/** drop a heading's marks and name, keeping any comment beside them and everything below
 * @param text - a text that starts with the heading
 * @param name - the heading's name
 * @returns the rest, from its first line that is not blank
 */
export function withoutHeading(text: string, name: string): string {
  const at = maskComments(text).indexOf(name);
  return `${text.slice("##".length, at)}${text.slice(at + name.length)}`.replace(/^[ \t]+/u, "").replace(/^(?:[ \t]*\r?\n)+/u, "");
}
