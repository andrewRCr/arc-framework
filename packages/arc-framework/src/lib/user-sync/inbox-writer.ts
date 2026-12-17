/**
 * pure `USER-INBOX` entry mutation — exact unmarking and completion removal
 * over title/source-digest-qualified preimages.
 *
 * mutations are **title-keyed**, idempotent on exact replay, and targeted: only
 * selected entry blocks change and every unrelated byte stays stable. the
 * writer mirrors the parser's view of an entry:
 * an H3 managed-entry within `## Errand` / `## Work Unit`, where the section runs
 * to the next `## ` heading or `---` rule. an H3 beyond that boundary is out of
 * the reader's view, so the writer leaves it untouched too.
 *
 * @module
 */

import { entryStructure, fieldSpanValue, lineIndexAt, maskCodeAndComments, maskComments, textLines } from "../store/concurrency/entries.js";
import { PERSONAL_INBOX_LABEL } from "../store/kinds/personal-inbox.js";
import { matchInboxEntryTitle } from "../store/kinds/entry-fields.js";
import { contentDigest } from "../canonical/content-digest.js";
import type { CanonicalDigest } from "../kernel/canonical/canonical-json.js";

/** sections whose H3 children are routable inbox entries */
const ENTRY_SECTIONS = ["Errand", "Work Unit"];

/** outcome of a targeted removal */
export interface RemoveInboxEntryResult {
  /** the file content, with the matched entry excised — unchanged when none matched */
  content: string;
  /** whether a matching entry was found and removed */
  removed: boolean;
}

/** one exact entry mutation in a lock-serialized inbox batch */
export type InboxEntryMutation =
  | { kind: "unmark"; title: string; sourceDigest: CanonicalDigest }
  | { kind: "remove"; title: string; sourceDigest: CanonicalDigest };

/** per-entry disposition from an inbox mutation batch */
export interface InboxEntryMutationOutcome {
  title: string;
  state: "applied" | "already-applied";
}

/** exact post-image from an inbox mutation batch */
export interface MutateInboxEntriesResult {
  content: string;
  digest: CanonicalDigest;
  changed: boolean;
  outcomes: InboxEntryMutationOutcome[];
}

/** exact unique entry projection used when adopting a capture into an Errand */
export interface InspectedInboxEntry {
  title: string;
  sourceDigest: CanonicalDigest;
  executeBound: boolean;
}

/** one well-formed capture in the global execute-bound queue */
export interface ExecuteBoundInboxEntry {
  title: string;
  sourceDigest: CanonicalDigest;
}

/** stable conflict kinds raised when an exact inbox generation cannot be mutated safely */
export type InboxMutationConflictCode = "duplicate-entry-title" | "source-digest-changed";

/** a recoverable conflict between the requested mutation and the live inbox generation */
export class InboxMutationConflictError extends Error {
  readonly name = "InboxMutationConflictError";

  constructor(
    readonly code: InboxMutationConflictCode,
    message: string,
  ) {
    super(message);
  }
}

interface LocatedInboxEntry {
  start: number;
  end: number;
  title: string;
}

const DISPOSITION_LINE = "- _Disposition:_ `execute-bound`";

function withoutTrailingCarriageReturn(line: string): string {
  return line.replace(/\r$/u, "");
}

/**
 * locate entries without letting one malformed heading discard the rest.
 *
 * boundaries come from the complete heading list, so skipping a malformed heading never widens the
 * preceding entry's body.
 */
function locateInboxEntriesResilient(
  lines: readonly string[],
): { entries: LocatedInboxEntry[]; diagnostics: string[] } {
  // a comment holds no heading or boundary, as the store reads the list
  const visible = maskComments(lines.join("\n")).split("\n");
  const headings = [...entryHeadingLines(visible)];
  const entries: LocatedInboxEntry[] = [];
  const diagnostics: string[] = [];
  for (const [offset, heading] of headings.entries()) {
    const line = lines[heading.index] ?? "";
    const title = matchInboxEntryTitle(line);
    let end = heading.index + 1;
    const next = headings[offset + 1];
    while (end < lines.length && end !== next?.index && !isSectionBoundary(visible[end] ?? "")) end++;
    if (title === null) {
      diagnostics.push(`Malformed ${PERSONAL_INBOX_LABEL} entry heading: ${line.trim()}`);
      continue;
    }
    entries.push({ start: heading.index, end, title });
  }
  return { entries, diagnostics };
}

/** locate entries for mutation, where any malformed heading must abort the whole batch */
function locateInboxEntries(lines: readonly string[]): LocatedInboxEntry[] {
  const located = locateInboxEntriesResilient(lines);
  const first = located.diagnostics[0];
  if (first !== undefined) throw new Error(first);
  return located.entries;
}

/** the `_Key:_` an entry-body descriptor line declares, or null when the line declares none */
function descriptorKey(line: string | undefined): string | null {
  return /^- (_[^_]+:_)/u.exec(line ?? "")?.[1] ?? null;
}

/** render one body line for a diagnostic, bounding an arbitrarily long descriptor */
function describeLine(line: string | undefined): string {
  if (line === undefined) return "nothing";
  const trimmed = line.trim();
  if (trimmed === "") return "a blank line";
  return `'${trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed}'`;
}

/**
 * name the single grammar rule an entry's disposition block violates.
 *
 * the caller has already established that the block is non-empty and malformed; this only decides
 * which rule to report. each branch names the offending descriptor and the correction, because the
 * bare state is not actionable from the refusal alone.
 *
 * @param body - entry body lines, excluding the heading
 * @param dispositionIndices - body indices of every `- _Disposition:_` line
 * @param dispatchIndices - body indices of every `- _Dispatch:_` line
 * @returns one sentence naming the violated rule and its correction
 */
function dispositionDefect(
  body: readonly string[],
  dispositionIndices: readonly number[],
  dispatchIndices: readonly number[],
): string {
  if (dispositionIndices.length > 1) {
    return `'_Disposition:_' appears ${dispositionIndices.length} times at body lines `
      + `${dispositionIndices.join(", ")}; keep exactly one`;
  }
  if (dispatchIndices.length !== 0) {
    return dispositionIndices.length === 0
      ? `'_Dispatch:_' at body line ${dispatchIndices[0]} is a retired field with no '_Disposition:_'; `
        + `replace it with ${DISPOSITION_LINE}`
      : `'_Dispatch:_' at body line ${dispatchIndices[0]} cannot accompany '_Disposition:_'; remove it`;
  }
  if (body[0] !== "") {
    return `the heading must be followed by one blank line, but body line 0 is ${describeLine(body[0])}`;
  }
  const dispositionIndex = dispositionIndices[0] as number;
  if (dispositionIndex !== 1) {
    const displacing = descriptorKey(body[1]);
    return displacing === null
      ? `'_Disposition:_' must be the first descriptor, at body line 1, but sits at line ${dispositionIndex} `
        + `behind ${describeLine(body[1])}`
      : `descriptor '${displacing}' precedes '_Disposition:_' at body line 1; `
        + `move '${displacing}' after the disposition`;
  }
  return `'_Disposition:_' must read exactly ${DISPOSITION_LINE}, but body line 1 is ${describeLine(body[1])}`;
}

function executeBoundMark(
  lines: readonly string[],
  entry: LocatedInboxEntry,
): { insertedLineCount: number } | null {
  const body = lines.slice(entry.start + 1, entry.end);
  const text = lines.slice(entry.start, entry.end).join("\n");
  // an example inside a comment or fence declares no disposition
  const visible = maskCodeAndComments(text).split("\n").slice(1);
  const dispositionIndices = visible.flatMap((line, index) => line.startsWith("- _Disposition:_") ? [index] : []);
  const dispatchIndices = visible.flatMap((line, index) => line.startsWith("- _Dispatch:_") ? [index] : []);
  if (dispositionIndices.length === 0 && dispatchIndices.length === 0) return null;
  // a disposition whose item runs on holds prose, as the field grammar reads it
  const entryLines = textLines(text);
  const runsOn = entryStructure(text).spans.some((span) => span.field === "Disposition" && lineIndexAt(entryLines, span.start) - 1 === dispositionIndices[0]
    && span.continuation.length > 0);
  if (dispositionIndices.length === 1 && dispatchIndices.length === 0 && runsOn) return null;
  const dispositionIndex = dispositionIndices[0];
  if (
    dispositionIndices.length !== 1
    || dispatchIndices.length !== 0
    || dispositionIndex !== 1
    || body[0] !== ""
    || body[1] !== DISPOSITION_LINE
  ) {
    throw new Error(
      `Malformed ${PERSONAL_INBOX_LABEL} disposition fields for '${entry.title}': `
      + `${dispositionDefect(body, dispositionIndices, dispatchIndices)}.`,
    );
  }
  return { insertedLineCount: 2 };
}

/** omit the superseded retain envelope when comparing entry generations */
function normalizeRetainedEntryForExecution(block: readonly string[]): string[] {
  // only the descriptor list's fields leave the comparison, so an edit anywhere else still counts
  const text = block.join("\n");
  const lines = textLines(text);
  const values = new Map<string, string>();
  for (const span of entryStructure(text).spans) {
    const value = fieldSpanValue(span);
    if (value !== undefined && span.continuation.length === 0) values.set(`${lineIndexAt(lines, span.start)}:${span.field}`, value);
  }
  const live = (index: number, field: string): string | undefined => values.get(`${index}:${field}`);
  if (!block.some((_, index) => live(index, "Hold") === "true")) return [...block];
  const preserveCreated = block.some((_, index) => live(index, "Remind") === "true");
  const normalized = block.filter((_, index) =>
    live(index, "Hold") !== "true"
    && (preserveCreated || live(index, "Created") === undefined));
  if (
    !preserveCreated
    && withoutTrailingCarriageReturn(normalized[1] ?? "") === ""
    && withoutTrailingCarriageReturn(normalized[2] ?? "") === ""
  ) {
    normalized.splice(2, 1);
  }
  return normalized;
}

/** whether one parsed inbox entry carries the canonical execute-bound disposition */
export function hasExecuteBoundDisposition(raw: string): boolean {
  const lines = raw.split("\n");
  const title = matchInboxEntryTitle(lines[0] ?? "");
  if (title === null) return false;
  try {
    return executeBoundMark(lines, { start: 0, end: lines.length, title }) !== null;
  } catch {
    return false;
  }
}

function unboundEntryLines(lines: readonly string[], entry: LocatedInboxEntry): string[] {
  const mark = executeBoundMark(lines, entry);
  if (mark === null) return [...lines.slice(entry.start, entry.end)];
  return [
    ...lines.slice(entry.start, entry.start + 1),
    ...lines.slice(entry.start + 1 + mark.insertedLineCount, entry.end),
  ];
}

function unboundDigest(lines: readonly string[], entry: LocatedInboxEntry): CanonicalDigest {
  const unbound = normalizeRetainedEntryForExecution(unboundEntryLines(lines, entry));
  const normalized = unbound
    .map(withoutTrailingCarriageReturn)
    .join("\n")
    .replace(/\n*$/u, "") + "\n";
  return contentDigest(Buffer.from(normalized, "utf8"));
}

/** resolve the canonical source digest for one unique, well-formed inbox entry */
export function inboxEntrySourceDigest(content: string, title: string): CanonicalDigest {
  const lines = content.split("\n");
  const matches = locateInboxEntries(lines).filter((entry) => entry.title === title.trim());
  if (matches.length !== 1) {
    throw new Error(matches.length === 0
      ? `Missing ${PERSONAL_INBOX_LABEL} entry '${title.trim()}'.`
      : `Duplicate ${PERSONAL_INBOX_LABEL} entry title '${title.trim()}'.`);
  }
  return unboundDigest(lines, matches[0] as LocatedInboxEntry);
}

/** read one unique entry's normalized source digest and execute-bound disposition */
export function inspectInboxEntry(content: string, title: string): InspectedInboxEntry {
  const normalizedTitle = title.trim();
  const lines = content.split("\n");
  const matches = locateInboxEntries(lines).filter((entry) => entry.title === normalizedTitle);
  if (matches.length !== 1) {
    throw new Error(matches.length === 0
      ? `Missing ${PERSONAL_INBOX_LABEL} entry '${normalizedTitle}'.`
      : `Duplicate ${PERSONAL_INBOX_LABEL} entry title '${normalizedTitle}'.`);
  }
  const entry = matches[0] as LocatedInboxEntry;
  return {
    title: entry.title,
    sourceDigest: unboundDigest(lines, entry),
    executeBound: executeBoundMark(lines, entry) !== null,
  };
}

/** list every well-formed execute-bound capture in file order */
export interface ExecuteBoundInboxListing {
  /** well-formed execute-bound entries, in file order */
  readonly entries: readonly ExecuteBoundInboxEntry[];
  /** one message per entry that could not be read */
  readonly diagnostics: readonly string[];
}

/**
 * list the visible execute-bound queue, retaining every entry that reads cleanly.
 *
 * a malformed heading or disposition block is reported against that entry alone. failing the whole
 * read would let one unrelated capture hide every queued sibling from init and recovery guidance.
 *
 * @param content - complete `USER-INBOX` content
 * @returns file-ordered entries plus per-entry diagnostics
 */
export function listExecuteBoundInboxEntries(content: string): ExecuteBoundInboxListing {
  const lines = content.split("\n");
  const located = locateInboxEntriesResilient(lines);
  const entries: ExecuteBoundInboxEntry[] = [];
  const diagnostics = [...located.diagnostics];
  for (const entry of located.entries) {
    try {
      if (executeBoundMark(lines, entry) !== null) {
        entries.push({ title: entry.title, sourceDigest: unboundDigest(lines, entry) });
      }
    } catch (error) {
      diagnostics.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { entries, diagnostics };
}

/** apply one all-or-nothing title/digest-qualified inbox mutation batch */
export function mutateInboxEntries(
  content: string,
  mutations: readonly InboxEntryMutation[],
): MutateInboxEntriesResult {
  const titles = mutations.map((mutation) => mutation.title.trim());
  if (new Set(titles).size !== titles.length) throw new Error("Duplicate INBOX.USER mutation title.");
  const lines = content.split("\n");
  const entries = locateInboxEntries(lines);
  const actions: Array<{
    entry: LocatedInboxEntry;
    mutation: InboxEntryMutation;
    mark: ReturnType<typeof executeBoundMark>;
  }> = [];
  const outcomes: InboxEntryMutationOutcome[] = [];

  for (const mutation of mutations) {
    const title = mutation.title.trim();
    const matches = entries.filter((entry) => entry.title === title);
    if (matches.length === 0) {
      if (mutation.kind === "remove") {
        outcomes.push({ title, state: "already-applied" });
        continue;
      }
      throw new Error(`Missing ${PERSONAL_INBOX_LABEL} entry '${title}'.`);
    }
    if (matches.length !== 1) {
      throw new InboxMutationConflictError(
        "duplicate-entry-title",
        `Duplicate ${PERSONAL_INBOX_LABEL} entry title '${title}'.`,
      );
    }
    const entry = matches[0] as LocatedInboxEntry;
    const mark = executeBoundMark(lines, entry);
    if (unboundDigest(lines, entry) !== mutation.sourceDigest) {
      throw new InboxMutationConflictError(
        "source-digest-changed",
        `INBOX.USER source digest changed for '${title}'.`,
      );
    }
    if (mutation.kind === "unmark" && mark === null) {
      outcomes.push({ title, state: "already-applied" });
      continue;
    }
    actions.push({ entry, mutation, mark });
    outcomes.push({ title, state: "applied" });
  }

  for (const { entry, mutation, mark } of actions.sort((left, right) => right.entry.start - left.entry.start)) {
    if (mutation.kind === "unmark") {
      lines.splice(entry.start + 1, mark?.insertedLineCount ?? 0);
    } else {
      lines.splice(entry.start, entry.end - entry.start);
    }
  }

  const postImage = lines.join("\n");
  return {
    content: postImage,
    digest: contentDigest(Buffer.from(postImage, "utf8")),
    changed: actions.length > 0,
    outcomes,
  };
}

/** whether a line ends an entry section or an entry block — the next `## ` heading or `---` rule */
function isSectionBoundary(line: string): boolean {
  const trimmed = line.trimEnd();
  return trimmed.startsWith("## ") || trimmed === "---";
}

/** whether a line opens an H3 managed-entry block */
function isEntryHeading(line: string): boolean {
  return /^###\s/.test(line);
}

/**
 * yield in-section managed-entry heading lines (and their indices).
 *
 * shared section-tracking for list and remove so `## ` / `---` / `###` rules stay
 * in one place.
 */
function* entryHeadingLines(
  lines: readonly string[],
): Generator<{ index: number; line: string }> {
  let entrySection: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const heading = line.trimEnd().match(/^## (.+)$/);
    if (heading) {
      const section = (heading[1] ?? "").trim();
      entrySection = ENTRY_SECTIONS.includes(section) ? section : null;
      continue;
    }
    if (line.trimEnd() === "---") {
      entrySection = null;
      continue;
    }
    if (entrySection === null || !isEntryHeading(line)) continue;
    yield { index: i, line };
  }
}

/**
 * remove the title-matched H3 entry from a `USER-INBOX` file.
 *
 * scans the `## Errand` and `## Work Unit` sections for the first entry whose bold
 * title equals `title` (whitespace-trimmed on both sides), then excises that
 * block — its heading through the blank lines before the next entry or the
 * section boundary. siblings and every other line stay byte-identical. when no
 * entry matches, the content is returned unchanged.
 *
 * @param content - the `USER-INBOX` file's full text
 * @param title - the entry's bold title (the interim slug key)
 * @returns the (possibly unchanged) content and whether a removal occurred
 */
export function removeInboxEntry(content: string, title: string): RemoveInboxEntryResult {
  return removeInboxEntryGeneration(content, title);
}

/**
 * remove only the exact inbox generation captured during adoption
 *
 * @param content - the `USER-INBOX` file's full text
 * @param entry - adopted title and source digest
 * @returns the targeted removal result; absence is an idempotent no-op
 */
export function removeInspectedInboxEntry(
  content: string,
  entry: Pick<InspectedInboxEntry, "title" | "sourceDigest">,
): RemoveInboxEntryResult {
  return removeInboxEntryGeneration(content, entry.title, entry.sourceDigest);
}

function removeInboxEntryGeneration(
  content: string,
  title: string,
  expectedSourceDigest?: CanonicalDigest,
): RemoveInboxEntryResult {
  const target = title.trim();
  const lines = content.split("\n");

  if (expectedSourceDigest !== undefined) {
    const matches = locateInboxEntries(lines).filter((entry) => entry.title === target);
    if (matches.length === 0) return { content, removed: false };
    if (matches.length !== 1) throw new Error(`Duplicate ${PERSONAL_INBOX_LABEL} entry title '${target}'.`);
    const entry = matches[0] as LocatedInboxEntry;
    if (unboundDigest(lines, entry) !== expectedSourceDigest) {
      throw new Error(`INBOX.USER source digest changed for '${target}'.`);
    }
    const kept = [...lines.slice(0, entry.start), ...lines.slice(entry.end)];
    return { content: kept.join("\n"), removed: true };
  }

  const entry = locateInboxEntries(lines).find((candidate) => candidate.title === target);
  if (entry === undefined) return { content, removed: false };
  const kept = [...lines.slice(0, entry.start), ...lines.slice(entry.end)];
  return { content: kept.join("\n"), removed: true };
}
