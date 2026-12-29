/**
 * change what a YAML file says while leaving the rest of its text as written
 *
 * dumping a parsed file loses its comments, blank lines and quoting. this compares what the text says with what it should
 * say, and edits only the places that differ.
 *
 * @module
 */

import { isDeepStrictEqual } from "node:util";
import yaml from "js-yaml";
import { isCollection, isMap, isScalar, isSeq, Lexer, parseDocument, type Pair, type YAMLMap, type YAMLSeq } from "yaml";

/** one replacement in the text; an insertion starts and ends at the same offset */
interface TextEdit { start: number; end: number; text: string }

type YamlRecord = Record<string, unknown>;

/** a byte-order mark, which YAML allows before the first line */
const BYTE_ORDER_MARK = "\uFEFF";

/**
 * read YAML text into content that can be changed one place at a time. a value the file shares between places comes back as
 * a copy at each, so changing one leaves the others alone.
 *
 * @param text - the file's current text
 * @returns what the text says, or an empty map when it says nothing
 */
export function readYaml(text: string): unknown {
  return unshared(yaml.load(text) ?? {});
}

/** copy a value, except where it holds itself, which no copy could finish */
function unshared(value: unknown, within: readonly unknown[] = []): unknown {
  if (within.includes(value) || value instanceof Date || value instanceof Uint8Array) return value;
  const inner = [...within, value];
  if (Array.isArray(value)) return value.map((item) => unshared(item, inner));
  return isRecord(value) ? Object.fromEntries(Object.entries(value).map(([key, held]) => [key, unshared(held, inner)])) : value;
}

/**
 * edit YAML text so that it reads as the wanted content. comments, blank lines and formatting outside the changed entries
 * stay as they are.
 *
 * @param text - the file's current text
 * @param wanted - what the file should say
 * @returns the edited text, or null when an entry can't be changed on its own
 */
export function updateYamlText(text: string, wanted: YamlRecord): string | null {
  if (text.startsWith(BYTE_ORDER_MARK)) {
    const updated = updateYamlText(text.slice(1), wanted);
    return updated === null ? null : BYTE_ORDER_MARK + updated;
  }
  try {
    let current = text, present: unknown = yaml.load(text) ?? {}, left = differences(present, wanted);
    while (left.length > 0) {
      const edit = nextEdit(current, present, wanted);
      if (edit === null) return null;
      current = current.slice(0, edit.start) + edit.text + current.slice(edit.end);
      present = yaml.load(current) ?? {};
      const before = left;
      left = differences(present, wanted);
      // an edit that made another place differ reached it through something the file shares
      if (left.length >= before.length || left.some((place) => !before.includes(place))) return null;
    }
    return isDeepStrictEqual(comments(current), comments(text)) ? current : null;
  } catch {
    // an edit that breaks the file is one that can't be made on its own
  }
  return null;
}

/** the places where two contents differ, each as the path of keys that leads to it */
function differences(present: unknown, wanted: unknown, place = ""): string[] {
  if (isDeepStrictEqual(present, wanted)) return [];
  if (!isCollectionValue(present) || !isCollectionValue(wanted) || Array.isArray(present) !== Array.isArray(wanted)) return [place];
  const keys = new Set([...Object.keys(present), ...Object.keys(wanted)]);
  const inside = [...keys].flatMap((key) => differences(present[key], wanted[key], `${place}/${JSON.stringify(key)}`));
  return inside.length > 0 ? inside : [place];
}

/** every comment in the text, in order */
function comments(text: string): string[] {
  return [...new Lexer().lex(text)].filter((token) => token.startsWith("#"));
}

function nextEdit(text: string, present: unknown, wanted: YamlRecord): TextEdit | null {
  const document = parseDocument(text, { prettyErrors: false });
  if (document.errors.length > 0) return null;
  const root = document.contents;
  if (root === null || (isScalar(root) && root.source === "")) return insertion(text, text.length, dumpLines(wanted));
  return isMap(root) && root.items.length === 0 ? emptyRootEdit(text, root, wanted) : nodeEdit(text, root, present, wanted);
}

/** write entries as lines in place of the `{}` of a file that holds nothing else */
function emptyRootEdit(text: string, root: YAMLMap, wanted: YamlRecord): TextEdit | null {
  const range = root.range;
  if (!range || text.slice(range[0], range[1]).includes("\n")) return null;
  const end = lineEnd(text, range[1]), rest = text.slice(range[1], end), lines = dumpLines(wanted);
  if (rest.trim() === "") return { ...insertion(text, range[0], lines), end };
  return { start: range[0], end, text: rest + insertion(text, end, lines).text };
}

function nodeEdit(text: string, node: unknown, present: unknown, wanted: unknown): TextEdit | null {
  if (isMap(node) && isRecord(present) && isRecord(wanted)) return mapEdit(text, node, present, wanted);
  if (isSeq(node) && Array.isArray(present) && Array.isArray(wanted)) return sequenceEdit(text, node, present, wanted);
  if (!isScalar(node) || !node.range || typeof wanted === "object") return null;
  // replacing text that spans lines would join what follows it to the line it starts on
  if (text.slice(node.range[0], node.range[1]).includes("\n")) return null;
  return { start: node.range[0], end: node.range[1], text: dumpLines(wanted).join("\n") };
}

function mapEdit(text: string, map: YAMLMap, present: YamlRecord, wanted: YamlRecord): TextEdit | null {
  const pairOf = (key: string): Pair | undefined => map.items.find(({ key: name }) => isScalar(name) && String(name.value) === key);
  const removed = Object.keys(present).find((key) => !Object.hasOwn(wanted, key));
  if (removed !== undefined) return removal(text, map, pairOf(removed));
  for (const [key, value] of Object.entries(wanted)) {
    if (!Object.hasOwn(present, key)) return addition(text, map, key, value);
    if (isDeepStrictEqual(present[key], value)) continue;
    const pair = pairOf(key);
    if (pair === undefined) return null;
    return isEmpty(present[key]) ? filling(text, pair, key, value) : nodeEdit(text, pair.value, present[key], value);
  }
  return null;
}

/** add an entry after a map's last one */
function addition(text: string, map: YAMLMap, key: string, value: unknown): TextEdit | null {
  const first = startOf(map.items[0]?.key);
  if (map.flow === true || first === null) return null;
  const column = columnOf(text, first);
  return insertion(text, pastOwnComments(text, endOf(text, map), column), indent(dumpLines({ [key]: value }), column));
}

/** give an entry that holds nothing, or an empty `{}` or `[]`, its content on the lines below it */
function filling(text: string, pair: Pair, key: string, value: unknown): TextEdit | null {
  const start = startOf(pair.key);
  if (start === null) return null;
  const content = indent(dumpLines({ [key]: value }).slice(1), columnOf(text, start));
  if (!isCollection(pair.value)) return insertion(text, endOf(text, pair), content);
  const range = pair.value.range;
  if (!range || text.slice(range[0], range[1]).includes("\n")) return null;
  const line = range[0] - columnOf(text, range[0]), end = lineEnd(text, range[1]), added = insertion(text, end, content);
  return { start: line + text.slice(line, range[0]).trimEnd().length, end, text: text.slice(range[1], end) + added.text };
}

/** take out an entry's own lines */
function removal(text: string, map: YAMLMap, pair: Pair | undefined): TextEdit | null {
  const key = startOf(pair?.key);
  if (map.flow === true || pair === undefined || key === null) return null;
  const start = key - columnOf(text, key);
  return text.slice(start, key).trim() === "" ? { start, end: endOf(text, pair), text: "" } : null;
}

function sequenceEdit(text: string, sequence: YAMLSeq, present: unknown[], wanted: unknown[]): TextEdit | null {
  const changed = present.findIndex((value, index) => !isDeepStrictEqual(value, wanted[index]));
  if (changed >= 0) return nodeEdit(text, sequence.items[changed], present[changed], wanted[changed]);
  const added = wanted.slice(present.length), first = startOf(sequence.items[0]);
  if (first === null || added.length === 0) return null;
  if (sequence.flow === true) {
    const end = rangeOf(sequence.items.at(-1))?.[1];
    if (end === undefined || added.some((value) => typeof value === "object")) return null;
    return { start: end, end, text: added.map((value) => `, ${dumpLines(value).join("\n")}`).join("") };
  }
  const dash = startOf(sequence);
  if (dash === null || text[dash] !== "-") return null;
  const column = columnOf(text, dash);
  const gap = text.slice(dash, first).includes("\n") ? 2 : first - dash;
  const items = added.flatMap((value) => indent(dumpLines(value), gap).map((line, index) => index === 0 ? `-${line.slice(1)}` : line));
  return insertion(text, pastOwnComments(text, endOf(text, sequence), column), indent(items, column));
}

/** the lines js-yaml writes for a value, without the final newline */
function dumpLines(value: unknown): string[] {
  return yaml.dump(value, { lineWidth: -1, noRefs: true }).trimEnd().split("\n");
}

function indent(lines: readonly string[], columns: number): string[] {
  return lines.map((line) => line === "" ? line : " ".repeat(columns) + line);
}

/** put whole lines at an offset, with the file's own line endings */
function insertion(text: string, at: number, lines: readonly string[]): TextEdit {
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const lead = at > 0 && text[at - 1] !== "\n" ? newline : "";
  return { start: at, end: at, text: `${lead}${lines.map((line) => line + newline).join("")}` };
}

/**
 * move past the comments that belong with the entries just before an offset: the ones that follow directly at the same
 * indentation, and any that are indented further
 */
function pastOwnComments(text: string, from: number, column: number): number {
  let own = from, blank = false;
  for (let at = from; at < text.length;) {
    const end = lineEnd(text, at + 1), line = text.slice(at, end), start = line.search(/\S/u);
    if (start >= 0 && (line[start] !== "#" || start < column || (blank && start === column))) break;
    if (start < 0) blank = true;
    else { own = end; blank = false; }
    at = end;
  }
  return own;
}

/** the end of the last line an entry's own content is on */
function endOf(text: string, entry: unknown): number {
  if (isCollection(entry) && entry.flow !== true && entry.items.length > 0) return endOf(text, entry.items.at(-1));
  const range = rangeOf(entry);
  if (range !== null) return lineEnd(text, range[1]);
  const { key, value } = entry as Pair;
  return endOf(text, isScalar(value) && value.value === null ? key : value ?? key);
}

function lineEnd(text: string, offset: number): number {
  if (offset > 0 && text[offset - 1] === "\n") return offset;
  const newline = text.indexOf("\n", offset);
  return newline < 0 ? text.length : newline + 1;
}

function columnOf(text: string, offset: number): number {
  return offset - (text.lastIndexOf("\n", offset - 1) + 1);
}

function rangeOf(node: unknown): readonly [number, number, number] | null {
  return typeof node === "object" && node !== null && "range" in node ? (node.range as [number, number, number] | null | undefined) ?? null : null;
}

function startOf(node: unknown): number | null {
  return rangeOf(node)?.[0] ?? null;
}

function isRecord(value: unknown): value is YamlRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCollectionValue(value: unknown): value is YamlRecord {
  return typeof value === "object" && value !== null;
}

function isEmpty(value: unknown): boolean {
  return value === null || (typeof value === "object" && Object.keys(value).length === 0);
}
