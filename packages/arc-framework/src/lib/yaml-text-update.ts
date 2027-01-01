/**
 * add entries to a YAML file without changing a line it already has
 *
 * dumping a parsed file loses its comments, blank lines and quoting. this compares what the text says with what it should
 * say, and writes what is missing as lines of its own. a value to change or take out is left for a person.
 *
 * @module
 */

import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";
import yaml from "js-yaml";
import type { Document, Pair, YAMLMap, YAMLSeq } from "yaml";

/** text to put in at an offset, in place of what stands there up to an end when it has one */
interface Addition { at: number; end?: number; text: string }

type YamlRecord = Record<string, unknown>;

let loadedSyntax: typeof import("yaml") | undefined;

// every command loads this module and few edit a hook file, so the package that reads YAML syntax waits for its first use
function yamlSyntax(): typeof import("yaml") {
  return loadedSyntax ??= createRequire(import.meta.url)("yaml") as typeof import("yaml");
}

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
 * add to YAML text so that it reads as the wanted content. every line it has stays as it is, except that a list written on
 * one line gets its new values there, and an empty `[]` or `{}` makes way for the lines that fill it.
 *
 * @param text - the file's current text
 * @param wanted - what the file should say
 * @returns the text with its additions, or null when additions alone can't make it say that
 */
export function addToYamlText(text: string, wanted: YamlRecord): string | null {
  if (text.startsWith(BYTE_ORDER_MARK)) {
    const updated = addToYamlText(text.slice(1), wanted);
    return updated === null ? null : BYTE_ORDER_MARK + updated;
  }
  try {
    let current = text, present: unknown = yaml.load(text) ?? {};
    while (!isDeepStrictEqual(present, wanted)) {
      const addition = nextAddition(current, present, wanted);
      if (addition === null) return null;
      current = current.slice(0, addition.at) + addition.text + current.slice(addition.end ?? addition.at);
      const before = present;
      present = yaml.load(current) ?? {};
      if (isDeepStrictEqual(present, before)) return null;
    }
    return current;
  } catch {
    // an addition that breaks the file is one that can't be made
    return null;
  }
}

function nextAddition(text: string, present: unknown, wanted: YamlRecord): Addition | null {
  const document = yamlSyntax().parseDocument(text, { prettyErrors: false });
  if (document.errors.length > 0) return null;
  const root = document.contents;
  if (root === null || (yamlSyntax().isScalar(root) && root.source === "")) return wholeLines(document, text, text.length, dumpLines(wanted));
  return additionIn(document, text, root, present, wanted);
}

function additionIn(document: Document, text: string, node: unknown, present: unknown, wanted: unknown): Addition | null {
  if (yamlSyntax().isMap(node) && isRecord(present) && isRecord(wanted)) return mapAddition(document, text, node, present, wanted);
  return yamlSyntax().isSeq(node) && Array.isArray(present) && Array.isArray(wanted) ? listAddition(document, text, node, present, wanted) : null;
}

function mapAddition(document: Document, text: string, map: YAMLMap, present: YamlRecord, wanted: YamlRecord): Addition | null {
  const first = startOf(map.items[0]?.key);
  if (map.flow === true || first === null || Object.keys(present).some((key) => !Object.hasOwn(wanted, key))) return null;
  const key = Object.keys(wanted).find((name) => !isDeepStrictEqual(present[name], wanted[name]));
  if (key === undefined) return null;
  const column = columnOf(text, first), lines = dumpLines({ [key]: wanted[key] });
  if (!Object.hasOwn(present, key)) return wholeLines(document, text, pastOwnComments(text, endOf(text, map), column), indent(lines, column));
  const pair = map.items.find(({ key: name }) => yamlSyntax().isScalar(name) && String(name.value) === key);
  if (pair === undefined) return null;
  // an entry that holds nothing gets its content on the lines below it
  if (present[key] === null) return wholeLines(document, text, endOf(text, pair), indent(lines.slice(1), column));
  if (yamlSyntax().isCollection(pair.value) && pair.value.items.length === 0) return filling(document, text, pair, indent(lines.slice(1), column));
  return additionIn(document, text, pair.value, present[key], wanted[key]);
}

/** put an entry's content on the lines below it, in place of the empty `[]` or `{}` beside its key */
function filling(document: Document, text: string, pair: Pair, content: readonly string[]): Addition | null {
  const key = startOf(pair.key), range = rangeOf(pair.value);
  if (key === null || range === null || text.slice(key, range[1]).includes("\n")) return null;
  const end = lineEnd(text, range[1]), added = wholeLines(document, text, end, content);
  return added === null ? null : { at: key + text.slice(key, range[0]).trimEnd().length, end, text: text.slice(range[1], end) + added.text };
}

function listAddition(document: Document, text: string, list: YAMLSeq, present: unknown[], wanted: unknown[]): Addition | null {
  const changed = present.findIndex((value, index) => !isDeepStrictEqual(value, wanted[index]));
  if (changed >= 0) return additionIn(document, text, list.items[changed], present[changed], wanted[changed]);
  const added = wanted.slice(present.length), first = startOf(list.items[0]), start = startOf(list);
  if (first === null || start === null) return null;
  if (list.flow === true) {
    const end = rangeOf(list.items.at(-1))?.[1];
    if (end === undefined || text.slice(start, rangeOf(list)?.[1]).includes("\n") || added.some((value) => typeof value === "object")) return null;
    return { at: end, text: added.map((value) => `, ${dumpLines(value).join("\n")}`).join("") };
  }
  if (text[start] !== "-") return null;
  const column = columnOf(text, start), gap = text.slice(start, first).includes("\n") ? 2 : first - start;
  const items = added.flatMap((value) => indent(dumpLines(value), gap).map((line, index) => index === 0 ? `-${line.slice(1)}` : line));
  return wholeLines(document, text, pastOwnComments(text, endOf(text, list), column), indent(items, column));
}

/** the lines js-yaml writes for a value, without the final newline */
function dumpLines(value: unknown): string[] {
  return yaml.dump(value, { lineWidth: -1, noRefs: true }).trimEnd().split("\n");
}

function indent(lines: readonly string[], columns: number): string[] {
  return lines.map((line) => line === "" ? line : " ".repeat(columns) + line);
}

/** whole lines to put at the start of a line or the end of the file, with the file's own line endings */
function wholeLines(document: Document, text: string, at: number, lines: readonly string[]): Addition | null {
  const newline = text.includes("\r\n") ? "\r\n" : "\n", unfinished = at > 0 && text[at - 1] !== "\n";
  if (unfinished && endsInBlock(document, text)) return null;
  return { at, text: `${unfinished ? newline : ""}${lines.map((line) => line + newline).join("")}` };
}

/**
 * whether the file ends inside a block of text, where a final line break would become part of what the block says. a
 * block marked `-` drops its final line break, so it can take one.
 */
function endsInBlock(document: Document, text: string): boolean {
  let found = false;
  yamlSyntax().visit(document, { Scalar: (_, { type, range }) => {
    found ||= type?.startsWith("BLOCK") === true && range?.[1] === text.length && !/^.\d?-/u.test(text.slice(range[0]));
  } });
  return found;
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
  if (yamlSyntax().isCollection(entry) && entry.flow !== true && entry.items.length > 0) return endOf(text, entry.items.at(-1));
  const range = rangeOf(entry);
  if (range !== null) return lineEnd(text, range[1]);
  const { key, value } = entry as Pair;
  return endOf(text, yamlSyntax().isScalar(value) && value.value === null ? key : value ?? key);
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
