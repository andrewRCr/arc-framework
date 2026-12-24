/** the declarations a package's sources make: each class call a limit is set at, what reaches it and how */

import { compareText } from "./arithmetic.js";
import type { DeclarationKind } from "./classes.js";
import type { BindingRef, ClassCall, LimitSite, LimitSource } from "./limit-sources.js";
import type { PlatformLimits } from "./limits.js";
import type { InheritanceGap, Registration, TestSourceIndex } from "./source-index.js";
import type { SourceSpot } from "./source-modules.js";
import type { LimitBinding } from "./limit-uses.js";
import { projectMembership, VITEST_CONFIG, type VitestProject } from "./vitest-projects.js";

/** a class call a declaration's class is set at, with what reaches it */
export interface DeclarationSite {
  /** its file and position, `file:line:column` */
  readonly id: string;
  readonly call: ClassCall;
  /** the `nestedRunLimit` call that scales it, with today's effective limit on each platform */
  readonly nested?: { readonly outer: SourceSpot; readonly effectiveMs: PlatformLimits };
  /** what the registrations and other uses that reach it limit */
  readonly kinds: ReadonlySet<DeclarationKind>;
  /** the named binding whose initializer holds it */
  readonly binding?: BindingRef;
  /** the IDs of every binding whose value it is, aliases included */
  readonly bindings: ReadonlySet<string>;
  /** whether one class there cannot serve every use: a binding the index marks mixed, or uses of different kinds */
  readonly mixed: boolean;
  /** the projects whose default it is */
  readonly projects: ReadonlySet<string>;
  /** the case and wrapper registrations whose limit can take its value, alone or as one of a conditional's */
  readonly uses: ReadonlySet<string>;
}

/** why a registration's limit reaches no one site */
export type SourceReason = "checked" | "candidates" | "unresolved" | "inheritance";

/** where a registration's limit is set: one site, with the files that establish it, or why no one site */
export type Reached =
  | { readonly found: "site"; readonly site: string; readonly depends: readonly string[] }
  | { readonly found: "listed"; readonly reason: SourceReason; readonly detail?: string; readonly group?: string;
    readonly candidates: readonly string[];
    /** the sites it holds from lowering, or every site its file can reach when what it takes is not bounded */
    readonly holds: readonly string[] | "file" };

/** the declaration sites of an index, and what each registration reaches */
export interface DeclarationSites {
  readonly sites: ReadonlyMap<string, DeclarationSite>;
  reach(registration: Registration): Reached;
  /** every site a file's registrations can reach, with the case default of the project that collects it */
  fileReach(file: string): readonly string[];
}

type ClassSite = Extract<LimitSite, { readonly kind: "class" | "nested" }>;

type LimitOf =
  | { readonly source: LimitSource; readonly kind: DeclarationKind; readonly depends: readonly string[];
    readonly project?: string }
  | { readonly gap: InheritanceGap };

interface Entry {
  readonly id: string;
  readonly call: ClassCall;
  nested?: { readonly outer: SourceSpot; readonly effectiveMs: PlatformLimits };
  plain: boolean;
  binding?: BindingRef;
  flagged: boolean;
  readonly kinds: Set<DeclarationKind>;
  readonly bindings: Set<string>;
  readonly projects: Set<string>;
  readonly uses: Set<string>;
}

/** a spot's ID, `file:line:column` */
export function spotId({ file, line, column }: SourceSpot): string {
  return `${file}:${line}:${column}`;
}

/** the declaration kinds a site's uses can make, the one that keeps every other from being sized named first */
const kindOrder: readonly DeclarationKind[] = ["helper", "hook", "default", "suite", "case"];

function callOf(site: ClassSite): ClassCall {
  return site.kind === "class" ? site.call : site.inner;
}

function classSites(source: LimitSource): ClassSite[] {
  const sites: readonly LimitSite[] = source.kind === "candidates" ? source.candidates
    : source.kind === "class" || source.kind === "nested" ? [source] : [];
  return sites.filter((site): site is ClassSite => site.kind !== "checked");
}

function limitOf({ kind, limit, inherits, wrapper }: Registration): LimitOf | undefined {
  if (wrapper !== undefined) {
    return { source: wrapper.declaration, kind: "case", depends: [wrapper.entry.module, wrapper.entry.declarationModule] };
  }
  if (limit !== undefined) return { source: limit.source, kind: kind === "wrapper" ? "case" : kind, depends: [] };
  if (inherits === undefined) return undefined;
  if (inherits.from === "unresolved") return { gap: inherits.reason };
  if (inherits.from === "suite") return { source: inherits.source, kind: "suite", depends: [] };
  return { source: inherits.source, kind: inherits.option === "hookTimeout" ? "hook" : "default", depends: [VITEST_CONFIG],
    project: inherits.project };
}

function unique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort(compareText);
}

function mixedOf(entry: Entry): boolean {
  const caseLike = entry.kinds.has("case") || entry.kinds.has("suite");
  const other = entry.kinds.has("hook") || entry.kinds.has("helper") || entry.kinds.has("default");
  return entry.flagged || (caseLike && other) || (entry.plain && entry.nested !== undefined);
}

function finish(entry: Entry): DeclarationSite {
  const { id, call, nested, binding, kinds, bindings, projects, uses } = entry;
  return { id, call, ...nested === undefined ? {} : { nested }, kinds, ...binding === undefined ? {} : { binding },
    bindings, mixed: mixedOf(entry), projects, uses };
}

function listed(reason: SourceReason, candidates: readonly string[], holds: readonly string[] | "file",
  more: { readonly detail?: string; readonly group?: string } = {}): Reached {
  return { found: "listed", reason, ...more, candidates: unique(candidates), holds };
}

function reachOf(registration: Registration): Reached {
  const limit = limitOf(registration);
  if (limit === undefined) return listed("unresolved", [registration.id], "file", { detail: "absent" });
  if ("gap" in limit) return listed("inheritance", [registration.id], "file", { detail: limit.gap });
  const { source } = limit;
  if (source.kind === "class" || source.kind === "nested") {
    const call = callOf(source);
    const outer = source.kind === "nested" ? [source.outer.file] : [];
    return { found: "site", site: spotId(call),
      depends: unique([...limit.depends, ...source.through.map(({ file }) => file), call.file, ...outer]) };
  }
  if (source.kind === "checked") return listed("checked", [spotId(source.call)], []);
  if (source.kind === "candidates") {
    const ids = classSites(source).map(site => spotId(callOf(site)));
    const checked = source.candidates.flatMap(site => site.kind === "checked" ? [spotId(site.call)] : []);
    return listed("candidates", [...ids, ...checked], unique(ids), { group: `site ${spotId(source.at)}` });
  }
  return listed("unresolved", [spotId(source.at)], "file", { detail: source.reason });
}

class SiteTable {
  readonly entries = new Map<string, Entry>();

  add(site: ClassSite, kind: DeclarationKind | undefined): Entry {
    const call = callOf(site);
    const id = spotId(call);
    const entry = this.entries.get(id) ?? { id, call, plain: false, flagged: false, kinds: new Set(), bindings: new Set(),
      projects: new Set(), uses: new Set() };
    if (site.kind === "nested") entry.nested ??= { outer: site.outer, effectiveMs: site.effectiveMs };
    else if (kind !== undefined) entry.plain = true;
    if (kind !== undefined) entry.kinds.add(kind);
    this.entries.set(id, entry);
    return entry;
  }

  addRegistration(registration: Registration): void {
    const limit = limitOf(registration);
    if (limit === undefined || "gap" in limit) return;
    const usable = registration.kind === "case" || registration.kind === "wrapper";
    for (const site of classSites(limit.source)) {
      const entry = this.add(site, limit.kind);
      if (usable) entry.uses.add(registration.id);
      if (limit.project !== undefined) entry.projects.add(limit.project);
    }
  }

  // every project's defaults are declarations, whether or not a registration inherits one
  addProject({ name, testTimeout, hookTimeout }: VitestProject): void {
    for (const site of classSites(testTimeout)) this.add(site, "default").projects.add(name);
    for (const site of classSites(hookTimeout)) this.add(site, "hook").projects.add(name);
  }

  addBinding({ binding, source, uses, mixed }: LimitBinding): void {
    // a site owned by one binding is in the initializer of the last binding followed to it
    const owner = source.kind === "class" || source.kind === "nested" ? source.through.at(-1) : undefined;
    for (const site of classSites(source)) {
      const entry = this.add(site, uses.some(use => use.kind === "other") ? "helper" : undefined);
      entry.bindings.add(binding.id);
      entry.flagged ||= mixed;
      if (owner !== undefined) entry.binding ??= owner;
    }
  }
}

/** index every class site the registrations and bindings reach, and how each registration reaches one */
export function declarationSites(index: TestSourceIndex): DeclarationSites {
  const table = new SiteTable();
  for (const registration of index.registrations) table.addRegistration(registration);
  for (const binding of index.bindings) table.addBinding(binding);
  for (const project of index.projects ?? []) table.addProject(project);
  const sites = new Map([...table.entries.values()].map(entry => [entry.id, finish(entry)]));
  const byFile = new Map<string, Registration[]>();
  for (const registration of index.registrations) {
    const own = byFile.get(registration.file);
    if (own === undefined) byFile.set(registration.file, [registration]);
    else own.push(registration);
  }
  const membership = projectMembership(index.projects);
  const reached = new Map<string, readonly string[]>();
  return {
    sites,
    reach: reachOf,
    fileReach: file => {
      const known = reached.get(file);
      if (known !== undefined) return known;
      const member = membership(file);
      const sources = (byFile.get(file) ?? []).flatMap(registration => {
        const limit = limitOf(registration);
        return limit === undefined || "gap" in limit ? [] : [limit.source];
      });
      if (member.kind === "project") sources.push(member.project.testTimeout);
      const found = unique(sources.flatMap(source => classSites(source).map(site => spotId(callOf(site)))));
      reached.set(file, found);
      return found;
    },
  };
}

/** a declaration site's kind: the first of its uses' kinds that keeps every other from being sized */
export function siteKind(site: DeclarationSite): DeclarationKind {
  return kindOrder.find(kind => site.kinds.has(kind)) ?? "helper";
}
