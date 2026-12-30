/** index every case, suite and hook registration under a package's tests, with the limit each declares or inherits */

import ts from "typescript";
import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { compareText } from "./arithmetic.js";
import { LimitResolver, type LimitSource } from "./limit-sources.js";
import { LimitUses, type DeclaringModule, type LimitBinding } from "./limit-uses.js";
import { limitArgument, RegistrationFinder, runnerPosition, type FoundRegistration, type RegistrationKind,
  type WrapperEntry } from "./registrations.js";
import { isModulePath, SourceModules, spotOf, unwrap, type SourceModule } from "./source-modules.js";
import { ProjectReader, projectMembership, VITEST_CONFIG, type ProjectMembership,
  type VitestProject } from "./vitest-projects.js";
import type { TestSourcePort } from "./test-sources.js";

export type { RegistrationKind, WrapperEntry } from "./registrations.js";

/** the package-relative directory whose modules the index reads */
export const TEST_DIRECTORY = "__tests__";

/** what the source index reads */
export interface SourceIndexInput {
  readonly port: TestSourcePort;
  /** the classes, factors and wrapper list, as the checked-in table holds them */
  readonly table: TimeLimitTable & { readonly wrappers: readonly WrapperEntry[] };
  /** what Vitest leaves out of a project that names no exclude: its `configDefaults.exclude` */
  readonly defaultExclude: readonly string[];
}

/** a 1-based line and column, as the runner records a task's location */
export interface TaskLocation {
  readonly line: number;
  readonly column: number;
}

/** a case, suite or hook registration, or a call to a helper on the wrapper list */
export interface Registration {
  /** its file and location, `file:line:column` */
  readonly id: string;
  readonly kind: RegistrationKind;
  readonly file: string;
  /** where the runner locates the cases it registers */
  readonly location: TaskLocation;
  /** the Vitest function it calls through any alias, or the wrapper */
  readonly name: string;
  /** the modifiers chained on the function, an alias's first */
  readonly modifiers: readonly string[];
  /** a case's or suite's literal title */
  readonly title?: string;
  /** whether the call registers one case or suite for each row of a table */
  readonly many: boolean;
  /** the ID of the suite whose inline factory holds it */
  readonly suite?: string;
  /** the limit the call declares itself */
  readonly limit?: OwnLimit;
  /** for a case, suite or hook with no limit of its own, where its limit comes from */
  readonly inherits?: Inherited;
  /** for a call to a wrapper, its entry and where that entry's declaration sets its class */
  readonly wrapper?: WrapperMark;
}

/** a wrapper call's entry, its declaration's source, and whether the call is all its file registers and runs */
export interface WrapperMark {
  readonly entry: WrapperEntry;
  readonly declaration: LimitSource;
  readonly onlyRegistration: boolean;
}

/** why a registration's inherited limit is not established */
export type InheritanceGap = "function" | "no-project" | "several-projects" | "config";

/** the limit a registration with none of its own takes: its nearest enclosing suite's, or its project's default */
export type Inherited =
  | { readonly from: "suite"; readonly suite: string; readonly source: LimitSource }
  | { readonly from: "default"; readonly project: string; readonly option: "testTimeout" | "hookTimeout";
    readonly source: LimitSource }
  | { readonly from: "unresolved"; readonly reason: InheritanceGap; readonly projects?: readonly string[] };

/** a registration's own limit: a positional argument, or the `timeout` of the options object it takes second */
export interface OwnLimit {
  readonly form: "positional" | "option";
  readonly source: LimitSource;
}

/** what a row's location names in its file: a registration, a call that registers nothing the index knows, or none */
export type LocatedCall =
  | { readonly found: "registration"; readonly registration: Registration }
  | { readonly found: "call"; readonly callee: string }
  | { readonly found: "nothing"; readonly reason: "no-file" | "outside-file" | "no-call" | "ambiguous" };

/** a package's registrations in file and location order, and the lookup of the call a row's location names */
export interface TestSourceIndex {
  readonly registrations: readonly Registration[];
  /** the config's projects in its order, or undefined when its projects are not a list the index can read */
  readonly projects: readonly VitestProject[] | undefined;
  /** every limit binding with its uses, in file and position order */
  readonly bindings: readonly LimitBinding[];
  locate(file: string, location: TaskLocation): LocatedCall;
  /** the helpers the package declares that a file calls at its top level, wrappers included, in source order */
  families(file: string): readonly string[];
}

// a call that registers nothing keeps where its callee lies, its text taken only when a row names it
type CallAt = LocatedCall | { readonly found: "callee"; readonly start: number; readonly end: number };

// what a lookup reads in a file, kept in place of its syntax tree so the index holds no tree once built
interface FileCalls {
  readonly text: string;
  readonly lineStarts: readonly number[];
  readonly at: ReadonlyMap<string, readonly CallAt[]>;
  readonly families: readonly string[];
}

const tableModifiers = new Set(["each", "for"]);
const key = ({ line, column }: TaskLocation): string => `${line}:${column}`;

function title(found: FoundRegistration): string | undefined {
  const first = found.call.arguments[0];
  return found.kind !== "wrapper" && found.kind !== "hook" && first !== undefined && ts.isStringLiteralLike(first)
    ? first.text : undefined;
}

function ownLimit(module: SourceModule, found: FoundRegistration, id: string, indexing: Indexing): OwnLimit | undefined {
  const argument = limitArgument(found);
  if (argument === undefined || found.kind === "wrapper") return undefined;
  if ("expression" in argument) {
    indexing.limitArguments.set(argument.expression, { kind: found.kind, id });
    return { form: argument.form, source: indexing.resolver.resolve(module, argument.expression) };
  }
  return { form: argument.form,
    source: { kind: "unresolved", reason: "options", at: spotOf(module, argument.hidden.getStart()), through: [] } };
}

interface Indexing {
  readonly modules: SourceModules;
  readonly resolver: LimitResolver;
  readonly membership: (file: string) => ProjectMembership;
  readonly limitArguments: Map<ts.Node, { readonly kind: "case" | "suite" | "hook"; readonly id: string }>;
}

interface Draft {
  readonly registration: Registration;
  readonly inFunction: boolean;
}

function projectDefault(file: string, option: "testTimeout" | "hookTimeout", { membership }: Indexing): Inherited {
  const member = membership(file);
  if (member.kind === "unresolved") {
    return { from: "unresolved", reason: member.reason, ...member.projects.length === 0 ? {} : { projects: member.projects } };
  }
  return { from: "default", project: member.project.name, option, source: member.project[option] };
}

// a case's limit overlays its suites' as the runner overlays suite options: the nearest with a limit decides
function inheritance(draft: Draft, drafts: ReadonlyMap<string, Draft>, indexing: Indexing): Inherited | undefined {
  const { registration } = draft;
  if (registration.limit !== undefined || registration.kind === "wrapper") return undefined;
  if (registration.kind === "hook") return projectDefault(registration.file, "hookTimeout", indexing);
  for (let current: Draft | undefined = draft; current !== undefined;) {
    if (current.inFunction) return { from: "unresolved", reason: "function" };
    const suite: Draft | undefined = current.registration.suite === undefined ? undefined
      : drafts.get(current.registration.suite);
    const limit = suite?.registration.limit;
    if (suite !== undefined && limit !== undefined) {
      return { from: "suite", suite: suite.registration.id, source: limit.source };
    }
    current = suite;
  }
  return projectDefault(registration.file, "testTimeout", indexing);
}

// what a file may hold beside a wrapper call without registering or running anything at load
function inert(statement: ts.Statement): boolean {
  return (ts.isImportDeclaration(statement) && statement.importClause !== undefined)
    || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)
    || (ts.isExportDeclaration(statement) && statement.isTypeOnly);
}

function wrapperMark(module: SourceModule, found: FoundRegistration, registrations: number,
  { modules, resolver }: Indexing): WrapperMark | undefined {
  const { wrapper: entry, call } = found;
  if (entry === undefined) return undefined;
  const declared = modules.topLevel(entry.declarationModule, entry.declaration);
  const at = { file: entry.declarationModule, line: 1, column: 1 };
  const declaration: LimitSource = (declared === undefined ? undefined : resolver.binding(declared.module, declared.node))
    ?? { kind: "unresolved", reason: declared === undefined ? "export" : "cycle", at, through: [] };
  const onlyRegistration = registrations === 1 && module.source.statements.every(statement => inert(statement)
    || (ts.isExpressionStatement(statement) && statement.expression === call));
  return { entry, declaration, onlyRegistration };
}

function registrationsOf(module: SourceModule, found: readonly FoundRegistration[], indexing: Indexing):
  Registration[] {
  const ids = new Map(found.map(({ call }) => {
    const { line, column } = spotOf(module, runnerPosition(call));
    return [call, `${module.path}:${line}:${column}`];
  }));
  const drafts = new Map(found.map(registration => {
    const { line, column } = spotOf(module, runnerPosition(registration.call));
    const suite = registration.suite === undefined ? undefined : ids.get(registration.suite);
    const text = title(registration);
    const id = ids.get(registration.call) ?? "";
    const limit = ownLimit(module, registration, id, indexing);
    const wrapper = wrapperMark(module, registration, found.length, indexing);
    return [id, { inFunction: registration.inFunction, registration: {
      id, kind: registration.kind, file: module.path, location: { line, column },
      name: registration.chain.name, modifiers: registration.chain.modifiers, ...text === undefined ? {} : { title: text },
      many: registration.chain.modifiers.some(modifier => tableModifiers.has(modifier)),
      ...suite === undefined ? {} : { suite }, ...limit === undefined ? {} : { limit },
      ...wrapper === undefined ? {} : { wrapper },
    } }];
  }));
  return [...drafts.values()].map(draft => {
    const inherits = inheritance(draft, drafts, indexing);
    return inherits === undefined ? draft.registration : { ...draft.registration, inherits };
  });
}

function callsAt(module: SourceModule, calls: readonly ts.CallExpression[], registrations: readonly Registration[]):
  Map<string, CallAt[]> {
  const at = new Map<string, CallAt[]>();
  const add = (location: string, found: CallAt): void => {
    const list = at.get(location);
    if (list === undefined) at.set(location, [found]);
    else list.push(found);
  };
  const registered = new Set(registrations.map(({ id }) => id));
  for (const registration of registrations) add(key(registration.location), { found: "registration", registration });
  for (const call of calls) {
    const location = key(spotOf(module, runnerPosition(call)));
    if (!registered.has(`${module.path}:${location}`)) {
      add(location, { found: "callee", start: call.expression.getStart(module.source), end: call.expression.end });
    }
  }
  return at;
}

function calleeText(text: string, { start, end }: { readonly start: number; readonly end: number }): string {
  return text.slice(start, end).replaceAll(/\s+/gu, " ");
}

// a helper the package declares that a test file calls to register its cases, such as a shared suite, names the
// family its unlocated rows share; a package's own call, such as a module mock, registers none
function families(module: SourceModule, found: readonly FoundRegistration[], modules: SourceModules): string[] {
  const registered = new Set(found.flatMap(({ call, kind }) => kind === "wrapper" ? [] : [call]));
  return module.source.statements.flatMap(statement => {
    if (!ts.isExpressionStatement(statement)) return [];
    const expression = unwrap(statement.expression);
    const call = ts.isAwaitExpression(expression) ? unwrap(expression.expression) : expression;
    if (!ts.isCallExpression(call) || registered.has(call)) return [];
    const callee = unwrap(call.expression);
    return ts.isIdentifier(callee) && modules.declared(module, callee).kind === "declaration" ? [callee.text] : [];
  });
}

function inside({ text, lineStarts }: FileCalls, { line, column }: TaskLocation): boolean {
  const start = lineStarts[line - 1];
  if (start === undefined || column < 1) return false;
  const end = lineStarts[line] ?? text.length;
  return column <= text.slice(start, end).replace(/\r?\n$/u, "").length;
}

/** index the registrations of every module under a package's tests */
export function indexTestSources({ port, table, defaultExclude }: SourceIndexInput): TestSourceIndex {
  const modules = new SourceModules(port, path => path.startsWith(`${TEST_DIRECTORY}/`) || path === VITEST_CONFIG);
  const finder = new RegistrationFinder(modules, table.wrappers);
  const resolver = new LimitResolver(modules, table);
  const projects = new ProjectReader(modules, resolver, defaultExclude).read();
  const indexing: Indexing = { modules, resolver, membership: projectMembership(projects), limitArguments: new Map() };
  const indexed: DeclaringModule[] = [];
  const files = new Map<string, FileCalls>();
  const registrations: Registration[] = [];
  for (const path of port.list(TEST_DIRECTORY).filter(isModulePath).sort(compareText)) {
    const module = modules.module(path);
    if (module === undefined) continue;
    const found = finder.find(module);
    indexed.push({ module, declarations: found.declarations });
    const own = registrationsOf(module, found.registrations, indexing);
    registrations.push(...own);
    files.set(path, { text: module.source.text, lineStarts: module.source.getLineStarts(),
      at: callsAt(module, found.calls, own), families: families(module, found.registrations, modules) });
  }
  return {
    projects,
    bindings: new LimitUses(modules, resolver, indexing.limitArguments).index(indexed),
    registrations: registrations.sort((left, right) => compareText(left.file, right.file)
      || left.location.line - right.location.line || left.location.column - right.location.column),
    locate: (file, location) => {
      const entry = files.get(file);
      if (entry === undefined) return { found: "nothing", reason: "no-file" };
      if (!inside(entry, location)) return { found: "nothing", reason: "outside-file" };
      const calls = entry.at.get(key(location)) ?? [];
      const registered = calls.filter(({ found }) => found === "registration");
      if (registered.length > 1) return { found: "nothing", reason: "ambiguous" };
      const [first] = registered.length === 1 ? registered : calls;
      if (first?.found !== "callee") return first ?? { found: "nothing", reason: "no-call" };
      return { found: "call", callee: calleeText(entry.text, first) };
    },
    families: file => files.get(file)?.families ?? [],
  };
}
