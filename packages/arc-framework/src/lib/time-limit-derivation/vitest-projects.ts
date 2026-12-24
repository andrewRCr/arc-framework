/** the Vitest projects a package's config declares, read from its source without running it, and which collects a file */

import ts from "typescript";
import { globPattern } from "../vitest-reach.js";
import type { LimitResolver, LimitSource } from "./limit-sources.js";
import { propertyKey, spotOf, unwrap, type SourceModule, type SourceModules } from "./source-modules.js";

/** the package-relative path of the Vitest config */
export const VITEST_CONFIG = "vitest.config.ts";

/** a project of the config, with what it settles: its globs, or none when the config does not settle them */
export interface VitestProject {
  /** its literal name, else its 1-based place among the projects */
  readonly name: string;
  readonly include?: readonly string[];
  readonly exclude?: readonly string[];
  readonly testTimeout: LimitSource;
  readonly hookTimeout: LimitSource;
}

/** the project that collects a file, or why no one project does */
export type ProjectMembership =
  | { readonly kind: "project"; readonly project: VitestProject }
  | { readonly kind: "unresolved"; readonly reason: "no-project" | "several-projects" | "config";
    readonly projects: readonly string[] };

interface Located {
  readonly module: SourceModule;
  readonly expression: ts.Expression;
}

/** an object's keys as far as its source settles them: those set for certain, those that may be set, and any key */
interface Fields {
  readonly values: Map<string, Located>;
  readonly uncertain: Set<string>;
  open: boolean;
}

type Field = Located | "absent" | "unsettled";

// a glob in a syntax beyond `*` and `**`, which `globPattern` would read as literal text
const unsupportedGlob = /[{}[\]?!()+@]/u;

function field({ values, uncertain, open }: Fields, key: string): Field {
  return values.get(key) ?? (open || uncertain.has(key) ? "unsettled" : "absent");
}

function openUp(fields: Fields): void {
  for (const key of fields.values.keys()) fields.uncertain.add(key);
  fields.values.clear();
  fields.open = true;
}

/** read the config's projects, their globs and where each takes its case and hook defaults */
export class ProjectReader {
  constructor(private readonly modules: SourceModules, private readonly resolver: LimitResolver,
    private readonly defaultExclude: readonly string[]) {}

  /** every project in config order, or undefined when the config's projects are not a literal list */
  read(): VitestProject[] | undefined {
    const module = this.modules.module(VITEST_CONFIG);
    const exported = module?.source.statements.find(statement => ts.isExportAssignment(statement)
      && !statement.isExportEquals);
    if (module === undefined || exported === undefined || !ts.isExportAssignment(exported)) return undefined;
    const config = unwrap(exported.expression);
    const argument = ts.isCallExpression(config) && this.isPackageName(module, config.expression, "vitest/config",
      "defineConfig") ? config.arguments[0] : config;
    const test = argument === undefined ? "unsettled" : field(this.fields({ module, expression: argument }), "test");
    const projects = typeof test === "string" ? test : field(this.fields(test), "projects");
    const list = typeof projects === "string" ? undefined : this.value(projects);
    if (list === undefined || !ts.isArrayLiteralExpression(list.expression)) return undefined;
    const { elements } = list.expression;
    return elements.map((element, index) => this.project({ module: list.module, expression: element }, index));
  }

  private project(located: Located, index: number): VitestProject {
    const test = field(this.fields(located), "test");
    const fields = typeof test === "string" ? { values: new Map(), uncertain: new Set<string>(), open: true }
      : this.fields(test);
    const name = this.literal(field(fields, "name")) ?? `#${index + 1}`;
    const include = this.globs(field(fields, "include"));
    const exclude = field(fields, "exclude");
    const at = spotOf(located.module, located.expression.getStart());
    const limit = (option: string): LimitSource => {
      const value = field(fields, option);
      return typeof value === "string" ? { kind: "unresolved", reason: value, at, through: [] }
        : this.resolver.resolve(value.module, value.expression);
    };
    return { name, ...include === undefined ? {} : { include },
      ...exclude === "absent" ? { exclude: [...this.defaultExclude] } : this.excluded(exclude),
      testTimeout: limit("testTimeout"), hookTimeout: limit("hookTimeout") };
  }

  private excluded(exclude: Field): { exclude?: string[] } {
    const globs = this.globs(exclude);
    return globs === undefined ? {} : { exclude: globs };
  }

  private globs(value: Field): string[] | undefined {
    const globs = typeof value === "string" ? undefined : this.strings(value);
    return globs?.some(glob => unsupportedGlob.test(glob)) === true ? undefined : globs;
  }

  private literal(value: Field): string | undefined {
    const located = typeof value === "string" ? undefined : this.value(value);
    return located !== undefined && ts.isStringLiteralLike(located.expression) ? located.expression.text : undefined;
  }

  // a constant's value, followed through the names bound to it
  private value(located: Located, depth = 0): Located {
    const expression = unwrap(located.expression);
    const declared = ts.isIdentifier(expression) && depth < 16 ? this.modules.declared(located.module, expression)
      : undefined;
    if (declared?.kind !== "declaration" || !ts.isVariableDeclaration(declared.node)
      || declared.node.initializer === undefined || (declared.node.parent.flags & ts.NodeFlags.Const) === 0) {
      return { module: located.module, expression };
    }
    return this.value({ module: declared.module, expression: declared.node.initializer }, depth + 1);
  }

  private fields(located: Located): Fields {
    const fields: Fields = { values: new Map(), uncertain: new Set(), open: false };
    const { module, expression } = this.value(located);
    if (!ts.isObjectLiteralExpression(expression)) {
      fields.open = true;
      return fields;
    }
    for (const property of expression.properties) {
      if (ts.isSpreadAssignment(property)) {
        this.spread(fields, { module, expression: property.expression });
        continue;
      }
      const key = propertyKey(property.name);
      const value = ts.isPropertyAssignment(property) ? property.initializer
        : ts.isShorthandPropertyAssignment(property) ? property.name : undefined;
      if (key === undefined) openUp(fields);
      else if (value === undefined) {
        fields.values.delete(key);
        fields.uncertain.add(key);
      } else {
        fields.values.set(key, { module, expression: value });
        fields.uncertain.delete(key);
      }
    }
    return fields;
  }

  // a spread sets what its object sets, and a conditional spread makes each key either branch sets uncertain
  private spread(fields: Fields, located: Located): void {
    const { module, expression } = this.value(located);
    const branches = ts.isConditionalExpression(expression) ? [expression.whenTrue, expression.whenFalse] : undefined;
    for (const branch of branches ?? [expression]) {
      const inner = this.fields({ module, expression: branch });
      if (inner.open) openUp(fields);
      for (const [key, value] of inner.values) {
        if (branches === undefined) {
          fields.values.set(key, value);
          fields.uncertain.delete(key);
        } else {
          fields.values.delete(key);
          fields.uncertain.add(key);
        }
      }
      for (const key of inner.uncertain) {
        fields.values.delete(key);
        fields.uncertain.add(key);
      }
    }
  }

  private strings(located: Located): string[] | undefined {
    const { module, expression } = this.value(located);
    if (ts.isPropertyAccessExpression(expression)) {
      return expression.name.text === "exclude" && this.isPackageName(module, expression.expression, "vitest/config",
        "configDefaults") ? [...this.defaultExclude] : undefined;
    }
    if (!ts.isArrayLiteralExpression(expression)) return undefined;
    const globs: string[] = [];
    for (const element of expression.elements) {
      const inner = ts.isSpreadElement(element) ? this.strings({ module, expression: element.expression })
        : this.literalStrings(element);
      if (inner === undefined) return undefined;
      globs.push(...inner);
    }
    return globs;
  }

  private literalStrings(element: ts.Expression): string[] | undefined {
    const value = unwrap(element);
    return ts.isStringLiteralLike(value) ? [value.text] : undefined;
  }

  private isPackageName(module: SourceModule, node: ts.Expression, specifier: string, name: string): boolean {
    const identifier = unwrap(node);
    if (!ts.isIdentifier(identifier)) return false;
    const declared = this.modules.declared(module, identifier);
    return declared.kind === "package" && declared.specifier === specifier && declared.name === name;
  }
}

/** a lookup of the project that collects a file, by its include and exclude globs over its package-relative path */
export function projectMembership(projects: readonly VitestProject[] | undefined): (file: string) => ProjectMembership {
  const unsettled = projects === undefined ? [] : projects.filter(({ include, exclude }) => include === undefined
    || exclude === undefined).map(({ name }) => name);
  const compiled = (projects ?? []).map(project => ({ project, include: (project.include ?? []).map(globPattern),
    exclude: (project.exclude ?? []).map(globPattern) }));
  return file => {
    if (projects === undefined || unsettled.length > 0) return { kind: "unresolved", reason: "config", projects: unsettled };
    const matched = compiled.filter(({ include, exclude }) => include.some(glob => glob.test(file))
      && !exclude.some(glob => glob.test(file))).map(({ project }) => project);
    const [only] = matched;
    if (matched.length === 1 && only !== undefined) return { kind: "project", project: only };
    return { kind: "unresolved", reason: matched.length === 0 ? "no-project" : "several-projects",
      projects: matched.map(({ name }) => name) };
  };
}
