/** Read link targets with the shipped commit hook's line-oriented patterns. */

import { posix } from "node:path";
import { isProjectedLifecyclePath } from "../layout/index.js";
import { undefinedReference, type InstallCheckDiagnostic } from "./diagnostics.js";
import { matchingInstallIgnorePattern } from "./ignore-patterns.js";

interface HookTarget {
  target: string;
  raw: string;
  line: number;
  column: number;
}

interface HookLabel {
  text: string;
  raw: string;
}

interface HookLinks {
  targets: HookTarget[];
  definitions: HookLabel[];
  references: HookLabel[];
}

interface SanitizedLine {
  text: string;
  line: number;
  codeSpans: ReadonlyMap<number, string>;
}

// validate_file selects definition lines, then extracts their values.
const DEFINITION = /^\[([^\]]+)\]:[ \t\r\f\v]*([^ \t\r\f\v][\s\S]*)/u;
// validate_file extracts inline links, then takes the last parenthesized value.
const INLINE_LINK = /\[[^\]]*\]\([^)]+\)/gu;
const INLINE_TARGET = /[\s\S]*\(([^)]+)\)$/u;
// validate_file excludes definition lines before extracting full references.
const DEFINITION_LINE = /^\[[^\]]*\]:/u;
const REFERENCE = /\[[^\]]*\]\[[^\]]+\]/gu;
const REFERENCE_LABEL = /[\s\S]*\[([^\]]+)\]$/u;
const ERE_METACHARACTER = /[\\^$.[\]()*+?{}|]/u;
const CODE_SPAN = "CODESPAN";
const MOVABLE_NAME = /^[a-z]+-.+\.md$/u;

type InstalledKind = "file" | "directory" | null;

function* sanitizedLines(markdown: string): Generator<SanitizedLine> {
  let inFence = false;
  for (const [index, text] of markdown.split("\n").entries()) {
    // sanitize toggles on any line starting with three backticks, and masks inline code.
    if (text.startsWith("```")) {
      inFence = !inFence;
    } else if (!inFence) {
      const codeSpans = new Map<number, string>();
      let shift = 0;
      const masked = text.replaceAll(/`[^`]*`/gu, (span: string, offset: number) => {
        codeSpans.set(offset + shift, span);
        shift += CODE_SPAN.length - span.length;
        return CODE_SPAN;
      });
      yield { text: masked, line: index + 1, codeSpans };
    }
  }
}

/** Extract link targets and reference labels as validate_file reads them. */
export function readHookLinks(markdown: string): HookLinks {
  const links: HookLinks = { targets: [], definitions: [], references: [] };
  for (const { text, line, codeSpans } of sanitizedLines(markdown)) {
    const [, label, value] = DEFINITION.exec(text) ?? [];
    if (label !== undefined && value !== undefined) {
      links.definitions.push({ text: label, raw: restoreSpans(label, 1, codeSpans) });
      const target = trimTitle(value);
      links.targets.push({ target, raw: restoreSpans(target, text.length - value.length, codeSpans), line, column: 1 });
    }
    for (const match of text.matchAll(INLINE_LINK)) {
      const target = INLINE_TARGET.exec(match[0])?.[1] ?? match[0];
      const offset = match.index + match[0].length - target.length - 1;
      const path = trimTitle(target);
      links.targets.push({ target: path, raw: restoreSpans(path, offset, codeSpans), line, column: match.index + 1 });
    }
    if (DEFINITION_LINE.test(text)) continue;
    for (const match of text.matchAll(REFERENCE)) {
      // validate_file's sed extracts from the last opening bracket inside the match.
      const label = REFERENCE_LABEL.exec(match[0])?.[1];
      if (label === undefined) continue;
      const offset = match.index + match[0].length - label.length - 1;
      links.references.push({ text: label, raw: restoreSpans(label, offset, codeSpans) });
    }
  }
  return links;
}

function restoreSpans(text: string, offset: number, spans: ReadonlyMap<number, string>): string {
  return text.replaceAll(/CODESPAN/gu, (marker: string, index: number) => spans.get(offset + index) ?? marker);
}

/** Refuse labels the hook cannot reliably look up. */
export function hookReferenceProblems(links: HookLinks): Omit<InstallCheckDiagnostic, "path">[] {
  const masked = new Map([...links.references, ...links.definitions]
    .filter(({ raw, text }) => raw !== text)
    .map(({ raw, text }) => [text, raw]));
  const exact = new Set(links.definitions.map(({ text }) => text));
  const folded = new Map(links.definitions.map(({ text }) => [text.toLowerCase(), text]));
  const spanProblems = [...masked.values()].map((label) => ({
    code: "reference-label-code-span",
    message: `reference label contains a code span -> [${label}]`,
    remedy: "Write the usage and definition labels as the same plain text.",
  }));
  return [...spanProblems, ...links.references.flatMap(({ text }) => {
    if (masked.has(text)) return [];
    const problem = hookReferenceProblem(text, exact, folded);
    return problem === undefined ? [] : [problem];
  })];
}

function hookReferenceProblem(
  label: string,
  exact: ReadonlySet<string>,
  folded: ReadonlyMap<string, string>,
): Omit<InstallCheckDiagnostic, "path"> | undefined {
  // validate_file interpolates the label into grep -qiE without escaping it.
  if (ERE_METACHARACTER.test(label)) {
    return {
      code: "reference-label-metacharacter",
      message: `reference label contains a regular-expression metacharacter -> [${label}]`,
      remedy: "Rename the label and its definition.",
    };
  }
  if (exact.has(label)) return undefined;
  const definition = folded.get(label.toLowerCase());
  if (definition === undefined) return undefinedReference(label);
  return {
    code: "reference-label-mismatch",
    message: `reference label [${label}] differs from its definition [${definition}]`,
    remedy: "Write it as the definition does.",
  };
}

function trimTitle(target: string): string {
  // validate_target trims the first literal space and everything after it.
  return target.split(" ", 1)[0] ?? "";
}

function decodeHookPath(path: string): string {
  // decode_path decodes byte escapes once and stops at the first malformed escape.
  const chunks: Buffer[] = [];
  let rest = path;
  let match = /^([^%]*)%([\da-f]{2})([\s\S]*)$/iu.exec(rest);
  while (match !== null) {
    const [, prefix = "", hex = "", suffix = ""] = match;
    chunks.push(Buffer.from(prefix), Buffer.from(hex === "00" ? "" : hex, "hex"));
    rest = suffix;
    match = /^([^%]*)%([\da-f]{2})([\s\S]*)$/iu.exec(rest);
  }
  return Buffer.concat([...chunks, Buffer.from(rest)]).toString().replace(/\n+$/u, "");
}

function hookFilePart(target: string): string {
  // validate_target skips blank and fragment-only targets and uses is_external's scheme list.
  if (target.startsWith("#") || /^(?:(?:https?|ftps?|ssh|git):\/\/|mailto:)/u.test(target)) return "";
  // strip_anchor removes the fragment and query before decode_path sees the path.
  return decodeHookPath(target.split(/[?#]/u, 1)[0] ?? "");
}

function resolveHookPath(source: string, path: string): string {
  // validate_target resolves from the repository root or the source directory, then normalizes.
  const resolved = path.startsWith("/")
    ? posix.normalize(path.replace(/^\/+/, ""))
    : posix.join(posix.dirname(source), path);
  return resolved.replace(/\/$/u, "");
}

/** Check a target against the ignore patterns ARC writes for the installed tree. */
export function isIgnoredInstallTarget(path: string, kind: InstalledKind): boolean {
  return matchingInstallIgnorePattern(path, kind === "directory") !== undefined;
}

/** Apply validate_target's path, lifecycle, ignore, and existence rules to an installed target. */
export function hookTargetProblem(
  source: string,
  target: string,
  kind: (path: string) => InstalledKind,
): string | undefined {
  const filePart = hookFilePart(target);
  if (filePart === "") return undefined;
  if (!filePart.startsWith("/") && /^\.arc\/(?:active|backlog)\//u.test(source) && MOVABLE_NAME.test(posix.basename(source))) {
    return `relative link in movable artifact -> ${target}`;
  }
  const resolved = resolveHookPath(source, filePart);
  if (isProjectedLifecyclePath(resolved) && MOVABLE_NAME.test(posix.basename(resolved))) {
    return `link to movable artifact -> ${target}`;
  }
  const installed = kind(resolved);
  if (isIgnoredInstallTarget(resolved, installed)) return `link to ignored ARC path -> ${target}`;
  return installed === null ? `broken link -> ${target}` : undefined;
}
