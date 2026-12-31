/** apply a derivation through the checkout's source, Git and run ports */

import { KNOWN_FAILURES_FILE, readKnownFailures, type KnownFailureEntry } from "../portability-known-failures.js";
import { TIME_LIMIT_LIFT_MULTIPLIER, type TimeLimitTable } from "../test-cost/time-limit.js";
import { checkFitSettings, FACTOR_PLATFORM, type FactorPlatform, type TimeLimitFitSettings } from "./arithmetic.js";
import type { ComeDownDeclaration } from "./come-down.js";
import { scanClassCalls } from "./class-calls.js";
import { declarationSites, spotId } from "./declarations.js";
import { collectCaseStopLists, collectComeDownList, collectPlanLists, reportLists } from "./derivation-lists.js";
import { finishedSetupBound } from "./finished-setups.js";
import { planFirstDerivation, type FirstDerivationInput, type FirstDerivationListing,
  type FirstDerivationResult, type FirstDerivationSite } from "./first-derivation.js";
import type { DerivationPort } from "./github.js";
import type { LimitSite, LimitSource } from "./limit-sources.js";
import { FIT_PLATFORMS, limitsOf, type PlatformLimits } from "./limits.js";
import type { DerivationLists } from "./output-lists.js";
import type { Listed } from "./plan.js";
import { planRaises } from "./raise.js";
import { readDerivation, type DerivationReading } from "./reading.js";
import { outputDigest, recordRuns, type DerivationOutput } from "./record.js";
import { declarationReference } from "./references.js";
import { protectedBreaches, resolveReview, type ReviewedLimits } from "./reviewed-limits.js";
import { mapRows, type MappedDeclaration, type RowMapping } from "./row-mapping.js";
import type { RunWindow } from "./runs.js";
import type { CaseKey } from "./slowest.js";
import type { SourceChanges } from "./source-changes.js";
import { planSourceEdits, type SourceEditInput, type SourceEdits } from "./source-edits.js";
import { indexTestSources, type TestSourceIndex } from "./source-index.js";
import { writeSourceEdits, type SourceFiles, type SourceTree } from "./source-writes.js";
import { readTableFile, requireTableSettings, TABLE_FILE, toTimeLimitFitSettings, toTimeLimitTable, writeTableFile,
  type DerivationRecord, type DerivationTableFile } from "./table-file.js";
import type { TestSourcePort } from "./test-sources.js";
import type { VitestProject } from "./vitest-projects.js";

/** the run options for a derivation that writes */
export type WriteOptions = Omit<RunWindow, "nights"> & {
  readonly nights?: number;
  readonly first?: boolean;
  readonly liftCapMs?: number;
};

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
  readonly lists: Readonly<DerivationLists>;
}

/** return a stop with the evidence collected by that point */
export function stopped(reason: string, lists: Readonly<DerivationLists> = {}, conflicts?: readonly unknown[]): DerivationStop {
  if (lists.comeDown !== undefined || lists.reached?.comeDown !== undefined) {
    const other = { ...lists };
    const reached = { ...lists.reached };
    delete other.comeDown;
    delete reached.comeDown;
    if (Object.keys(reached).length > 0) other.reached = reached;
    else delete other.reached;
    lists = other;
  }
  if (conflicts === undefined) return { status: "stopped", reason, lists };
  const withRefusal = lists.conflicts === undefined
    ? { ...lists, reached: { ...lists.reached, conflicts: [...lists.reached?.conflicts ?? [], ...conflicts] } }
    : { ...lists, conflicts: [...lists.conflicts, ...conflicts] };
  return { status: "stopped", reason, lists: withRefusal };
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
  readonly runsRead: readonly Pick<DerivationReading["runs"][number], "id" | "attempt">[];
  readonly record: DerivationRecord;
  readonly lists: Readonly<DerivationLists>;
}

/** a successful write, with the package's changed files and the table's new record */
export interface WrittenDerivation {
  readonly status: "written";
  readonly written: readonly string[];
  readonly record: DerivationRecord;
  readonly lists: Readonly<DerivationLists>;
}

/** a computed write's lists, with the files it would change, from a run that writes nothing */
export interface ListedDerivation {
  readonly status: "listed";
  readonly written: readonly [];
  readonly wouldWrite: readonly string[];
  readonly runsRead: UnchangedDerivation["runsRead"];
  readonly lists: Readonly<DerivationLists>;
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
  readonly liftCaps?: ReadonlyMap<string, number>;
  readonly knownFailures?: readonly KnownFailureEntry[];
}

/** compute the write against a reading and the source, without changing any file */
export function computeDerivation(input: DerivationInput,
  { source, changes, defaultExclude }: Pick<DerivationPorts, "source" | "changes" | "defaultExclude">):
  PreparedDerivation | UnchangedDerivation | DerivationStop {
  const { table, reading, locatingRunId } = input;
  const lists = reportLists(reading);
  try {
    const settings = toTimeLimitFitSettings(requireTableSettings(table.settings));
    const index = indexTestSources({ port: source, table, defaultExclude });
    const mapping = mapRows({ reading, index, changes,
      ...locatingRunId === undefined ? {} : { locatingRunId } });
    lists.unmapped = mapping.listings;
    const reviewed = resolveReview(table, index, mapping);
    if (reviewed.unresolved.length > 0) {
      return stopped("Some reviewed references have no unique declaration. Fix the references or restore their declarations "
        + "and retry.", lists, reviewed.unresolved);
    }
    const context = { input, settings, mapping, index, reviewed, source, lists };
    return table.derivation.sourceRevision === null ? prepareFirst(context) : prepareRaises(context);
  } catch (error) {
    return stopped(error instanceof Error ? error.message : String(error), lists);
  }
}

interface DerivationContext {
  readonly input: DerivationInput;
  readonly settings: TimeLimitFitSettings;
  readonly mapping: RowMapping;
  readonly index: TestSourceIndex;
  readonly reviewed: ReviewedLimits;
  readonly source: TestSourcePort;
  readonly lists: ReturnType<typeof reportLists>;
}

function recordedOutput({ input: { reading, readAt, liftCaps }, mapping, lists }: DerivationContext,
  next: DerivationTableFile, classes: DerivationOutput["classes"],
  edits: SourceEdits): PreparedDerivation {
  const derivation = { sourceRevision: readAt, ...recordRuns(reading.runs, mapping.locatingRun, liftCaps), outputDigest: null };
  const output = { table: { ...next, derivation }, classes, lists };
  return { status: "ready", output: { ...output,
    table: { ...next, derivation: { ...derivation, outputDigest: outputDigest(output) } } }, edits };
}

function afterPlacements(site: MappedDeclaration, applied: ComeDownDeclaration,
  placed: ReadonlyMap<string, string>): ComeDownDeclaration[] {
  if (site.kind !== "default" || placed.size === 0) return [applied];
  const explicit: ComeDownDeclaration[] = [];
  const inherited: CaseKey[] = [];
  for (const { registration, cases } of site.calls) {
    const className = placed.get(registration);
    const [first] = cases;
    if (className === undefined || first === undefined) inherited.push(...cases);
    else explicit.push({ id: registration, kind: "case", className, cases,
      reference: { kind: "call", file: first.file, cases: cases.map(({ fullName }) => fullName) } });
  }
  return [{ ...applied, cases: inherited }, ...explicit];
}

function collectLowerings({ input: { reading, knownFailures = [], table: before }, mapping, lists, settings, index,
  reviewed }: DerivationContext, table: TimeLimitTable, edits: SourceEdits): void {
  const rewritten = new Map(edits.rewritten.map(({ id, className }) => [id, className]));
  const placed = new Map(edits.placedDefaults?.map(({ registration, className }) => [registration, className]));
  const floors = new Map(reviewed.declarations.map(({ id, floors: limits }) => [id, limits ?? {}]));
  const declarations = mapping.declarations.flatMap(site => {
    const className = rewritten.get(site.id);
    const folded = before.derivation.sourceRevision === null && className !== undefined;
    const windowsMultiplier = site.nested === undefined || folded ? undefined
      : site.nested.effectiveMs.win32 / limitsOf(before, site.className).win32;
    const named = declarationReference(site);
    const applied = { ...site, className: className ?? site.className, floors: floors.get(site.id) ?? {},
      ..."reference" in named ? named : {},
      ...windowsMultiplier === undefined ? {} : { windowsMultiplier },
    };
    return afterPlacements(site, applied, placed);
  });
  collectComeDownList(lists, { table, settings, declarations, reading, held: lists.held, mapping,
    knownFailures, index, pairs: reviewed.pairs });
}

function prepareRaises(context: DerivationContext): PreparedDerivation | UnchangedDerivation | DerivationStop {
  const { input: { table, reading, readAt }, settings, index, mapping, reviewed, source, lists } = context;
  const prior = toTimeLimitTable(table);
  const breaches = protectedBreaches(prior, reviewed);
  if (breaches.length > 0) {
    return stopped("The prior table breaks a floor or ordered pair. Restore the protected limits and retry.", lists, breaches);
  }
  const { declarations, pairs } = reviewed;
  const plan = planRaises({ table: prior, settings, cases: reading.cases, declarations, pairs,
    nameClass: linuxMs => `derived${linuxMs}ms` });
  lists.other = [];
  collectPlanLists(lists, mapping, plan.listed);
  collectCaseStopLists(lists, reading, settings.margin, declarations, plan.listed);
  const edits = planSourceEdits({ plan, mapping, index, port: source, table: prior, readAt });
  lists.unmapped = [...lists.unmapped ?? [], ...edits.listed];
  if (edits.edits.length === 0 && FIT_PLATFORMS.every(platform => plan.factors[platform] === table.factors[platform])) {
    collectLowerings(context, prior, edits);
    return { status: "unchanged", written: [], record: table.derivation, lists,
      runsRead: reading.runs.map(({ id, attempt }) => ({ id, attempt })) };
  }
  const rewritten = new Map(edits.rewritten.map(({ id, className }) => [id, className]));
  const after = declarations.map(declaration => ({
    ...declaration, className: rewritten.get(declaration.id) ?? declaration.className,
  }));
  const next = { ...table, classes: { ...table.classes, ...Object.fromEntries(edits.added.map(({ name, linuxMs }) => [name, linuxMs])) },
    factors: plan.factors };
  // an edit the source planner lists can be the outer raise that another change needs
  const broken = protectedBreaches(toTimeLimitTable(next), { ...reviewed, declarations: after });
  if (broken.length > 0 || plan.listed.some(({ kind }) => kind === "class-over-ceiling")) {
    return stopped("The proposed write breaks a floor, pair or ceiling. Repair the listed limits and retry.", lists, broken);
  }
  collectLowerings(context, toTimeLimitTable(next), edits);
  return recordedOutput(context, next, after.map(({ id, className }) => ({ id, className })), edits);
}

type DefaultOption = Extract<FirstDerivationSite, { kind: "default" }>["option"];

function classSpot(source: LimitSite | LimitSource): string | undefined {
  if (source.kind === "class") return spotId(source.call);
  if (source.kind === "nested") return spotId(source.inner);
  return undefined;
}

function projectDefaults(projects: readonly VitestProject[]): ReadonlyMap<string, DefaultOption> {
  const defaults = new Map<string, DefaultOption>();
  for (const { testTimeout, hookTimeout } of projects) {
    const options = { testTimeout, hookTimeout };
    for (const option of ["testTimeout", "hookTimeout"] as const) {
      const limit = options[option];
      const candidates = limit.kind === "candidates" ? limit.candidates : [limit];
      for (const site of candidates) {
        const id = classSpot(site);
        if (id !== undefined) defaults.set(id, option);
      }
    }
  }
  return defaults;
}

function hookToday(source: LimitSource | undefined, table: TimeLimitTable): PlatformLimits | undefined {
  if (source?.kind === "class") return limitsOf(table, source.call.className);
  if (source?.kind === "nested") return source.effectiveMs;
  if (source?.kind === "checked" && source.valueMs !== undefined) {
    const ms = source.valueMs;
    return { linux: ms, win32: ms, darwin: ms };
  }
  return undefined;
}

function setupLimits({ registrations }: TestSourceIndex, table: TimeLimitTable): ReadonlyMap<string, PlatformLimits> {
  const hookLimits = new Map<string, PlatformLimits>();
  for (const { id, kind, limit, inherits } of registrations) {
    if (kind !== "hook") continue;
    const today = hookToday(limit?.source ?? (inherits?.from === "default" ? inherits.source : undefined), table);
    if (today !== undefined) hookLimits.set(id, today);
  }
  return hookLimits;
}

function liftedPasses({ rows }: DerivationReading, id: string): Partial<Record<FactorPlatform, CaseKey[]>> {
  const passing: Partial<Record<FactorPlatform, CaseKey[]>> = {};
  for (const { runId, status, platform, file, fullName } of rows) {
    if (runId === id && status === "passed") (passing[FACTOR_PLATFORM[platform]] ??= []).push({ file, fullName });
  }
  return passing;
}

function liftedBounds({ input: { reading, liftCaps }, index, mapping, lists }: DerivationContext,
  table: TimeLimitTable): Readonly<Partial<PlatformLimits>> {
  const hookLimits = setupLimits(index, table);
  const caseCalls = mapping.declarations.flatMap(({ calls }) => calls);
  const bound: Partial<Record<FactorPlatform, number>> = {};
  for (const { id, kind } of reading.runs) {
    if (kind !== "lifted") continue;
    const liftCapMs = liftCaps?.get(id);
    if (liftCapMs === undefined) throw new Error(`Lifted run ${id} has no recorded lift cap. Restore the cap in the `
      + "record or derive with --lift-cap <ms> and retry.");
    const result = finishedSetupBound({ registrations: index.registrations, caseCalls,
      passing: liftedPasses(reading, id), hookLimits,
      multiplier: TIME_LIMIT_LIFT_MULTIPLIER, liftCapMs });
    for (const platform of FIT_PLATFORMS) {
      const ms = result.bound[platform];
      if (ms !== undefined) bound[platform] = Math.max(bound[platform] ?? 0, ms);
    }
    if (result.listed.length > 0) {
      const reached = lists.reached ??= {};
      reached.other = [...reached.other ?? [], ...result.listed];
    }
  }
  return bound;
}

function finalClassCeiling(table: TimeLimitTable, ceilingMs: number): Listed[] {
  return Object.keys(table.classes).flatMap(className => {
    const limits = limitsOf(table, className);
    return FIT_PLATFORMS.filter(platform => limits[platform] > ceilingMs)
      .map(platform => ({ kind: "class-over-ceiling", className, platform, limitMs: limits[platform], ceilingMs }));
  });
}

function firstBreaches(next: DerivationTableFile, reviewed: ReviewedLimits,
  declarations: ReviewedLimits["declarations"], retainedNested: ReadonlySet<string>, ceilingMs: number): Listed[] {
  const table = toTimeLimitTable(next);
  // the first planner already checks constraints involving a retained wrapper with its Windows allowance
  const ordinary = (side: string | object): boolean => typeof side !== "string" || !retainedNested.has(side);
  return [...protectedBreaches(table, { ...reviewed,
    declarations: declarations.map(declaration => ordinary(declaration.id) ? declaration : { ...declaration, floors: {} }),
    pairs: reviewed.pairs.filter(({ outer, inner }) => ordinary(outer) && ordinary(inner)),
  }), ...finalClassCeiling(table, ceilingMs)];
}

function firstSourcePlan(input: FirstDerivationInput,
  initial: Extract<FirstDerivationResult, { status: "ready" }>, source: Omit<SourceEditInput, "plan">,
  { lists, mapping }: DerivationContext): { readonly edits: SourceEdits; readonly final: FirstDerivationResult } {
  const edit = (listed: readonly FirstDerivationListing[]): SourceEdits => {
    const edits = planSourceEdits({ ...source, plan: { raises: initial.writes, listed } });
    collectPlanLists(lists, mapping, listed, edits.listed);
    return edits;
  };
  const check = (edits: SourceEdits): FirstDerivationResult => {
    const final = planFirstDerivation({ ...input, sourceEdits: {
      unwritten: new Set(edits.unwritten), placedDefaultClasses: edits.placedDefaultClasses ?? [],
    } });
    collectPlanLists(lists, mapping, final.status === "stopped" ? [...final.listed, ...final.causes] : final.listed, edits.listed);
    return final;
  };
  const edits = edit(initial.listed);
  const final = check(edits);
  // a refused default can expose a case that fit the proposed default but needs an explicit limit under the retained one
  if (final.status === "ready" && final.listed.some(item => item.kind === "default-case" && edits.unwritten?.includes(item.id))) {
    const revised = edit(final.listed);
    return { edits: revised, final: check(revised) };
  }
  return { edits, final };
}

function prepareFirst(context: DerivationContext): PreparedDerivation | DerivationStop {
  const { input: { table, reading, readAt }, settings, mapping, index, reviewed, source, lists } = context;
  const prior = toTimeLimitTable(table);
  const scanned = scanClassCalls({ port: source, table: prior, covered: declarationSites(index).sites });
  if (scanned.listed.length > 0) (lists.reached ??= {}).other = scanned.listed;
  const defaults = projectDefaults(index.projects ?? []);
  const floors = new Map(reviewed.declarations.map(({ id, floors: limits }) => [id, limits ?? {}]));
  const sites = [...mapping.declarations.map((declaration): FirstDerivationSite => {
    const { id, kind, nested } = declaration;
    const base = { ...declaration, floors: floors.get(id) ?? {}, today: nested?.effectiveMs ?? limitsOf(prior, declaration.className) };
    const option = defaults.get(id);
    return option === undefined ? { ...base, kind: kind === "default" ? "helper" : kind } : { ...base, kind: "default", option };
  }), ...scanned.sites];
  const hookBound = liftedBounds(context, prior);
  lists.other = lists.reached?.other ?? [];
  delete lists.reached?.other;
  const input = { table: prior, settings, cases: reading.cases, sites, pairs: reviewed.pairs, hookBound };
  const plan = planFirstDerivation(input);
  const reason = "The proposed first derivation breaks a floor, pair or ceiling. Repair the listed limits and retry.";
  if (plan.status === "stopped") {
    collectPlanLists(lists, mapping, [...plan.listed, ...plan.causes]);
    collectCaseStopLists(lists, reading, settings.margin, reviewed.declarations, plan.listed);
    return stopped(reason, lists);
  }
  const declarations = [...mapping.declarations, ...scanned.sites];
  collectPlanLists(lists, mapping, plan.listed);
  const { edits, final } = firstSourcePlan(input, plan,
    { mapping: { declarations }, index, port: source, table: prior, readAt, firstDerivation: true }, context);
  collectCaseStopLists(lists, reading, settings.margin, reviewed.declarations, final.listed);
  if (final.status === "stopped") return stopped(reason, lists);
  const rewritten = new Map(edits.rewritten.map(({ id, className }) => [id, className]));
  const after = sites.map(site => ({ ...site, className: rewritten.get(site.id) ?? site.className }));
  const retained = new Set(final.unwritten.map(({ id }) => id));
  const retainedNested = new Set(declarations.filter(({ id, nested }) => retained.has(id) && nested !== undefined).map(({ id }) => id));
  const hookClass = final.hookClass === null ? null : { className: final.hookClass, revision: readAt };
  const next = { ...table, classes: { ...final.classes }, factors: final.factors, hookClass };
  const breaches = firstBreaches(next, reviewed, after, retainedNested, settings.ceilingMs);
  if (breaches.length > 0) return stopped(reason, lists, breaches);
  collectLowerings(context, toTimeLimitTable(next), edits);
  return recordedOutput(context, next, after.map(({ id, className }) => ({ id, className })), edits);
}

function applyPrepared({ output: { table, lists }, edits }: PreparedDerivation, { tree, files }: DerivationPorts):
  WrittenDerivation | DerivationStop {
  let text: string;
  let result: ReturnType<typeof writeSourceEdits>;
  try {
    text = writeTableFile(table);
    result = writeSourceEdits({ ...edits, tree, files });
  } catch (error) {
    return stopped(error instanceof Error ? error.message : String(error), lists);
  }
  if (result.outcome === "withheld") {
    return stopped("The checkout differs from the source revision read. Restore a clean checkout and retry.",
      lists, result.differences);
  }
  if (result.outcome === "interrupted") {
    return stopped(`Could not write ${result.failed.file}. Restore the files changed by this run and retry.`, lists, [result]);
  }
  try {
    files.write(TABLE_FILE, text);
  } catch (error) {
    return stopped(`Could not write ${TABLE_FILE}. Restore the files changed by this run and retry. ${String(error)}`,
      lists, [{ kind: "write-interrupted", written: result.written, failed: TABLE_FILE }]);
  }
  return { status: "written", written: [...result.written, TABLE_FILE], record: table.derivation, lists };
}

type RunMode = "write" | "lists";

function writeModeError(table: DerivationTableFile, options: WriteOptions, mode: RunMode): string | undefined {
  const first = table.derivation.sourceRevision === null;
  // a run that writes nothing needs no confirmation that it is the first write
  if (mode === "write" && (options.first === true) !== first) {
    return first ? "This table has never been derived. Use --write --first and retry."
      : "This table has already been derived. Use --write without --first and retry.";
  }
  const lifted = options.namedRuns?.some(({ kind }) => kind === "lifted") === true;
  const { liftCapMs } = options;
  if (lifted && first && liftCapMs === undefined) {
    return "A lifted run needs its cap for the first derivation. Pass --lift-cap <ms> and retry.";
  }
  if (liftCapMs !== undefined && (!lifted || !Number.isSafeInteger(liftCapMs) || liftCapMs <= 0)) {
    return "Pass --lift-cap <ms> as a positive whole number of milliseconds with --lifted <run-id>.";
  }
  return undefined;
}

interface ComputedRun {
  readonly computed: PreparedDerivation | UnchangedDerivation | DerivationStop;
  readonly reading?: DerivationReading;
}

function readAndCompute(options: WriteOptions, ports: DerivationPorts, mode: RunMode): ComputedRun {
  if (options.nights !== undefined) {
    return { computed: stopped(`Cannot use --nights with --${mode}. Set nights in the table, omit --nights and retry.`) };
  }
  const { files, tree, runs } = ports;
  const text = files.read(TABLE_FILE);
  if (text === undefined) return { computed: stopped(`Cannot read ${TABLE_FILE}. Restore the table and retry.`) };
  const table = readTableFile(text, TABLE_FILE);
  const refusal = writeModeError(table, options, mode);
  if (refusal !== undefined) return { computed: stopped(refusal) };
  const readAt = tree.head();
  if (files.read(TABLE_FILE) !== text) {
    return { computed: stopped(`The checkout's ${TABLE_FILE} changed during the read. Restore a clean checkout and retry.`) };
  }
  const settings = requireTableSettings(table.settings);
  checkFitSettings(toTimeLimitFitSettings(settings));
  const knownFailures = readCheckoutKnownFailures(files);
  const reading = readDerivation({ ...options, nights: settings.nights }, knownFailures, runs);
  const cap = options.liftCapMs;
  const liftCaps = new Map((options.namedRuns ?? []).flatMap(({ id, kind }) =>
    kind === "lifted" && cap !== undefined ? [[id, cap] as const] : []));
  return { computed: computeDerivation({ ...options, table, reading, readAt, liftCaps, knownFailures }, ports), reading };
}

/** read and apply a derivation from the requested run window */
export function deriveAndWrite(options: WriteOptions, ports: DerivationPorts): WrittenDerivation | UnchangedDerivation | DerivationStop {
  try {
    const { computed } = readAndCompute(options, ports, "write");
    return computed.status === "ready" ? applyPrepared(computed, ports) : computed;
  } catch (error) {
    return stopped(error instanceof Error ? error.message : String(error));
  }
}

/** read and compute a derivation from the requested run window and return its lists, writing no file */
export function deriveLists(options: WriteOptions, ports: DerivationPorts): ListedDerivation | UnchangedDerivation | DerivationStop {
  try {
    const { computed, reading } = readAndCompute(options, ports, "lists");
    if (computed.status !== "ready") return computed;
    const sources = [...new Set(computed.edits.edits.map(({ file }) => file))].sort();
    return { status: "listed", written: [], wouldWrite: [...sources, TABLE_FILE],
      runsRead: (reading?.runs ?? []).map(({ id, attempt }) => ({ id, attempt })), lists: computed.output.lists };
  } catch (error) {
    return stopped(error instanceof Error ? error.message : String(error));
  }
}
