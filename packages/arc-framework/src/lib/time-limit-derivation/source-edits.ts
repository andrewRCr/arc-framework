/** turn planned classes into source edits at their declarations and at cases that need more than their default */

import { posix } from "node:path";
import ts from "typescript";
import { isSyntaxValueReference } from "../syntax-bindings.js";
import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { compareText } from "./arithmetic.js";
import type { FitClass } from "./classes.js";
import type { FirstDerivationListing } from "./first-derivation.js";
import { CLASS_FUNCTION_MODULE, LimitResolver, NESTED_RUN_LIMIT_MODULE, type ClassCall,
  type LimitFunction } from "./limit-sources.js";
import type { ClassRaise, Listed } from "./plan.js";
import { limitArgument, RegistrationFinder, runnerPosition, type FoundRegistration } from "./registrations.js";
import type { MappedDeclaration } from "./row-mapping.js";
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
  /** a lower class, or a rename without a raise in raise mode */
  | "lowering"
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
  /** the calls at which an explicit class now replaces the project default */
  readonly placedDefaults?: readonly { readonly registration: string; readonly className: string }[];
  /** in first mode, the classes successfully placed at calls that inherit their default */
  readonly placedDefaultClasses?: readonly string[];
  /** in first mode, the IDs of declarations whose own class change could not be written */
  readonly unwritten?: readonly string[];
}

/** a mapped or scanned class call and the registrations through which it serves cases */
export type SourceEditDeclaration = Pick<MappedDeclaration, "id" | "className" | "cases" | "call" | "nested" | "calls">;

/** what the edits are made from */
export interface SourceEditInput {
  /** the class changes to write and the listings that can give a default's cases their own classes */
  readonly plan: { readonly raises: readonly ClassRaise[]; readonly listed: readonly FirstDerivationListing[] };
  readonly mapping: { readonly declarations: readonly SourceEditDeclaration[] };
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
  /** replace nested wrappers and permit equal-value renames in the first derivation */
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
  readonly declarations: ReadonlyMap<string, SourceEditDeclaration>;
  readonly registrations: ReadonlyMap<string, Registration>;
}

type DefaultCase = Extract<Listed, { readonly kind: "default-case" }>;

/** a call whose cases inherit a default, and the highest class any of them needs */
interface CallNeed {
  readonly registration: string;
  readonly declaration: SourceEditDeclaration;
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
  readonly nested?: true;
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

function limitCallAt({ resolver }: Context, module: SourceModule, at: SourceSpot,
  kind: LimitFunction): ts.CallExpression | undefined {
  const position = offsetOf(module, at);
  if (position === undefined) return undefined;
  const calls = callsAt(module.source, position).filter(found => resolver.functionOf(module, found) === kind);
  return calls.length === 1 ? calls[0] : undefined;
}

function replacement(module: SourceModule, start: number, end: number, newText: string): SourceEdit {
  return { file: module.path, start, end, oldText: module.source.text.slice(start, end), newText };
}

function classText(context: Context, site: ClassCall, className: string):
  { readonly module: SourceModule; readonly call: ts.CallExpression; readonly edit: SourceEdit } | undefined {
  const module = context.modules.module(site.file);
  if (module === undefined) return undefined;
  const call = limitCallAt(context, module, site, "class");
  const argument = call?.arguments.length === 1 ? call.arguments[0] : undefined;
  const literal = argument === undefined ? undefined : unwrap(argument);
  if (call === undefined || literal === undefined || !ts.isStringLiteralLike(literal) || literal.text !== className) {
    return undefined;
  }
  const edit = replacement(module, literal.getStart(module.source) + 1, literal.end - 1, className);
  return edit.oldText === className || context.input.firstDerivation === true ? { module, call, edit } : undefined;
}

function withoutWrapper(context: Context, found: NonNullable<ReturnType<typeof classText>>, at: SourceSpot,
  name: string): SourceEdit | undefined {
  const { module, call, edit } = found;
  if (module.path !== at.file) return undefined;
  const outer = limitCallAt(context, module, at, "nested");
  const argument = outer?.arguments.length === 1 ? outer.arguments[0] : undefined;
  if (outer === undefined || argument === undefined || unwrap(argument) !== call) return undefined;
  const { source } = module;
  const inner = source.text.slice(call.getStart(source), edit.start) + name + source.text.slice(edit.end, call.end);
  return replacement(module, outer.getStart(source), outer.end, inner);
}

function raised(context: Context, { id, from, to }: ClassRaise): Rewritten | EditListing | undefined {
  const declaration = context.declarations.get(id);
  const listed = (reason: EditReason): EditListing => ({ reason, id, from, to: to.name, cases: declaration?.cases ?? [] });
  const fromMs = context.input.table.classes[from];
  const first = context.input.firstDerivation === true;
  if (declaration?.className !== from || fromMs === undefined) return listed("no-declaration");
  if (to.linuxMs < fromMs) return listed("lowering");
  const wrapper = first ? declaration.nested?.outer : undefined;
  if (to.name === from && wrapper === undefined) return undefined;
  if (!first && to.linuxMs === fromMs) return listed("lowering");
  const found = classText(context, declaration.call, from);
  if (found === undefined) return listed("no-class-call");
  if (wrapper === undefined) return { id, edit: { ...found.edit, newText: to.name }, to };
  const edit = withoutWrapper(context, found, wrapper, to.name);
  return edit === undefined ? listed("no-class-call") : { id, edit, to, nested: true };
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
  // a `for` table's call takes its options before the body and no limit after it
  if (args.length === 2 && isBody(module, second)) {
    return found.chain.modifiers.includes("for") ? at(second.getStart(module.source), `{ timeout: ${limit} }, `)
      : at(second.end, `, ${limit}`);
  }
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

function namesBinding(node: ts.Identifier): boolean {
  const { parent } = node;
  if (ts.isExportSpecifier(parent)) {
    return parent.parent.parent.moduleSpecifier === undefined && (parent.propertyName ?? parent.name) === node;
  }
  return ts.isTypeQueryNode(parent) || isSyntaxValueReference(node);
}

function usedNestedImports(module: SourceModule, removed: readonly SourceEdit[]): ReadonlySet<ts.Node> {
  const used = new Set<ts.Node>();
  const visit = (node: ts.Node): void => {
    if (removed.some(({ start, end }) => node.pos >= start && node.end <= end)) return;
    if (ts.isIdentifier(node) && namesBinding(node)) {
      const binding = module.lookup(node);
      const at = node.getStart(module.source);
      if (binding !== undefined && !removed.some(({ start, end }) => start <= at && at < end)) used.add(binding);
    }
    ts.forEachChild(node, visit);
  };
  visit(module.source);
  return used;
}

function dropNames(module: SourceModule, bindings: ts.NamedImports, dropped: ReadonlySet<ts.ImportSpecifier>):
  SourceEdit[] {
  const edits: SourceEdit[] = [];
  let first: ts.ImportSpecifier | undefined;
  let kept: ts.ImportSpecifier | undefined;
  for (const name of bindings.elements) {
    if (dropped.has(name)) {
      first ??= name;
      continue;
    }
    if (first !== undefined) edits.push(replacement(module, first.getStart(module.source), name.getStart(module.source), ""));
    first = undefined;
    kept = name;
  }
  if (first !== undefined && kept !== undefined) edits.push(replacement(module, kept.end, bindings.elements.end, ""));
  return edits;
}

function dropNestedImport(context: Context, module: SourceModule, declaration: ts.ImportDeclaration,
  used: ReadonlySet<ts.Node>, edits: readonly Written[]): SourceEdit[] {
  const { source } = module;
  const clause = declaration.importClause;
  const bindings = clause?.namedBindings;
  if (bindings === undefined || !ts.isNamedImports(bindings)) return [];
  const dropped = new Set(bindings.elements.filter(element => {
    if (element.isTypeOnly || used.has(element)) return false;
    const found = context.modules.declared(module, element.name);
    return found.kind === "declaration" && found.module.path === NESTED_RUN_LIMIT_MODULE
      && ts.isFunctionDeclaration(found.node) && found.node.name?.text === "nestedRunLimit";
  }));
  if (dropped.size === 0) return [];
  if (dropped.size < bindings.elements.length) return dropNames(module, bindings, dropped);
  if (clause?.name !== undefined) return [replacement(module, clause.name.end, bindings.end, "")];
  const end = declaration.end;
  const insertAtEnd = edits.some(({ edit }) => edit.file === module.path && edit.start === end);
  const newline = insertAtEnd ? "" : /^[ \t]*\r?\n/u.exec(source.text.slice(end))?.[0] ?? "";
  return [replacement(module, declaration.getStart(source), end + newline.length, "")];
}

function nestedImports(context: Context, rewrites: readonly Rewritten[], written: readonly Written[]): Written[] {
  const removed = rewrites.filter(rewrite => rewrite.nested).map(({ edit }) => edit);
  return [...new Set(removed.map(({ file }) => file))].flatMap(file => {
    const module = context.modules.module(file);
    if (module === undefined) return [];
    const used = usedNestedImports(module, removed.filter(edit => edit.file === file));
    return valueImports(module).flatMap(declaration => dropNestedImport(context, module, declaration, used, written))
      .map(edit => ({ edit }));
  });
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
function placements(context: Context, rewrites: readonly Rewritten[]): { readonly placed: readonly Placed[]; readonly listed: readonly EditListing[] } {
  const { table, plan } = context.input;
  const rewritten = new Map(rewrites.map(({ id, to }) => [id, to.linuxMs]));
  const items = plan.listed.filter((item): item is DefaultCase => item.kind === "default-case");
  const outcomes = callNeeds(context, items).flatMap(need => {
    if (!("needs" in need)) return [need];
    const interim = table.classes[need.declaration.className];
    const defaultMs = context.input.firstDerivation === true ? rewritten.get(need.declaration.id) ?? interim : interim;
    return defaultMs !== undefined && need.needs.linuxMs <= defaultMs ? [] : [place(context, need)];
  });
  return { placed: outcomes.filter((outcome): outcome is Placed => "edit" in outcome),
    listed: outcomes.filter((outcome): outcome is EditListing => "reason" in outcome) };
}

// a file whose added limits do not all read back, beside the other edits in it, keeps none of them nor their import
function callLimits(context: Context, rewrites: readonly Rewritten[]):
  { written: Written[]; listed: EditListing[]; classes: string[]; placed: NonNullable<SourceEdits["placedDefaults"]>[number][] } {
  const { placed, listed } = placements(context, rewrites);
  const written: Written[] = [];
  const unread: EditListing[] = [];
  const applied: NonNullable<SourceEdits["placedDefaults"]>[number][] = [];
  for (const file of new Set(placed.map(({ edit }) => edit.file))) {
    const own = placed.filter(({ edit }) => edit.file === file);
    const importer = own.find(({ imports }) => imports)?.module;
    const added = [...own, ...importer === undefined ? [] : [{ edit: importEdit(context, importer) }]];
    const edits = [...rewrites, ...added].flatMap(({ edit }) => edit.file === file ? [edit] : []);
    if (readsBack(context, file, edits, own)) {
      written.push(...added);
      for (const { to, unread: { id: registration } } of own) applied.push({ registration, className: to.name });
    } else unread.push(...own.map(({ unread: listing }) => listing));
  }
  const classes = [...new Set(applied.map(({ className }) => className))].sort(compareText);
  return { written, listed: [...listed, ...unread], classes, placed: applied };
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
  if (input.firstDerivation === true) written.push(...nestedImports(context, rewrites, written));
  const refused = changes.filter((change): change is EditListing => "reason" in change);
  return {
    readAt: input.readAt,
    edits: written.map(({ edit }) => edit).sort((left, right) => compareText(left.file, right.file)
      || left.start - right.start),
    rewritten: rewrites.map(({ id, to }) => ({ id, className: to.name })),
    added: additions(input.table, written),
    ...calls.placed.length === 0 ? {} : { placedDefaults: calls.placed },
    ...input.firstDerivation === true ? { placedDefaultClasses: calls.classes, unwritten: refused.map(({ id }) => id) } : {},
    listed: [...refused, ...calls.listed]
      .sort((left, right) => compareText(left.id, right.id) || compareText(left.reason, right.reason)),
  };
}
