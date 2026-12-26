/** turn a raise plan into edits of the source the mapping read: each declaration's class, and a default's case's own */

import { posix } from "node:path";
import ts from "typescript";
import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { compareText } from "./arithmetic.js";
import type { FitClass } from "./classes.js";
import { CLASS_FUNCTION_MODULE, LimitResolver, type ClassCall } from "./limit-sources.js";
import type { ClassRaise, Listed, RaisePlan } from "./plan.js";
import { limitArgument, RegistrationFinder, runnerPosition, type FoundRegistration } from "./registrations.js";
import type { MappedDeclaration, RowMapping } from "./row-mapping.js";
import type { CaseKey } from "./slowest.js";
import { TEST_DIRECTORY, type Registration, type TestSourceIndex } from "./source-index.js";
import { SourceModules, spotOf, unwrap, type SourceModule, type SourceSpot } from "./source-modules.js";
import type { TestSourcePort } from "./test-sources.js";
import { VITEST_CONFIG } from "./vitest-projects.js";

/** a replacement in a package-relative file: the text from `start` to `end`, which holds `oldText`, becomes `newText` */
export interface SourceEdit {
  readonly file: string;
  readonly start: number;
  readonly end: number;
  readonly oldText: string;
  readonly newText: string;
}

/** why a class change or a default's case's class is listed instead of written */
export type EditReason =
  /** a lower class outside the first derivation, or at a declaration the mapping holds from lowering */
  | "lowering" | "held"
  /** the mapping has no declaration of that ID naming that class, or the source no one class call naming it there */
  | "no-declaration" | "no-class-call"
  /** no call the mapping took the case through is found at its location, or the call takes no added limit */
  | "no-call" | "no-place"
  /** the edited source does not read back as that class at the call */
  | "unread";

/** a change listed for a session instead of written */
export interface EditListing {
  readonly reason: EditReason;
  /** the declaration, or for a default's case the registration of its call */
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly cases: readonly CaseKey[];
}

/** the edits a plan makes, the head they were made at, the classes they name that the table lacks, and what is listed */
export interface SourceEdits {
  /** the checkout's head when the index read the source, which the write checks the clone against */
  readonly readAt: string;
  /** by file and position */
  readonly edits: readonly SourceEdit[];
  /** classes at existing declarations whose edits are ready to write */
  readonly rewritten: readonly { readonly id: string; readonly className: string }[];
  /** every class an edit names that the table lacks, by Linux value, for the table write to add */
  readonly added: readonly FitClass[];
  readonly listed: readonly EditListing[];
}

/** what the edits are made from */
export interface SourceEditInput {
  /** the class changes to write, a lower class among them only under `firstDerivation`, and the default-case items */
  readonly plan: Pick<RaisePlan, "raises" | "listed">;
  readonly mapping: Pick<RowMapping, "declarations">;
  readonly index: Pick<TestSourceIndex, "registrations">;
  /** the source as the index read it */
  readonly port: TestSourcePort;
  /**
   * the commit the checkout's head named when the index read the source; a locating run's head may be older, and the
   * mapping lists the rows whose files changed since it
   */
  readonly readAt: string;
  /** the table as it stands, whose Linux values say which way a change moves */
  readonly table: TimeLimitTable;
  /** the first derivation may set a lower class, apart from at a declaration the mapping holds from lowering */
  readonly firstDerivation?: boolean;
}

/** apply one file's edits to its text together, refusing two that overlap or start at one place */
export function applyEdits(text: string, edits: readonly SourceEdit[]): string {
  const ordered = [...edits].sort((left, right) => left.start - right.start);
  ordered.forEach((edit, index) => {
    const before = ordered[index - 1];
    if (before === undefined || (edit.start >= before.end && edit.start > before.start)) return;
    throw new Error(`The edits of ${edit.file} overlap at ${edit.start}. This is a defect in the rewrite, not in its `
      + "input. Make the edits again from a fresh read, and report this message if they overlap again.");
  });
  return ordered.reduceRight((current, { start, end, newText }) => current.slice(0, start) + newText + current.slice(end),
    text);
}

interface Context {
  readonly input: SourceEditInput;
  /** the table's classes with every class a change names, so an edited call reads back */
  readonly classes: TimeLimitTable;
  readonly modules: SourceModules;
  readonly resolver: LimitResolver;
  readonly finder: RegistrationFinder;
  readonly declarations: ReadonlyMap<string, MappedDeclaration>;
  readonly registrations: ReadonlyMap<string, Registration>;
}

type DefaultCase = Extract<Listed, { readonly kind: "default-case" }>;

/** a call whose cases inherit a default, and the highest class any of them needs */
interface CallNeed {
  readonly registration: string;
  readonly declaration: MappedDeclaration;
  readonly needs: FitClass;
  readonly cases: readonly CaseKey[];
}

/** an edit, and the class it names unless it is an import */
interface Written {
  readonly edit: SourceEdit;
  readonly to?: FitClass;
}

interface Rewritten extends Required<Written> {
  readonly id: string;
}

/** a limit to add at a call: its edit, the module and the place its registration starts, and whether it needs an import */
interface Placed extends Required<Written> {
  readonly module: SourceModule;
  readonly at: number;
  readonly imports: boolean;
  /** what is listed should it not read back */
  readonly unread: EditListing;
}

const CLASS_FUNCTION = "timeLimit";

// the modules the index reads, and so the only ones the edits touch
const within = (path: string): boolean => path.startsWith(`${TEST_DIRECTORY}/`) || path === VITEST_CONFIG;

function offsetOf({ source }: SourceModule, { line, column }: SourceSpot): number | undefined {
  const start = source.getLineStarts()[line - 1];
  return start === undefined ? undefined : start + column - 1;
}

// the calls whose text starts at a position
function callsAt(source: ts.SourceFile, position: number): ts.CallExpression[] {
  const found: ts.CallExpression[] = [];
  const visit = (node: ts.Node): void => {
    if (node.end < position || node.pos > position) return;
    if (ts.isCallExpression(node) && node.getStart(source) === position) found.push(node);
    // a block body, since `forEachChild` stops at the first callback that returns a value
    ts.forEachChild(node, child => {
      visit(child);
    });
  };
  visit(source);
  return found;
}

// the class name inside the quotes of the one class call at a spot, when it names that class
function classText({ modules, resolver }: Context, call: ClassCall, className: string): SourceEdit | undefined {
  const module = modules.module(call.file);
  const position = module === undefined ? undefined : offsetOf(module, call);
  if (module === undefined || position === undefined) return undefined;
  const calls = callsAt(module.source, position).filter(found => resolver.functionOf(module, found) === "class");
  const [only] = calls;
  const argument = only?.arguments.length === 1 ? only.arguments[0] : undefined;
  const literal = argument === undefined ? undefined : unwrap(argument);
  if (calls.length !== 1 || literal === undefined || !ts.isStringLiteralLike(literal)) return undefined;
  const start = literal.getStart(module.source) + 1;
  const end = literal.end - 1;
  return module.source.text.slice(start, end) === className
    ? { file: call.file, start, end, oldText: className, newText: className } : undefined;
}

function raised(context: Context, { id, from, to }: ClassRaise): Rewritten | EditListing | undefined {
  const declaration = context.declarations.get(id);
  const listed = (reason: EditReason): EditListing => ({ reason, id, from, to: to.name, cases: declaration?.cases ?? [] });
  const fromMs = context.input.table.classes[from];
  if (declaration?.className !== from || fromMs === undefined) return listed("no-declaration");
  if (to.name === from) return undefined;
  // a class no higher on Linux is no higher on any platform, since every class there takes one factor
  if (to.linuxMs <= fromMs) {
    if (context.input.firstDerivation !== true) return listed("lowering");
    if (to.linuxMs < fromMs && declaration.held) return listed("held");
  }
  const found = classText(context, declaration.call, from);
  return found === undefined ? listed("no-class-call") : { id, edit: { ...found, newText: to.name }, to };
}

// a default's cases by the call the mapping took each through, each call at the highest class its cases need
function callNeeds({ declarations }: Context, items: readonly DefaultCase[]): (CallNeed | EditListing)[] {
  const byCall = new Map<string, CallNeed>();
  const listed: EditListing[] = [];
  for (const item of items) {
    const declaration = declarations.get(item.id);
    const call = declaration?.calls.find(({ cases }) => cases.some(({ file, fullName }) => file === item.case.file
      && fullName === item.case.fullName));
    if (declaration === undefined || call === undefined) {
      listed.push({ reason: "no-call", id: item.id, from: item.className, to: item.needs.name, cases: [item.case] });
      continue;
    }
    const known = byCall.get(call.registration);
    const needs = known === undefined || item.needs.linuxMs > known.needs.linuxMs ? item.needs : known.needs;
    byCall.set(call.registration, { registration: call.registration, declaration, needs,
      cases: [...known?.cases ?? [], item.case] });
  }
  return [...listed, ...byCall.values()];
}

// the registration the index found at an ID, as the source holds it now
function registrationAt({ modules, finder, registrations }: Context, id: string):
  { readonly module: SourceModule; readonly found: FoundRegistration } | undefined {
  const registration = registrations.get(id);
  const module = registration === undefined ? undefined : modules.module(registration.file);
  if (registration === undefined || module === undefined) return undefined;
  const at = finder.find(module).registrations.filter(({ call }) => {
    const { line, column } = spotOf(module, runnerPosition(call));
    return line === registration.location.line && column === registration.location.column;
  });
  const [only] = at;
  return at.length === 1 && only !== undefined ? { module, found: only } : undefined;
}

// a function the runner calls as a case's body: one written there, or a function the module declares
function isBody(module: SourceModule, node: ts.Expression): boolean {
  const body = unwrap(node);
  if (ts.isArrowFunction(body) || ts.isFunctionExpression(body)) return true;
  const declared = ts.isIdentifier(body) ? module.lookup(body) : undefined;
  return declared !== undefined && ts.isFunctionDeclaration(declared);
}

// where a limit goes in a call that declares none, as the runner reads its arguments: after a body that follows the
// title, or as a `timeout` property of the options object before the body, since a number after one would replace it
function placement(module: SourceModule, found: FoundRegistration, limit: string): SourceEdit | undefined {
  const { arguments: args } = found.call;
  const [, second, third] = args;
  const at = (position: number, newText: string): SourceEdit =>
    ({ file: module.path, start: position, end: position, oldText: "", newText });
  if (limitArgument(found) !== undefined || second === undefined) return undefined;
  if (args.length === 2 && isBody(module, second)) return at(second.end, `, ${limit}`);
  if (args.length !== 3 || third === undefined || !ts.isObjectLiteralExpression(second) || !isBody(module, third)) {
    return undefined;
  }
  const last = second.properties.at(-1);
  return last === undefined ? at(second.getStart(module.source) + 1, ` timeout: ${limit} `)
    : at(last.end, `, timeout: ${limit}`);
}

function valueImports(module: SourceModule): ts.ImportDeclaration[] {
  return module.source.statements.filter((statement): statement is ts.ImportDeclaration =>
    ts.isImportDeclaration(statement) && statement.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword);
}

function isClassFunction({ modules }: Context, module: SourceModule, name: ts.Identifier): boolean {
  const declared = modules.declared(module, name);
  return declared.kind === "declaration" && declared.module.path === CLASS_FUNCTION_MODULE
    && ts.isFunctionDeclaration(declared.node) && declared.node.name?.text === CLASS_FUNCTION;
}

// the name a module imports the class function by, if it does
function importedName(context: Context, module: SourceModule): string | undefined {
  for (const { importClause } of valueImports(module)) {
    const bindings = importClause?.namedBindings;
    const named = bindings !== undefined && ts.isNamedImports(bindings) ? bindings.elements.find(element =>
      !element.isTypeOnly && isClassFunction(context, module, element.name)) : undefined;
    if (named !== undefined) return named.name.text;
  }
  return undefined;
}

// the class function's import: a name added to the module's import of its module, else a line after its last import
function importEdit({ modules }: Context, module: SourceModule): SourceEdit {
  const { source, path } = module;
  const at = (position: number, newText: string): SourceEdit => ({ file: path, start: position, end: position, oldText: "",
    newText });
  for (const { importClause, moduleSpecifier } of valueImports(module)) {
    const bindings = importClause?.namedBindings;
    const last = bindings !== undefined && ts.isNamedImports(bindings) ? bindings.elements.at(-1) : undefined;
    if (last !== undefined && ts.isStringLiteral(moduleSpecifier)
      && modules.resolve(path, moduleSpecifier.text) === CLASS_FUNCTION_MODULE) return at(last.end, `, ${CLASS_FUNCTION}`);
  }
  const relative = posix.relative(posix.dirname(path), CLASS_FUNCTION_MODULE).replace(/\.ts$/u, ".js");
  const declaration = `import { ${CLASS_FUNCTION} } from "${relative.startsWith(".") ? relative : `./${relative}`}";`;
  const eol = source.text.includes("\r\n") ? "\r\n" : "\n";
  const lastImport = source.statements.filter(ts.isImportDeclaration).at(-1);
  if (lastImport !== undefined) return at(lastImport.end, `${eol}${declaration}`);
  return at(source.statements[0]?.getStart(source) ?? 0, `${declaration}${eol}`);
}

function place(context: Context, { registration: id, declaration, needs, cases }: CallNeed): Placed | EditListing {
  const listed = (reason: EditReason): EditListing => ({ reason, id, from: declaration.className, to: needs.name, cases });
  const at = registrationAt(context, id);
  if (at === undefined) return listed("no-call");
  const name = importedName(context, at.module);
  const edit = placement(at.module, at.found, `${name ?? CLASS_FUNCTION}("${needs.name}")`);
  if (edit === undefined) return listed("no-place");
  return { edit, to: needs, module: at.module, at: runnerPosition(at.found.call), imports: name === undefined,
    unread: listed("unread") };
}

// how many declarations in a module bind a name, its imports' local names included
function bindingsOf(source: ts.SourceFile, name: string): number {
  let count = 0;
  const visit = (node: ts.Node): void => {
    const { parent } = node;
    if (ts.isIdentifier(node) && node.text === name && (ts.isImportSpecifier(parent) || ts.isImportClause(parent)
      || ts.isNamespaceImport(parent) || ts.isVariableDeclaration(parent) || ts.isParameter(parent)
      || ts.isBindingElement(parent) || ts.isFunctionDeclaration(parent) || ts.isClassDeclaration(parent))
      && parent.name === node) count += 1;
    ts.forEachChild(node, child => {
      visit(child);
    });
  };
  visit(source);
  return count;
}

// whether every limit added in a file reads back from its edited text as the index reads a limit: the class it names,
// through the one binding of the class function's name the file holds
function readsBack(context: Context, file: string, edits: readonly SourceEdit[], limits: readonly Placed[]): boolean {
  const { port } = context.input;
  const text = applyEdits(port.read(file) ?? "", edits);
  const modules = new SourceModules({ list: directory => port.list(directory),
    read: path => path === file ? text : port.read(path) }, within);
  const module = modules.module(file);
  if (module === undefined) return false;
  const resolver = new LimitResolver(modules, context.classes);
  const found = new RegistrationFinder(modules, []).find(module).registrations;
  // a position moves by what the edits before it add
  const moved = (at: number): number => edits.reduce((position, { start, end, newText }) =>
    start < at ? position + newText.length - (end - start) : position, at);
  return limits.every(({ at, to }) => {
    const registration = found.find(({ call }) => runnerPosition(call) === moved(at));
    const argument = registration === undefined ? undefined : limitArgument(registration);
    const expression = argument !== undefined && "expression" in argument ? unwrap(argument.expression) : undefined;
    if (expression === undefined || !ts.isCallExpression(expression) || !ts.isIdentifier(expression.expression)) return false;
    const source = resolver.resolve(module, expression);
    return source.kind === "class" && source.call.className === to.name
      && bindingsOf(module.source, expression.expression.text) === 1;
  });
}

// each call a default's cases need more at, placed or listed, apart from one whose need the default already meets
function placements(context: Context): { readonly placed: readonly Placed[]; readonly listed: readonly EditListing[] } {
  const { table, plan } = context.input;
  const items = plan.listed.filter((item): item is DefaultCase => item.kind === "default-case");
  const outcomes = callNeeds(context, items).flatMap(need => {
    if (!("needs" in need)) return [need];
    const defaultMs = table.classes[need.declaration.className];
    return defaultMs !== undefined && need.needs.linuxMs <= defaultMs ? [] : [place(context, need)];
  });
  return { placed: outcomes.filter((outcome): outcome is Placed => "edit" in outcome),
    listed: outcomes.filter((outcome): outcome is EditListing => "reason" in outcome) };
}

// a file whose added limits do not all read back, beside the other edits in it, keeps none of them nor their import
function callLimits(context: Context, others: readonly Written[]): { written: Written[]; listed: EditListing[] } {
  const { placed, listed } = placements(context);
  const written: Written[] = [];
  const unread: EditListing[] = [];
  for (const file of new Set(placed.map(({ edit }) => edit.file))) {
    const own = placed.filter(({ edit }) => edit.file === file);
    const importer = own.find(({ imports }) => imports)?.module;
    const added = [...own, ...importer === undefined ? [] : [{ edit: importEdit(context, importer) }]];
    const edits = [...others, ...added].flatMap(({ edit }) => edit.file === file ? [edit] : []);
    if (readsBack(context, file, edits, own)) written.push(...added);
    else unread.push(...own.map(({ unread: listing }) => listing));
  }
  return { written, listed: [...listed, ...unread] };
}

// each class the edits name that the table lacks, once by name
function additions(table: TimeLimitTable, written: readonly Written[]): FitClass[] {
  const added = new Map<string, FitClass>();
  for (const { to } of written) {
    if (to === undefined || Object.hasOwn(table.classes, to.name)) continue;
    const known = added.get(to.name);
    if (known !== undefined && known.linuxMs !== to.linuxMs) {
      throw new Error(`The rewrite names class ${to.name} at ${known.linuxMs} ms and at ${to.linuxMs} ms. Name each added `
        + "class once and retry.");
    }
    added.set(to.name, { name: to.name, linuxMs: to.linuxMs, added: true });
  }
  return [...added.values()].sort((left, right) => left.linuxMs - right.linuxMs || compareText(left.name, right.name));
}

/** the edits that write a plan's class changes at their declarations and give each default's case that needs more its own class */
export function planSourceEdits(input: SourceEditInput): SourceEdits {
  const modules = new SourceModules(input.port, within);
  const named = [...input.plan.raises.map(({ to }) => to), ...input.plan.listed.flatMap(item =>
    item.kind === "default-case" ? [item.needs] : [])];
  const classes = { ...input.table, classes: { ...Object.fromEntries(named.map(({ name, linuxMs }) => [name, linuxMs])),
    ...input.table.classes } };
  const context: Context = { input, modules, classes, resolver: new LimitResolver(modules, classes),
    finder: new RegistrationFinder(modules, []),
    declarations: new Map(input.mapping.declarations.map(declaration => [declaration.id, declaration])),
    registrations: new Map(input.index.registrations.map(registration => [registration.id, registration])) };
  const changes = input.plan.raises.flatMap(raise => raised(context, raise) ?? []);
  const rewrites = changes.filter((change): change is Rewritten => "edit" in change);
  const calls = callLimits(context, rewrites);
  const written = [...rewrites, ...calls.written];
  return {
    readAt: input.readAt,
    edits: written.map(({ edit }) => edit).sort((left, right) => compareText(left.file, right.file)
      || left.start - right.start),
    rewritten: rewrites.map(({ id, to }) => ({ id, className: to.name })),
    added: additions(input.table, written),
    listed: [...changes.filter((change): change is EditListing => "reason" in change), ...calls.listed]
      .sort((left, right) => compareText(left.id, right.id) || compareText(left.reason, right.reason)),
  };
}
