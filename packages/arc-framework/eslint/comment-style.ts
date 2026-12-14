/** how the house comment style reads a comment: directives, doc-block parts and sentence ends, and the final-period rule */

import type { Rule } from "eslint";
import type { Comment, SourceLocation } from "estree";

/** a comment's delimiter kind and its text between the delimiters */
export interface CommentText {
  kind: "line" | "block";
  value: string;
}

/** the tag heads a doc block must keep byte for byte, and the prose of its description and of each tag */
export interface DocBlockParts {
  heads: string[];
  prose: string[];
}

/** what a comment's final punctuation gets wrong: a period on one sentence, or none on one of several */
export type PeriodProblem = "drop" | "add";

/** one pattern that matches a comment opening with any of the given directive starts */
function directiveStarts(patterns: readonly string[]): RegExp {
  return new RegExp(patterns.map((pattern) => `^(?:${pattern})`).join("|"), "u");
}

const directiveStart = directiveStarts([
  String.raw`@ts-`,
  String.raw`eslint-disable(?:-next)?-line(?:\s|$)`,
  String.raw`(?:istanbul|c8|v8)\s+ignore`,
  String.raw`[#@]__(?:PURE|NO_SIDE_EFFECTS)__`,
  String.raw`#\s*sourceMappingURL=`,
  String.raw`@vite-ignore`,
  String.raw`prettier-ignore`,
  String.raw`@jsx`,
  String.raw`@(?:vitest|jest)-environment`,
  String.raw`#(?:end)?region\b`,
]);

// ESLint reads these only in a block comment, so in a line comment the same words are prose
const blockDirectiveStart = directiveStarts([
  String.raw`eslint(?:-[a-z-]+)?(?:\s|$)`,
  String.raw`globals?\s`,
  String.raw`exported\s`,
  String.raw`@(?:license|preserve)\b`,
]);

const namedTags = new Set(["param", "arg", "argument", "property", "prop", "typedef", "callback", "template"]);
const tagLine = /^@([A-Za-z][\w-]*)/u;
const listItem = /^(?:[-*+]|\d+[.)])\s/u;
const exactPiece = /(```[\s\S]*?(?:```|$)|`[^`\n]*`|\{@[^}]*\}|https?:\/\/[^\s`)]*[^\s`).,;:])/u;
const abbreviation = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|cf|approx|incl|resp|al)\.$/iu;
const closers = /[)\]"'’”]+$/u;
const letterOrDigit = /[\p{L}\p{N}]/u;

/**
 * whether a comment is a directive a tool reads, such as `@ts-expect-error`, `eslint-disable`, a triple-slash reference
 * or a legal notice. its text is behavior, so it keeps its exact bytes and its own case.
 */
export function isDirectiveComment({ kind, value }: CommentText): boolean {
  if (kind === "line" && /^\/\s*</u.test(value)) return true;
  if (kind === "block" && value.startsWith("!")) return true;
  const body = kind === "block" ? value.replace(/^\*?\s*/u, "") : value.trimStart();
  return directiveStart.test(body) || (kind === "block" && blockDirectiveStart.test(body));
}

/** whether a block comment opens with `/**`, which makes it a doc block */
export function isDocBlock({ kind, value }: CommentText): boolean {
  return kind === "block" && value.startsWith("*") && value !== "*";
}

/** the lines of a block comment's text, without the asterisk and the one space that lead each line */
export function blockLines(value: string): string[] {
  return value.replace(/^\*/u, "").split("\n").map((line) => line.replace(/^\s*\*?\s?/u, "").trimEnd());
}

/** a doc tag's head: its name, any `{type}`, and the name a parameter-like tag declares */
function tagHead(line: string, name: string): { head: string; rest: string } {
  let rest = line.slice(name.length + 1).trimStart();
  let head = `@${name}`;
  if (rest.startsWith("{")) {
    let depth = 0;
    let end = 0;
    for (; end < rest.length; end += 1) {
      if (rest[end] === "{") depth += 1;
      if (rest[end] === "}") depth -= 1;
      if (depth === 0) break;
    }
    head += ` ${rest.slice(0, end + 1)}`;
    rest = rest.slice(end + 1).trimStart();
  }
  if (namedTags.has(name)) {
    const declared = /^(?:\[[^\]]*\]|\S+)/u.exec(rest)?.[0] ?? "";
    head += ` ${declared}`;
    rest = rest.slice(declared.length).trimStart();
  }
  return { head, rest };
}

/**
 * split a doc block into its description and tags. an `@example` tag is code, so all of it counts as its head.
 */
export function docBlockParts(value: string): DocBlockParts {
  const heads: string[][] = [];
  const prose: string[][] = [[]];
  let example = false;
  for (const line of blockLines(value)) {
    const tag = tagLine.exec(line)?.[1];
    if (tag !== undefined) {
      example = tag === "example";
      const { head, rest } = example ? { head: line, rest: "" } : tagHead(line, tag);
      heads.push([head]);
      prose.push([rest]);
    } else if (example) {
      heads.at(-1)?.push(line);
    } else {
      prose.at(-1)?.push(line);
    }
  }
  return { heads: heads.map((lines) => lines.join("\n")), prose: prose.map((lines) => lines.join("\n").trim()) };
}

/** doc prose with its case and sentence-final periods set aside, keeping code spans, inline tags and links exact */
export function normalizeDocProse(prose: string): string {
  return prose.split(exactPiece)
    .map((piece, index) => index % 2 === 1 ? piece : piece.toLowerCase().replace(/\.(?=\s|$)/gu, ""))
    .join("")
    .replace(/\s+/gu, " ")
    .trim();
}

/** prose with code spans, inline tags and links reduced to a placeholder that ends no sentence */
function masked(text: string): string {
  return text.split(exactPiece).map((piece, index) => index % 2 === 1 ? "x" : piece).join("");
}

/** the prose paragraphs of a comment, leaving out fenced code and list items, which are fragments */
function proseParagraphs(prose: string): string[] {
  const paragraphs: string[] = [];
  let current: string[] = [];
  let fenced = false;
  let inItem = false;
  const flush = (): void => {
    if (current.length > 0) paragraphs.push(masked(current.join(" ")).trim());
    current = [];
  };
  for (const line of prose.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) fenced = !fenced;
    if (fenced || trimmed.startsWith("```") || trimmed === "") {
      flush();
      inItem = false;
    } else if (listItem.test(trimmed) || (inItem && /^\s/u.test(line))) {
      flush();
      inItem = true;
    } else {
      inItem = false;
      current.push(trimmed);
    }
  }
  flush();
  return paragraphs;
}

/** whether a period ends an abbreviation or an ellipsis rather than a sentence */
function endsAbbreviation(text: string): boolean {
  return abbreviation.test(text) || text.endsWith("..");
}

/** how many sentences a paragraph holds: a sentence ends at `.`, `!` or `?` before whitespace */
function sentenceCount(paragraph: string): number {
  let count = 0;
  let start = 0;
  for (const match of paragraph.matchAll(/[.!?](?=\s)/gu)) {
    const end = match.index + 1;
    if (match[0] === "." && endsAbbreviation(paragraph.slice(0, end))) continue;
    if (letterOrDigit.test(paragraph.slice(start, end))) count += 1;
    start = end;
  }
  return count + (letterOrDigit.test(paragraph.slice(start)) ? 1 : 0);
}

/**
 * what a comment's prose gets wrong under the house style, if anything. one sentence or a fragment has no final
 * period; two or more sentences end each paragraph with `.`, `!`, `?` or `:`.
 */
export function finalPeriodProblem(prose: string): PeriodProblem | undefined {
  const paragraphs = proseParagraphs(prose).filter((paragraph) => sentenceCount(paragraph) > 0);
  const sentences = paragraphs.reduce((count, paragraph) => count + sentenceCount(paragraph), 0);
  if (sentences === 1) {
    const end = (paragraphs[0] ?? "").replace(closers, "");
    return end.endsWith(".") && !endsAbbreviation(end) ? "drop" : undefined;
  }
  return paragraphs.some((paragraph) => !/[.!?:]$/u.test(paragraph.replace(closers, ""))) ? "add" : undefined;
}

/** one comment's prose and where to report it: a doc block's description or tag, a block, or a run of line comments */
interface CommentUnit {
  prose: string;
  loc: SourceLocation;
}

/** whether a comment is the only thing on the lines it spans before it */
function startsOwnLine(lines: readonly string[], loc: SourceLocation): boolean {
  return (lines[loc.start.line - 1] ?? "").slice(0, loc.start.column).trim() === "";
}

/** the units a file's comments form: consecutive own-line `//` comments are one unit, and directives form none */
function commentUnits(comments: readonly Comment[], lines: readonly string[]): CommentUnit[] {
  const units: CommentUnit[] = [];
  let run: { prose: string[]; loc: SourceLocation } | undefined;
  const flush = (): void => {
    if (run !== undefined) units.push({ prose: run.prose.join("\n"), loc: run.loc });
    run = undefined;
  };
  for (const comment of comments) {
    const { loc } = comment;
    const kind = comment.type === "Line" ? "line" : "block";
    // a shebang reaches here as its own comment type, which the comment types leave out
    if (loc == null || !["Line", "Block"].includes(comment.type) || isDirectiveComment({ kind, value: comment.value })) {
      flush();
      continue;
    }
    if (kind === "block") {
      flush();
      const prose = isDocBlock({ kind, value: comment.value }) ? docBlockParts(comment.value).prose : [blockLines(comment.value).join("\n")];
      units.push(...prose.map((text) => ({ prose: text, loc })));
      continue;
    }
    const ownLine = startsOwnLine(lines, loc);
    if (run !== undefined && ownLine && loc.start.line === run.loc.end.line + 1) {
      run.prose.push(comment.value.replace(/^ /u, ""));
      run.loc = { start: run.loc.start, end: loc.end };
    } else {
      flush();
      run = { prose: [comment.value.replace(/^ /u, "")], loc };
      if (!ownLine) flush();
    }
  }
  flush();
  return units;
}

/** reports comments whose final punctuation breaks the house style */
export const commentFinalPeriodRule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      drop: "Drop the final period: a comment of one sentence or a fragment ends without one",
      add: "End each sentence with a period: this comment holds more than one",
    },
  },
  create(context) {
    return {
      Program() {
        const { sourceCode } = context;
        for (const unit of commentUnits(sourceCode.getAllComments(), sourceCode.lines)) {
          const problem = finalPeriodProblem(unit.prose);
          if (problem !== undefined) context.report({ loc: unit.loc, messageId: problem });
        }
      },
    };
  },
};
