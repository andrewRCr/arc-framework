/** check that the source still stands as the mapping read it, then write a rewrite's edits a file at a time */

import { compareText } from "./arithmetic.js";
import { applyEdits, type SourceEdit, type SourceEdits } from "./source-edits.js";

/** the clone a rewrite is checked against, through Git, a port a test fakes */
export interface SourceTree {
  /** the commit the clone's head names now */
  head(): string;
  /**
   * the package-relative paths under the package's tests, and its Vitest config, that differ from a commit, a file the
   * commit lacks included; refuses a commit it cannot read
   */
  differences(commit: string): readonly string[];
}

/** the package's files as a rewrite reads and writes them */
export interface SourceFiles {
  /** a package-relative file's text, or undefined when there is no such file */
  read(path: string): string | undefined;
  /** replace a package-relative file's text whole */
  write(path: string, text: string): void;
}

/** what a rewrite checks and writes: the edits and the checkout's head they were made at, never a locating run's */
export interface RewriteInput extends Pick<SourceEdits, "readAt" | "edits"> {
  readonly tree: SourceTree;
  readonly files: SourceFiles;
}

/** how the source differs from what the edits were made from */
export type SourceDifference =
  | { readonly kind: "head"; readonly readAt: string; readonly head: string }
  | { readonly kind: "tree"; readonly files: readonly string[] }
  | { readonly kind: "text"; readonly file: string; readonly start: number; readonly end: number };

/** a rewrite's outcome: withheld whole, written whole, or stopped after some files were written */
export type RewriteOutcome =
  | { readonly outcome: "withheld"; readonly differences: readonly SourceDifference[] }
  | { readonly outcome: "written"; readonly written: readonly string[] }
  | { readonly outcome: "interrupted"; readonly written: readonly string[]; readonly unwritten: readonly string[];
    readonly failed: { readonly file: string; readonly reason: string } };

interface Inspected {
  readonly differences: readonly SourceDifference[];
  /** each edited file's text as the check read it */
  readonly texts: ReadonlyMap<string, string | undefined>;
}

function inspect({ tree, files, readAt, edits }: RewriteInput): Inspected {
  const head = tree.head();
  const changed = tree.differences(readAt);
  const texts = new Map<string, string | undefined>();
  for (const { file } of edits) if (!texts.has(file)) texts.set(file, files.read(file));
  const moved = edits.filter(({ file, start, end, oldText }) => {
    const text = texts.get(file);
    return text === undefined || end > text.length || text.slice(start, end) !== oldText;
  });
  return { texts, differences: [
    ...head === readAt ? [] : [{ kind: "head", readAt, head } as const],
    ...changed.length === 0 ? [] : [{ kind: "tree", files: [...changed] } as const],
    ...moved.map(({ file, start, end }) => ({ kind: "text", file, start, end }) as const),
  ] };
}

/** every way the head, the test tree or a file's text differs from what the edits were made from */
export function checkSourceEdits(input: RewriteInput): SourceDifference[] {
  return [...inspect(input).differences];
}

/** write every edit when the check finds no difference, each file's edits applied together and the file written whole */
export function writeSourceEdits(input: RewriteInput): RewriteOutcome {
  const { differences, texts } = inspect(input);
  if (differences.length > 0) return { outcome: "withheld", differences };
  const byFile = new Map<string, SourceEdit[]>();
  for (const edit of input.edits) byFile.set(edit.file, [...byFile.get(edit.file) ?? [], edit]);
  // every file's text is made before any is written, so edits that cannot apply together write nothing
  const made = [...byFile].sort(([left], [right]) => compareText(left, right))
    .map(([file, edits]) => ({ file, text: applyEdits(texts.get(file) ?? "", edits) }));
  const written: string[] = [];
  for (const { file, text } of made) {
    try {
      input.files.write(file, text);
    } catch (error) {
      return { outcome: "interrupted", written, unwritten: made.slice(written.length).map(entry => entry.file),
        failed: { file, reason: error instanceof Error ? error.message : String(error) } };
    }
    written.push(file);
  }
  return { outcome: "written", written };
}
