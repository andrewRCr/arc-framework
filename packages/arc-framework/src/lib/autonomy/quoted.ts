/** the words a person or a record supplied, shown so that no reader takes them for the text around them */

// a line end, a hidden control or a change of reading direction could put words where the data does not have them
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
// the joiner that holds one emoji together moves nothing
const SHOWN_AS_IS = new Set(["\n", "\t", "\u200d"]);

function longestRunOfBackticks(text: string): number { return Math.max(0, ...[...text.matchAll(/`+/gu)].map(([run]) => run.length)); }

function showHidden(text: string): string {
  return text.replace(HIDDEN, character => SHOWN_AS_IS.has(character) ? character : `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`);
}

/**
 * show a text of any length as a fenced block that nothing in it can close
 * @returns the block, with each hidden character written out, or words that say there is no text
 */
export function quoteBlock(text: string): string {
  const shown = showHidden(text.replace(/\r\n?/gu, "\n")).trimEnd();
  if (shown.trim() === "") return "(no text)";
  const fence = "`".repeat(Math.max(3, longestRunOfBackticks(shown) + 1));
  return `${fence}text\n${shown}\n${fence}`;
}

/** show a short text on one line as a code span that nothing in it can close, with its line ends as spaces */
export function quoteLine(text: string): string {
  const shown = showHidden(text.replace(/\s+/gu, " ")).trim();
  if (shown === "") return "(no text)";
  const mark = "`".repeat(longestRunOfBackticks(shown) + 1), space = mark.length > 1 ? " " : "";
  return `${mark}${space}${shown}${space}${mark}`;
}
