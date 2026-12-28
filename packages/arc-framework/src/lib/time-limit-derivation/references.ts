/** name a declaration by a reference that survives a line shift, and find the one declaration a reference names */

import { compareText } from "./arithmetic.js";
import { spotId } from "./declarations.js";
import type { LimitSource } from "./limit-sources.js";
import type { MappedDeclaration, RowMapping } from "./row-mapping.js";
import type { TestSourceIndex } from "./source-index.js";

/** a declaration named by its binding, or for an unnamed call by its file and the full names of the cases it registers */
export type DeclarationReference =
  | { readonly kind: "binding"; readonly file: string; readonly name: string }
  | { readonly kind: "call"; readonly file: string; readonly cases: readonly string[] };

/**
 * why a declaration takes no reference until it has a named binding: a hook's, a helper's or a project default's limit
 * at an unnamed call, a call with no case mapped to it, or a limit the index knows no declaration at, such as one in a
 * test body
 */
export type ReferenceRefusal = "hook" | "helper" | "default" | "no-cases" | "unnamed";

/** a declaration's reference, or why it has none */
export type Referenced = { readonly reference: DeclarationReference } | { readonly refused: ReferenceRefusal };

/** a unique declaration, a fixed limit's binding and value, or the absence of a unique match */
export type Resolved =
  | { readonly found: "one"; readonly id: string }
  | { readonly found: "fixed"; readonly id: string; readonly ms: number }
  | { readonly found: "none" }
  | { readonly found: "several"; readonly ids: readonly string[] };

type Declarations = Pick<RowMapping, "declarations">;

// an unnamed call's declaration: a case's or suite's own limit set at the call itself
function isCall({ binding, kind }: MappedDeclaration): boolean {
  return binding === undefined && (kind === "case" || kind === "suite");
}

function resolved(ids: Iterable<string>): Resolved {
  const found = [...new Set(ids)].sort(compareText);
  const [only] = found;
  if (only === undefined) return { found: "none" };
  return found.length === 1 ? { found: "one", id: only } : { found: "several", ids: found };
}

function sitesOf(source: LimitSource): string[] {
  if (source.kind === "class") return [spotId(source.call)];
  if (source.kind === "nested") return [spotId(source.inner)];
  if (source.kind !== "candidates") return [];
  return source.candidates.flatMap(site => site.kind === "class" ? [spotId(site.call)]
    : site.kind === "nested" ? [spotId(site.inner)] : []);
}

/** the reference that names a mapping's declaration across line shifts, or why it takes none */
export function referenceOf(id: string, { declarations }: Declarations): Referenced {
  const declaration = declarations.find(item => item.id === id);
  if (declaration === undefined) return { refused: "unnamed" };
  return declarationReference(declaration);
}

/** name an already identified declaration across line shifts */
export function declarationReference(declaration: MappedDeclaration): Referenced {
  const { binding, kind, call, cases } = declaration;
  if (binding !== undefined) return { reference: { kind: "binding", file: binding.file, name: binding.name } };
  if (kind === "hook" || kind === "helper" || kind === "default") return { refused: kind };
  if (cases.length === 0) return { refused: "no-cases" };
  return { reference: { kind: "call", file: call.file, cases: cases.map(({ fullName }) => fullName).sort(compareText) } };
}

/**
 * the declaration a reference names in the source and mapping as they stand: a binding by its file and name, which must
 * be the only one of that name there, or an unnamed call by the one call every named case is mapped to. a binding to a
 * single checked literal resolves to its binding ID and value.
 */
export function resolveReference(reference: DeclarationReference, index: TestSourceIndex, { declarations }: Declarations):
  Resolved {
  if (reference.kind === "binding") {
    const named = index.bindings.filter(({ binding }) => binding.file === reference.file && binding.name === reference.name);
    const [only] = named;
    if (only === undefined) return { found: "none" };
    if (named.length === 1) {
      const { binding, source } = only;
      if (source.kind === "checked" && source.valueMs !== undefined) {
        return { found: "fixed", id: binding.id, ms: source.valueMs };
      }
      return resolved(sitesOf(source));
    }
    return { found: "several", ids: [...new Set(named.flatMap(({ source }) => sitesOf(source)))].sort(compareText) };
  }
  const byCase = new Map(declarations.filter(isCall).flatMap(declaration => declaration.cases
    .filter(({ file }) => file === reference.file).map(({ fullName }) => [fullName, declaration.id] as const)));
  const ids = reference.cases.map(fullName => byCase.get(fullName));
  return ids.includes(undefined) ? { found: "none" } : resolved(ids.flatMap(id => id === undefined ? [] : [id]));
}
