/** apply a derivation through the checkout's source, Git and run ports */

import { KNOWN_FAILURES_FILE, readKnownFailures, type KnownFailureEntry } from "../portability-known-failures.js";
import { checkFitSettings } from "./arithmetic.js";
import type { DerivationPort } from "./github.js";
import { FIT_PLATFORMS } from "./limits.js";
import { planRaises } from "./raise.js";
import { readDerivation, type DerivationReading } from "./reading.js";
import { outputDigest, recordRuns, type DerivationOutput } from "./record.js";
import { protectedBreaches, resolveReview } from "./reviewed-limits.js";
import { mapRows } from "./row-mapping.js";
import type { RunWindow } from "./runs.js";
import type { SourceChanges } from "./source-changes.js";
import { planSourceEdits, type SourceEdits } from "./source-edits.js";
import { indexTestSources } from "./source-index.js";
import { writeSourceEdits, type SourceFiles, type SourceTree } from "./source-writes.js";
import { readStops } from "./stops.js";
import { readTableFile, requireTableSettings, TABLE_FILE, toTimeLimitFitSettings, toTimeLimitTable, writeTableFile,
  type DerivationRecord, type DerivationTableFile } from "./table-file.js";
import type { TestSourcePort } from "./test-sources.js";

/** the run options for a derivation that writes */
export type WriteOptions = Omit<RunWindow, "nights"> & { readonly nights?: number };

/** the inputs and writer for the checkout */
export interface DerivationPorts {
  readonly runs: DerivationPort;
  readonly source: TestSourcePort;
  readonly defaultExclude: readonly string[];
  readonly tree: SourceTree;
  readonly changes: SourceChanges;
  readonly files: SourceFiles;
}

/** why a derivation stopped and what it listed */
export interface DerivationStop {
  readonly status: "stopped";
  readonly reason: string;
  readonly lists: readonly unknown[];
}

function stopped(reason: string, lists: readonly unknown[] = []): DerivationStop {
  return { status: "stopped", reason, lists };
}

/** read the package's known failures, or give the repair needed to read them */
export function readCheckoutKnownFailures(files: Pick<SourceFiles, "read">): readonly KnownFailureEntry[] {
  const text = files.read(KNOWN_FAILURES_FILE);
  if (text === undefined) throw new Error(`Cannot read ${KNOWN_FAILURES_FILE}. Restore the list and retry.`);
  const list = readKnownFailures(text);
  if (list.ok) return list.entries;
  throw new Error(`Cannot read ${KNOWN_FAILURES_FILE}: ${list.problems.join("; ")}. Repair the list and retry.`);
}

/** a derivation that has listings but leaves the prior table and its record intact */
export interface UnchangedDerivation {
  readonly status: "unchanged";
  readonly written: readonly [];
  readonly record: DerivationRecord;
  readonly lists: readonly unknown[];
}

/** a successful write, with the package's changed files and the table's new record */
export interface WrittenDerivation {
  readonly status: "written";
  readonly written: readonly string[];
  readonly record: DerivationRecord;
  readonly lists: readonly unknown[];
}

/** the complete output and source edits ready to write or compare in memory */
export interface PreparedDerivation {
  readonly status: "ready";
  readonly output: DerivationOutput;
  readonly edits: SourceEdits;
}

/** the inputs to computing a derivation after its runs have been read */
export interface DerivationInput {
  readonly table: DerivationTableFile;
  readonly reading: DerivationReading;
  readonly readAt: string;
  readonly locatingRunId?: string;
}

/** compute the write against a reading and the source, without changing any file */
export function computeDerivation({ table, reading, readAt, locatingRunId }: DerivationInput,
  { source, changes, defaultExclude }: Pick<DerivationPorts, "source" | "changes" | "defaultExclude">):
  PreparedDerivation | UnchangedDerivation | DerivationStop {
  const settings = toTimeLimitFitSettings(requireTableSettings(table.settings));
  const index = indexTestSources({ port: source, table, defaultExclude });
  const mapping = mapRows({ reading, index, changes,
    ...locatingRunId === undefined ? {} : { locatingRunId } });
  const reviewed = resolveReview(table, index, mapping);
  if (reviewed.unresolved.length > 0) {
    return stopped("Some reviewed references have no unique declaration. Fix the references or restore their declarations "
      + "and retry.", reviewed.unresolved);
  }
  const prior = toTimeLimitTable(table);
  const breaches = protectedBreaches(prior, reviewed);
  if (breaches.length > 0) {
    return stopped("The prior table breaks a floor or ordered pair. Restore the protected limits and retry.", breaches);
  }
  const { declarations, pairs } = reviewed;
  const plan = planRaises({ table: prior, settings, cases: reading.cases, declarations, pairs,
    nameClass: linuxMs => `derived${linuxMs}ms` });
  const stops = readStops({ ...reading, margin: settings.margin, declarations, plan });
  const edits = planSourceEdits({ plan, mapping, index, port: source, table: prior, readAt });
  const lists = [...mapping.listings, ...plan.listed, ...stops.flagged, ...stops.listed, ...stops.held, ...edits.listed];
  if (edits.edits.length === 0 && FIT_PLATFORMS.every(platform => plan.factors[platform] === table.factors[platform])) {
    return { status: "unchanged", written: [], record: table.derivation, lists };
  }
  const rewritten = new Map(edits.rewritten.map(({ id, className }) => [id, className]));
  const after = declarations.map(declaration => ({
    ...declaration, className: rewritten.get(declaration.id) ?? declaration.className,
  }));
  const next = { ...table, classes: { ...table.classes, ...Object.fromEntries(edits.added.map(({ name, linuxMs }) => [name, linuxMs])) },
    factors: plan.factors, derivation: { sourceRevision: readAt, ...recordRuns(reading.runs, mapping.locatingRun), outputDigest: null } };
  // an edit the source planner lists can be the outer raise that another change needs
  const broken = protectedBreaches(toTimeLimitTable(next), { ...reviewed, declarations: after });
  if (broken.length > 0 || plan.listed.some(({ kind }) => kind === "class-over-ceiling")) {
    return stopped("The proposed write breaks a floor, pair or ceiling. Repair the listed limits and retry.", [...lists, ...broken]);
  }
  const output = { table: next, classes: after.map(({ id, className }) => ({ id, className })), lists };
  return { status: "ready", output: { ...output,
    table: { ...next, derivation: { ...next.derivation, outputDigest: outputDigest(output) } } }, edits };
}

function applyPrepared({ output: { table, lists }, edits }: PreparedDerivation, { tree, files }: DerivationPorts):
  WrittenDerivation | DerivationStop {
  const text = writeTableFile(table);
  const result = writeSourceEdits({ ...edits, tree, files });
  if (result.outcome === "withheld") {
    return stopped("The checkout differs from the source revision read. Restore a clean checkout and retry.",
      [...lists, ...result.differences]);
  }
  if (result.outcome === "interrupted") {
    return stopped(`Could not write ${result.failed.file}. Restore the files changed by this run and retry.`, [...lists, result]);
  }
  try {
    files.write(TABLE_FILE, text);
  } catch (error) {
    return stopped(`Could not write ${TABLE_FILE}. Restore the files changed by this run and retry. ${String(error)}`,
      [...lists, { kind: "write-interrupted", written: result.written, failed: TABLE_FILE }]);
  }
  return { status: "written", written: [...result.written, TABLE_FILE], record: table.derivation, lists };
}

/** read and apply the raises from the requested run window */
export function deriveAndWrite(options: WriteOptions, ports: DerivationPorts): WrittenDerivation | UnchangedDerivation | DerivationStop {
  if (options.nights !== undefined) {
    return stopped("Cannot use --nights with --write. Set nights in the table, omit --nights and retry.");
  }
  try {
    const { files, tree, runs } = ports;
    const readAt = tree.head();
    const text = files.read(TABLE_FILE);
    if (text === undefined) return stopped(`Cannot read ${TABLE_FILE}. Restore the table and retry.`);
    const table = readTableFile(text, TABLE_FILE);
    const settings = requireTableSettings(table.settings);
    checkFitSettings(toTimeLimitFitSettings(settings));
    const reading = readDerivation({ ...options, nights: settings.nights }, readCheckoutKnownFailures(files), runs);
    const computed = computeDerivation({ ...options, table, reading, readAt }, ports);
    return computed.status === "ready" ? applyPrepared(computed, ports) : computed;
  } catch (error) {
    return stopped(error instanceof Error ? error.message : String(error));
  }
}
