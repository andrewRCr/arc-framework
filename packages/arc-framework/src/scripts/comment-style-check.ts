/**
 * check that a change restyles comments and nothing else. code tokens and directives must match the merge base, doc
 * blocks may change only their case and final periods, and changed words that name an identifier are listed to read.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { docBlockParts, isDirectiveComment, isDocBlock, normalizeDocProse, type CommentText } from "../../eslint/comment-style.js";
import { isMainModule } from "../lib/main-module.mjs";

const usage = "Usage: npm run -s comment-style:check -- <base>";
const sourcePath = /\.(?:[cm]?[jt]s|[jt]sx)$/u;
const wordPattern = /[\p{L}_$][\p{L}\p{N}_$]*/gu;

/** a place in a file and what the check found there */
export interface Finding {
  path: string;
  line: number;
  message: string;
}

/** problems make a change more than a comment restyle; words name an identifier and are for a person to read */
export interface CommentCheckResult {
  problems: Finding[];
  words: Finding[];
}

/** a changed path and its Git status letter */
export interface PathChange {
  status: string;
  path: string;
}

/** the Git and file reads the check needs, so tests can supply their own */
export interface CommentCheckPort {
  mergeBase(base: string): string;
  changes(commit: string): PathChange[];
  baseText(commit: string, path: string): string;
  workText(path: string): string;
  sourcePaths(): string[];
}

interface Token {
  kind: ts.SyntaxKind;
  text: string;
  line: number;
}

interface GapComment extends CommentText {
  text: string;
  line: number;
  directive: boolean;
}

interface Word {
  text: string;
  line: number;
}

interface SourceReading {
  tokens: Token[];
  gaps: GapComment[][];
  breaks: boolean[];
  lastLine: number;
}

/** the parser's kind for a file, read from its extension */
function scriptKind(path: string): ts.ScriptKind {
  if (path.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (path.endsWith(".jsx")) return ts.ScriptKind.JSX;
  return /\.[cm]?js$/u.test(path) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
}

/** the parsed file's tokens in order, read from the syntax tree so template and regular expression text stays whole */
function leafTokens(source: ts.SourceFile): ts.Node[] {
  const tokens: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    const children = node.getChildren(source);
    if (children.length > 0) children.forEach(visit);
    else if (node.kind !== ts.SyntaxKind.SyntaxList) tokens.push(node);
  };
  visit(source);
  return tokens;
}

/** the comments in the trivia between two tokens */
function gapComments(source: ts.SourceFile, start: number, end: number): GapComment[] {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, source.languageVariant, source.text, undefined, start, end - start);
  const comments: GapComment[] = [];
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    const text = scanner.getTokenText();
    const line = source.getLineAndCharacterOfPosition(scanner.getTokenStart()).line + 1;
    if (kind === ts.SyntaxKind.ShebangTrivia) {
      comments.push({ kind: "line", value: text, text, line, directive: true });
    } else if (kind === ts.SyntaxKind.SingleLineCommentTrivia || kind === ts.SyntaxKind.MultiLineCommentTrivia) {
      const comment: CommentText = kind === ts.SyntaxKind.SingleLineCommentTrivia
        ? { kind: "line", value: text.slice(2) }
        : { kind: "block", value: text.slice(2, -2) };
      comments.push({ ...comment, text, line, directive: isDirectiveComment(comment) });
    }
  }
  return comments;
}

/** a file's code tokens and, before each, the comments in its leading trivia */
export function readSource(path: string, text: string): SourceReading {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, scriptKind(path));
  const tokens: Token[] = [];
  const gaps: GapComment[][] = [];
  const breaks: boolean[] = [];
  let previousEnd = 0;
  for (const node of leafTokens(source)) {
    const start = node.getStart(source);
    gaps.push(gapComments(source, previousEnd, start));
    breaks.push(/[\n\r\u2028\u2029]/u.test(source.text.slice(previousEnd, start)));
    tokens.push({ kind: node.kind, text: node.getText(source), line: source.getLineAndCharacterOfPosition(start).line + 1 });
    previousEnd = node.end;
  }
  return { tokens, gaps, breaks, lastLine: source.getLineAndCharacterOfPosition(text.length).line + 1 };
}

/** each word of a comment with the line it sits on */
function commentWords(comment: GapComment): Word[] {
  return comment.text.split("\n").flatMap((line, offset) =>
    [...line.matchAll(wordPattern)].map(([text]) => ({ text, line: comment.line + offset })));
}

/** the word pairs that a longest common subsequence of the two lists matches, ignoring case */
function alignedWords(before: readonly Word[], after: readonly Word[]): [Word, Word][] {
  const [old, now] = [before.map(({ text }) => text.toLowerCase()), after.map(({ text }) => text.toLowerCase())];
  const width = now.length + 1;
  const table = new Array<number>((old.length + 1) * width).fill(0);
  const at = (i: number, j: number): number => table[i * width + j] ?? 0;
  for (let i = old.length - 1; i >= 0; i -= 1) {
    for (let j = now.length - 1; j >= 0; j -= 1) {
      table[i * width + j] = old[i] === now[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const pairs: [Word, Word][] = [];
  for (let i = 0, j = 0; i < old.length && j < now.length;) {
    const [a, b] = [before[i], after[j]];
    if (a !== undefined && b !== undefined && old[i] === now[j]) pairs.push([a, b]);
    if (old[i] === now[j]) [i, j] = [i + 1, j + 1];
    else if (at(i + 1, j) >= at(i, j + 1)) i += 1;
    else j += 1;
  }
  return pairs;
}

/** compare one doc block's tag heads exactly and its prose apart from case and final periods */
function compareDocBlock(path: string, before: GapComment, after: GapComment, result: CommentCheckResult): void {
  const [old, now] = [docBlockParts(before.value), docBlockParts(after.value)];
  if (old.heads.join("\n") !== now.heads.join("\n")) {
    result.problems.push({ path, line: after.line, message: "A doc tag's name, type or declared name changed; tags keep their exact text." });
  } else if (old.prose.some((prose, index) => normalizeDocProse(prose) !== normalizeDocProse(now.prose[index] ?? ""))) {
    result.problems.push({ path, line: after.line, message: "A doc block's wording changed beyond case and final periods." });
  }
}

/** compare the comments between one pair of matching tokens */
function compareGap(path: string, before: GapComment[], after: GapComment[], identifiers: ReadonlySet<string>, result: CommentCheckResult): void {
  const line = after[0]?.line ?? before[0]?.line ?? 1;
  const directives = (comments: GapComment[]): string => comments.filter((comment) => comment.directive).map(({ text }) => text).join("\n");
  if (directives(before) !== directives(after)) {
    result.problems.push({ path, line, message: "A directive comment changed; directives keep their exact text." });
  }
  const docs = (comments: GapComment[]): GapComment[] => comments.filter((comment) => !comment.directive && isDocBlock(comment));
  const [oldDocs, newDocs] = [docs(before), docs(after)];
  if (oldDocs.length !== newDocs.length) {
    result.problems.push({ path, line, message: "A doc block was added or removed; a restyle keeps every doc block." });
  } else {
    oldDocs.forEach((doc, index) => { const now = newDocs[index]; if (now !== undefined) compareDocBlock(path, doc, now, result); });
  }
  const words = (comments: GapComment[]): Word[] => comments.filter((comment) => !comment.directive).flatMap(commentWords);
  for (const [old, now] of alignedWords(words(before), words(after))) {
    if (old.text !== now.text && identifiers.has(old.text)) result.words.push({ path, line: now.line, message: `${old.text} became ${now.text}` });
  }
}

/** compare one file's base and changed text */
export function compareSources(path: string, before: string, after: string, identifiers: ReadonlySet<string>): CommentCheckResult {
  const result: CommentCheckResult = { problems: [], words: [] };
  const [old, now] = [readSource(path, before), readSource(path, after)];
  const length = Math.max(old.tokens.length, now.tokens.length);
  for (let index = 0; index < length; index += 1) {
    const [a, b] = [old.tokens[index], now.tokens[index]];
    if (a?.kind !== b?.kind || a?.text !== b?.text) {
      result.problems.push({ path, line: b?.line ?? now.lastLine, message: `Code changed: ${JSON.stringify(a?.text ?? "")} became ${JSON.stringify(b?.text ?? "")}.` });
      return result;
    }
    // a line break between two tokens can change how they parse, as when one after `return` ends the statement
    if (index > 0 && b?.kind !== ts.SyntaxKind.EndOfFileToken && old.breaks[index] !== now.breaks[index]) {
      result.problems.push({ path, line: b?.line ?? now.lastLine, message: "A line break between code tokens was added or removed; it can change how the code parses." });
      return result;
    }
  }
  old.gaps.forEach((gap, index) => { compareGap(path, gap, now.gaps[index] ?? [], identifiers, result); });
  return result;
}

/** every identifier the given files declare or use */
export function collectIdentifiers(files: Iterable<{ path: string; text: string }>): Set<string> {
  const identifiers = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) identifiers.add(node.text);
    node.forEachChild(visit);
  };
  for (const { path, text } of files) visit(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, scriptKind(path)));
  return identifiers;
}

/** the lines that report one kind of finding */
function section(title: string, findings: readonly Finding[]): string[] {
  return findings.length === 0 ? [] : [`${title} (${String(findings.length)}):`, ...findings.map(({ path, line, message }) => `  ${path}:${String(line)} ${message}`)];
}

/** run the check against the merge base of `base` and HEAD, comparing with the working tree */
export function runCommentStyleCheck(argv: readonly string[], port: CommentCheckPort = gitPort()): { exitCode: number; output: string } {
  const [base, ...extra] = argv;
  if (base === undefined || base.startsWith("-") || extra.length > 0) return { exitCode: 2, output: usage };
  let commit: string;
  try {
    commit = port.mergeBase(base);
  } catch {
    return { exitCode: 2, output: `Cannot find the merge base of ${base} and HEAD. Fetch ${base} or name another base.` };
  }
  const changes = port.changes(commit);
  const unread = changes.filter(({ path }) => !sourcePath.test(path)).map(({ path }) => path);
  const sources = changes.filter(({ path }) => sourcePath.test(path));
  const problems: Finding[] = sources.filter(({ status }) => status !== "M")
    .map(({ status, path }) => ({ path, line: 1, message: `Status ${status}: a restyle only modifies files.` }));
  const modified = sources.filter(({ status }) => status === "M");
  const identifiers = modified.length === 0 ? new Set<string>() : collectIdentifiers(port.sourcePaths().map((path) => ({ path, text: port.workText(path) })));
  const words: Finding[] = [];
  for (const { path } of modified) {
    const result = compareSources(path, port.baseText(commit, path), port.workText(path), identifiers);
    problems.push(...result.problems);
    words.push(...result.words);
  }
  const output = [
    `Compared ${String(modified.length)} source file${modified.length === 1 ? "" : "s"} with ${commit.slice(0, 10)}, the merge base of ${base} and HEAD.`,
    ...(unread.length === 0 ? [] : [`Not read, since the check reads TypeScript and JavaScript only: ${unread.join(", ")}`]),
    ...section("Problems", problems),
    ...section("Changed words that name an identifier, to read by hand", words),
  ];
  return { exitCode: problems.length > 0 ? 1 : 0, output: output.join("\n") };
}

/** read Git history and the working tree at the repository root */
function gitPort(): CommentCheckPort {
  const git = (args: string[], cwd?: string): string => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 28 });
  const root = git(["rev-parse", "--show-toplevel"]).trim();
  return {
    mergeBase: (base) => git(["merge-base", base, "HEAD"], root).trim(),
    changes: (commit) => git(["diff", "--name-status", "--no-renames", "-z", commit, "--"], root).split("\0").filter(Boolean)
      .reduce<PathChange[]>((list, field, index, fields) => index % 2 === 0 ? [...list, { status: field, path: fields[index + 1] ?? "" }] : list, []),
    baseText: (commit, path) => git(["show", `${commit}:${path}`], root),
    workText: (path) => readFileSync(join(root, path), "utf8"),
    sourcePaths: () => git(["ls-files", "-z"], root).split("\0").filter((path) => sourcePath.test(path) && existsSync(join(root, path))),
  };
}

if (await isMainModule(import.meta, process.argv[1])) {
  const result = runCommentStyleCheck(process.argv.slice(2));
  process.stdout.write(`${result.output}\n`);
  process.exitCode = result.exitCode;
}
