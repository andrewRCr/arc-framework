/** map each row of a reading, through one locating run, to the declaration its source establishes, or list it */

import { compareText } from "./arithmetic.js";
import type { LimitDeclaration } from "./classes.js";
import { declarationSites, siteKind, type DeclarationSite, type DeclarationSites } from "./declarations.js";
import type { ClassCall } from "./limit-sources.js";
import type { PlatformLimits } from "./limits.js";
import { checkRowMapping } from "./mapping-check.js";
import type { DerivationReading, RunRead } from "./reading.js";
import type { ReportRow } from "./samples.js";
import type { CaseKey } from "./slowest.js";
import type { SourceChanges } from "./source-changes.js";
import type { Registration, TestSourceIndex } from "./source-index.js";
import type { SourceSpot } from "./source-modules.js";

/** what the mapping reads */
export interface RowMappingInput {
  readonly reading: Pick<DerivationReading, "runs" | "rows">;
  /** the source as the derivation reads it */
  readonly index: TestSourceIndex;
  /** which files differ between the locating run's head and the source the index read */
  readonly changes: SourceChanges;
  /** the run whose rows locate every row, one of the runs read; else the newest night read */
  readonly locatingRunId?: string;
}

/** a registration that reaches a declaration, with the cases mapped through it */
export interface DeclarationCall {
  readonly registration: string;
  readonly cases: readonly CaseKey[];
}

/** a declaration as the fit takes it, with where its class is set and what reaches it */
export interface MappedDeclaration extends LimitDeclaration {
  /** the class call that sets its class */
  readonly call: ClassCall;
  /** the `nestedRunLimit` call that scales it, with today's effective limit on each platform, its Windows allowance included */
  readonly nested?: { readonly outer: SourceSpot; readonly effectiveMs: PlatformLimits };
  /** the named binding whose initializer holds its class call */
  readonly binding?: { readonly file: string; readonly name: string };
  /** for a project default, the projects whose default it is */
  readonly projects: readonly string[];
  /** each case or wrapper registration rows were mapped through to it, with that call's cases kept together */
  readonly calls: readonly DeclarationCall[];
  /** whether a listing holds it from any lowering */
  readonly held: boolean;
}

/** what a listing is about: the source changed, the row's location, its limit's source, a binding, or a use */
export type ListingKind = "changed" | "location" | "source" | "binding" | "use";

/** why a row or a declaration is listed */
export type ListingReason =
  /** the row's file, or a file its declaration is read from, differs between the locating run's head and the source */
  | "file-changed" | "source-changed"
  /** the locating run holds no row of its name, rows of it at several locations, or only rows with no location */
  | "absent" | "several-locations" | "unlocated"
  /** its location names no file, a place outside its file, no call, several calls, a call that registers nothing known, or no case */
  | "no-file" | "outside-file" | "no-call" | "ambiguous" | "unrecognized-call" | "not-a-case"
  /** its limit is one a test checks, a choice among classes, unresolved, or inherited from what the index cannot settle */
  | "checked" | "candidates" | "unresolved" | "inheritance"
  /** its declaration's binding serves more than cases and suites, or its uses take it in different forms */
  | "mixed"
  /** a registration that reaches the declaration has no row mapped through it */
  | "unmapped";

/** a row of the reading, by run, archive and its place among the archive's rows */
export type RowRef = Pick<ReportRow, "runId" | "platform" | "artifactName" | "row">;

/** a row name or a declaration listed for a session instead of written */
export interface MappingListing {
  readonly kind: ListingKind;
  readonly reason: ListingReason;
  readonly detail?: string;
  /** listings of one group are read together: one family, file, conditional or declaration */
  readonly group: string;
  readonly file: string;
  /** a listed row name's full name; a listed declaration has none */
  readonly fullName?: string;
  /** the rows of the reading it lists */
  readonly origins: readonly RowRef[];
  /** the sources it could map to: locations, registrations, sites, callees or changed files, by reason */
  readonly candidates: readonly string[];
  /** the declarations it holds from any lowering */
  readonly holds: readonly string[];
}

/** every row of a reading mapped to one declaration or listed, through one locating run */
export interface RowMapping {
  readonly locatingRun: RunRead;
  /** every declaration the source makes, by ID */
  readonly declarations: readonly MappedDeclaration[];
  /** by group, kind, reason, file and full name */
  readonly listings: readonly MappingListing[];
}

interface KeyRows extends CaseKey {
  readonly rows: ReportRow[];
}

interface Listed {
  readonly kind: ListingKind;
  readonly reason: ListingReason;
  readonly detail?: string;
  readonly group?: string;
  readonly candidates: readonly string[];
  readonly holds: readonly string[] | "file";
}

type Outcome = { readonly registration: string; readonly site: string } | Listed;

interface Draft {
  readonly key: KeyRows;
  readonly outcome: Outcome;
  readonly depends: readonly string[];
}

interface Context {
  readonly index: TestSourceIndex;
  readonly sites: DeclarationSites;
  readonly byFile: ReadonlyMap<string, readonly Registration[]>;
}

function unique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort(compareText);
}

function keyOf({ file, fullName }: CaseKey): string {
  return JSON.stringify([file, fullName]);
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const found = groups.get(key(item));
    if (found === undefined) groups.set(key(item), [item]);
    else found.push(item);
  }
  return groups;
}

// run IDs grow with time, so the newest night has the highest
function newer(left: RunRead, right: RunRead): RunRead {
  return left.id.length !== right.id.length ? (left.id.length > right.id.length ? left : right)
    : (compareText(left.id, right.id) >= 0 ? left : right);
}

function locatingRun(runs: readonly RunRead[], id: string | undefined): RunRead {
  if (id !== undefined) {
    const named = runs.find(run => run.id === id);
    if (named !== undefined) return named;
    throw new Error(`Locating run ${id} is not among the runs read. Read it as well, or name a run read, and retry.`);
  }
  const nights = runs.filter(run => run.kind === "night");
  const [first, ...rest] = nights;
  if (first === undefined) {
    throw new Error("No night was read to locate the rows. Name a locating run among the runs read, or read a night, "
      + "and retry.");
  }
  return rest.reduce(newer, first);
}

function listed(kind: ListingKind, reason: ListingReason, candidates: readonly string[], holds: readonly string[] | "file",
  more: { readonly detail?: string; readonly group?: string } = {}): Listed {
  return { kind, reason, ...more, candidates: unique(candidates), holds };
}

// a wrapper's cases carry no location when its suite collects after the test file's call returns, so an unlocated
// row maps through a wrapper only where its file registers nothing else and every case the wrapper registers takes
// that wrapper's one declaration
function wrapped(file: string, { sites, byFile, index }: Context): Registration | Listed {
  const own = byFile.get(file) ?? [];
  const [only] = own;
  const group = index.families(file).length === 0 ? `file ${file}` : `family ${index.families(file).join(", ")}`;
  const unlocated = (detail?: string): Listed => listed("location", "unlocated", [], "file",
    { group, ...detail === undefined ? {} : { detail } });
  if (own.length !== 1 || only?.wrapper?.onlyRegistration !== true) return unlocated();
  const reached = sites.reach(only);
  if (reached.found !== "site") return unlocated();
  const registered = (byFile.get(only.wrapper.entry.module) ?? []).filter(({ kind }) => kind === "case");
  const oneLimit = registered.length > 0 && registered.every(registration => {
    const found = sites.reach(registration);
    return found.found === "site" && found.site === reached.site;
  });
  return oneLimit ? only : unlocated("wrapper-limits");
}

function located(key: KeyRows, locating: readonly ReportRow[], context: Context): Registration | Listed {
  const spots = unique(locating.map(({ location }) => location === undefined ? "unlocated"
    : `${location.line}:${location.column}`));
  if (spots.length === 0) return listed("location", "absent", [], "file");
  if (spots.length > 1) return listed("location", "several-locations", spots, "file");
  const location = locating[0]?.location;
  if (location === undefined) return wrapped(key.file, context);
  const found = context.index.locate(key.file, location);
  if (found.found === "nothing") return listed("location", found.reason, spots, "file");
  if (found.found === "call") return listed("location", "unrecognized-call", [found.callee], "file");
  const { registration } = found;
  if (registration.kind === "case" || registration.kind === "wrapper") return registration;
  return listed("location", "not-a-case", [registration.id], "file");
}

function draft(key: KeyRows, locating: readonly ReportRow[], context: Context): Draft {
  const found = located(key, locating, context);
  if (!("id" in found)) return { key, outcome: found, depends: [key.file] };
  const reached = context.sites.reach(found);
  if (reached.found === "listed") {
    const { reason, detail, group, candidates, holds } = reached;
    return { key, outcome: listed("source", reason, candidates, holds, { ...detail === undefined ? {} : { detail },
      ...group === undefined ? {} : { group } }), depends: [key.file] };
  }
  return { key, outcome: { registration: found.id, site: reached.site }, depends: unique([key.file, ...reached.depends]) };
}

// a fixed precedence: a changed file, then the location, then the limit's source, then a changed binding or wrapper
// source, then a mixed declaration
function settle({ key, outcome, depends }: Draft, changed: ReadonlySet<string>, sites: DeclarationSites): Outcome {
  if (changed.has(key.file)) return listed("changed", "file-changed", [key.file], "file");
  if (!("registration" in outcome)) return outcome;
  const moved = depends.filter(path => changed.has(path));
  if (moved.length > 0) return listed("changed", "source-changed", moved, [outcome.site]);
  const site = sites.sites.get(outcome.site);
  if (site?.mixed === true) {
    return listed("binding", "mixed", [...site.bindings], [site.id], { group: `declaration ${site.id}` });
  }
  return outcome;
}

function rowRefs(rows: readonly ReportRow[]): RowRef[] {
  return rows.map(({ runId, platform, artifactName, row }) => ({ runId, platform, artifactName, row }))
    .sort((left, right) => compareText(left.runId, right.runId) || compareText(left.artifactName, right.artifactName)
      || left.row - right.row);
}

function rowListing(key: KeyRows, outcome: Listed, sites: DeclarationSites): MappingListing {
  const { kind, reason, detail, group, candidates, holds } = outcome;
  return { kind, reason, ...detail === undefined ? {} : { detail }, group: group ?? `file ${key.file}`, file: key.file,
    fullName: key.fullName, origins: rowRefs(key.rows), candidates,
    holds: holds === "file" ? [...sites.fileReach(key.file)] : unique(holds) };
}

type Credits = Map<string, Map<string, CaseKey[]>>;

function credit(credits: Credits, { file, fullName }: CaseKey, registration: string, site: string): void {
  const calls = credits.get(site) ?? new Map<string, CaseKey[]>();
  calls.set(registration, [...calls.get(registration) ?? [], { file, fullName }]);
  credits.set(site, calls);
}

function declarationListings(sites: DeclarationSites, credits: Credits): MappingListing[] {
  return [...sites.sites.values()].flatMap((site): MappingListing[] => {
    const base = { group: `declaration ${site.id}`, file: site.call.file, origins: [], holds: [site.id] };
    if (site.mixed) return [{ kind: "binding", reason: "mixed", ...base, candidates: unique(site.bindings) }];
    // a wrapper module's own registrations count here too: which of their cases a wrapper call's rows came from is
    // not established, so a wrapper's declaration takes no lowering
    const uncovered = [...site.uses].filter(use => credits.get(site.id)?.has(use) !== true);
    return uncovered.length === 0 ? [] : [{ kind: "use", reason: "unmapped", ...base, candidates: unique(uncovered) }];
  });
}

function byCase(left: CaseKey, right: CaseKey): number {
  return compareText(left.file, right.file) || compareText(left.fullName, right.fullName);
}

function declaration(site: DeclarationSite, credits: Credits, held: ReadonlySet<string>): MappedDeclaration {
  const calls = [...credits.get(site.id) ?? new Map<string, CaseKey[]>()]
    .map(([registration, cases]) => ({ registration, cases: [...cases].sort(byCase) }))
    .sort((left, right) => compareText(left.registration, right.registration));
  const { binding, nested } = site;
  return {
    id: site.id, kind: siteKind(site), className: site.call.className,
    cases: calls.flatMap(({ cases }) => cases).sort(byCase), call: site.call, ...nested === undefined ? {} : { nested },
    ...binding === undefined ? {} : { binding: { file: binding.file, name: binding.name } },
    projects: unique(site.projects), calls, held: held.has(site.id),
  };
}

function byListing(left: MappingListing, right: MappingListing): number {
  return compareText(left.group, right.group) || compareText(left.kind, right.kind)
    || compareText(left.reason, right.reason) || compareText(left.file, right.file)
    || compareText(left.fullName ?? "", right.fullName ?? "");
}

/** map every row of the reading through the locating run to one declaration, or list it with its reason and holds */
export function mapRows({ reading, index, changes, locatingRunId }: RowMappingInput): RowMapping {
  const run = locatingRun(reading.runs, locatingRunId);
  const sites = declarationSites(index);
  const context: Context = { index, sites, byFile: groupBy(index.registrations, ({ file }) => file) };
  const locating = groupBy(reading.rows.filter(({ runId }) => runId === run.id), keyOf);
  const keys = [...groupBy(reading.rows, keyOf).values()].map((rows): KeyRows => {
    const [{ file, fullName }] = rows as [ReportRow, ...ReportRow[]];
    return { file, fullName, rows };
  });
  const drafts = keys.map(key => draft(key, locating.get(keyOf(key)) ?? [], context));
  const changed = changes.changed(run.headSha, unique(drafts.flatMap(({ depends }) => depends)));
  const credits: Credits = new Map();
  const listings: MappingListing[] = [];
  for (const item of drafts) {
    const outcome = settle(item, changed, sites);
    if ("registration" in outcome) credit(credits, item.key, outcome.registration, outcome.site);
    else listings.push(rowListing(item.key, outcome, sites));
  }
  listings.push(...declarationListings(sites, credits));
  const held = new Set(listings.flatMap(({ holds }) => holds));
  const mapping = {
    locatingRun: run,
    declarations: [...sites.sites.values()].map(site => declaration(site, credits, held))
      .sort((left, right) => compareText(left.id, right.id)),
    listings: listings.sort(byListing),
  };
  checkRowMapping(reading.rows, mapping);
  return mapping;
}
