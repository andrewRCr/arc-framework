/** an entry's opening: the paragraph under its fields that says in a sentence what goes wrong and for whom */
import { maskComments } from "../store/concurrency/entries.js";
import { splitEntryText } from "../store/kinds/entry-fields.js";

/** the most characters of an opening sentence that a reader shows */
export const OPENING_MAX_CHARACTERS = 200;

/** a line that Markdown or the entry grammar reads as something other than a sentence */
const NOT_A_SENTENCE = [/^(?:#{1,6}|[-*+>|]|\d{1,9}[.)])(?:\s|$)/u, /^(?:`{3}|~{3}|={3}|-{3}|\*{3}|_{3})/u, /^_[^_]+:_/u];
/** a line that ends the paragraph above it. a number other than 1 does not: it is a wrapped line that starts with one. */
const ENDS_PARAGRAPH = /^(?:(?:#{1,6}|[-*+>]|1[.)])(?:\s|$)|`{3}|~{3}|={3}|-{3}|\*{3}|_{3})/u;

/** words that end in a full stop without ending the sentence, and those that do so only before a number */
const ABBREVIATIONS = new Set(["e.g", "i.e", "cf", "vs", "approx", "incl", "esp", "viz", "resp", "mr", "mrs", "ms", "dr"]);
const BEFORE_A_NUMBER = new Set(["no", "fig"]);

/** decide whether a line can open an entry's text as a sentence
 * @param line - the line, without the space around it
 * @returns false for a heading, a list item, a quote, a table, a rule, a code block or a field
 */
export function isSentenceLine(line: string): boolean {
  return line !== "" && !NOT_A_SENTENCE.some(form => form.test(line));
}

/** read the paragraph an entry opens with
 * @param raw - the entry
 * @returns the paragraph on one line, or null when something else follows the fields, or nothing does
 */
export function readOpening(raw: string): string | null {
  const lines = splitEntryText(maskComments(raw)).text.split("\n"), first = lines.findIndex(line => line.trim() !== "");
  if (first < 0 || /^(?: {4}|\t)/u.test(lines[first] ?? "") || !isSentenceLine(lines[first]?.trim() ?? "")) return null;
  const rest = lines.slice(first + 1).map(line => line.trim()), end = rest.findIndex(line => line === "" || ENDS_PARAGRAPH.test(line));
  return [lines[first] ?? "", ...(end < 0 ? rest : rest.slice(0, end))].join(" ").replace(/\s+/gu, " ").trim();
}

/** take the first sentence of a paragraph. a stop ends it when a space follows and the next word could start another one,
 * so the dots of a code name, an address or an abbreviation do not.
 * @param paragraph - the paragraph on one line
 * @returns the sentence with its closing marks, or the whole paragraph when it has one sentence
 */
export function firstSentence(paragraph: string): string {
  // what a code span or a link's address holds is no part of the sentence, so it is blanked where stops are looked for
  const visible = paragraph.replace(/(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)|(?<=\])\([^()\s]*\)|<[^<>\s]+>/gu, held => "`".repeat(held.length));
  for (const stop of visible.matchAll(/[.!?]+[`"'\u2019\u201d)\]*_]*(?=\s|$)/gu)) {
    const end = stop.index + stop[0].length;
    if (endsSentence(visible.slice(0, stop.index), stop[0], visible.slice(end).trimStart())) return paragraph.slice(0, end);
  }
  return paragraph;
}

function endsSentence(before: string, stop: string, after: string): boolean {
  if (/^["'\u2018\u201c([*_]*\p{Ll}/u.test(after)) return false;
  if (!stop.startsWith(".")) return true;
  const word = /[^\s"'\u2018\u201c([*_]*$/u.exec(before)?.[0].toLowerCase() ?? "";
  return !ABBREVIATIONS.has(word) && !(BEFORE_A_NUMBER.has(word) && /^\d/u.test(after));
}

/** read what a view shows of an entry beside its title
 * @param raw - the entry
 * @returns its opening's first sentence, cut at a word when it is longer than a view shows, or null when it has none
 */
export function openingSentence(raw: string): string | null {
  const opening = readOpening(raw);
  return opening === null ? null : cut(firstSentence(opening));
}

function cut(sentence: string): string {
  const characters = Array.from(new Intl.Segmenter().segment(sentence), ({ segment }) => segment);
  if (characters.length <= OPENING_MAX_CHARACTERS) return sentence;
  const kept = characters.slice(0, OPENING_MAX_CHARACTERS - 1), space = kept.lastIndexOf(" ");
  // a word that is itself too long is cut where it stands
  const whole = characters[kept.length] === " " || space <= 0 ? kept : kept.slice(0, space);
  return `${whole.join("").trimEnd()}\u2026`;
}
