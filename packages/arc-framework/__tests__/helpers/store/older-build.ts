/** a build from before the direction documents, to run beside this one in the same clone. it is this build with what the
 * documents added taken out of it, worked out from the registry, so it stays right as either of them changes. it keeps every
 * other change, so a failure of older builds that was repaired apart from the documents shows only in the unguarded one. */
import { readFile } from "node:fs/promises";
import { expect, vi } from "vitest";
import { FAMILY_IDS, familyOf, KIND_SHAPES, type FamilyId, type KindId } from "../../../src/lib/store/catalog.js";
import { FAMILY_REGISTRY, KIND_MECHANISMS } from "../../../src/lib/store/registry.js";
import { runHandlerAt, type HandlerRunResult } from "../handler.js";
import { dispatchRegisteredCli } from "../registered-cli.js";
import { projectionIndexIssues } from "./projection/index-schema-check.js";
import { takeProjectionIndexViolations } from "./projection/index-schema-guard.js";

const CATALOG = "../../../src/lib/store/catalog.js", REGISTRY = "../../../src/lib/store/registry.js", CONFIGS = "../../../src/lib/store/kinds/entry-configs.js",
  FILES = "../../../src/lib/layout/file-identification.js", READER = "../../../src/lib/direction/read-direction.js",
  ADMISSION = "../../../src/lib/store/ref/path-admission.js";

/** the families that the documents added. every one of them stands outside the state token, and none did before them */
export const ADDED_FAMILIES: readonly FamilyId[] = FAMILY_IDS.filter(id => FAMILY_REGISTRY[id].outsideToken === true);
/** the kinds of those families: each document, and the conflicts over it */
export const ADDED_KINDS: readonly KindId[] = (Object.keys(KIND_SHAPES) as KindId[]).filter(kind => ADDED_FAMILIES.includes(familyOf(kind)));
/** the kinds of address that a document's file has */
const ADDED_ADDRESSES: readonly string[] = ADDED_KINDS.flatMap(kind => {
  const { projection } = KIND_MECHANISMS[kind];
  return typeof projection === "string" ? [] : [projection.kind];
});
const ADDED_PATTERNS: readonly string[] = ADDED_FAMILIES.flatMap(id => {
  const { ref } = FAMILY_REGISTRY[id];
  return ref !== null && "pattern" in ref ? [ref.pattern] : [];
});

function without(entries: object, names: readonly string[]): void { for (const name of names) Reflect.deleteProperty(entries, name); }

/** set the next modules to load up as the older build. each module changes its own tables as it loads, so that every other
 * one, and what it works out from them itself, sees them without the documents. */
function replaceModules(): void {
  vi.doMock(CATALOG, async importOriginal => {
    const catalog = await importOriginal<typeof import("../../../src/lib/store/catalog.js")>();
    // a reference to a kind that is not there does not parse, and that holds for one that a removal names too
    without(catalog.KIND_SHAPES, ADDED_KINDS);
    return catalog;
  });
  vi.doMock(REGISTRY, async importOriginal => {
    const registry = await importOriginal<typeof import("../../../src/lib/store/registry.js")>();
    without(registry.KIND_MECHANISMS, ADDED_KINDS);
    // each family had its name set aside before it had a ref
    for (const id of ADDED_FAMILIES) {
      const family = { ...registry.FAMILY_REGISTRY[id], ref: null, reserved: true };
      without(family, ["outsideToken"]);
      Object.assign(registry.FAMILY_REGISTRY, { [id]: family });
    }
    return { ...registry, PERMANENT_REF_PATTERNS: registry.PERMANENT_REF_PATTERNS.filter(pattern => !ADDED_PATTERNS.includes(pattern)),
      STORE_FAMILIES: FAMILY_IDS.map(id => registry.FAMILY_REGISTRY[id]) };
  });
  vi.doMock(CONFIGS, async importOriginal => {
    const configs = await importOriginal<typeof import("../../../src/lib/store/kinds/entry-configs.js")>();
    without(configs.ENTRY_CONFIGS, ADDED_KINDS);
    return configs;
  });
  vi.doMock(FILES, async importOriginal => {
    const files = await importOriginal<typeof import("../../../src/lib/layout/file-identification.js")>();
    return { ...files, identifyArcFileAddress: (...input: Parameters<typeof files.identifyArcFileAddress>) => {
      const address = files.identifyArcFileAddress(...input);
      return address !== null && ADDED_ADDRESSES.includes(address.kind) ? null : address;
    } };
  });
  // all that is shown of a document is read through this one module, which an older build does not have
  vi.doMock(READER, () => ({ readDirection: () => Promise.resolve({ kind: "absent" }) }));
}

/** take out the check that has a build report a record kind that it does not have. a build from before that check meets such
 * a kind where it looks up the kind's own row, which is not there. */
function replaceKindCheck(): void {
  vi.doMock(ADMISSION, async importOriginal => {
    const admission = await importOriginal<typeof import("../../../src/lib/store/ref/path-admission.js")>();
    return { ...admission, checkRecordKind: () => undefined,
      checkRefKey: (...[reference, registry, ...rest]: Parameters<typeof admission.checkRefKey>) =>
        admission.checkRefKey(reference, { ...registry, [reference.kind]: registry[reference.kind] }, ...rest) };
  });
}

/** load the helpers for clones, with this build's modules, as a test's first step. a command that ran in an earlier test
 * took the modules of the helpers loaded before it along. */
export async function cloneHelpers(): Promise<typeof import("./projection/direction-clones.js")> {
  vi.resetModules();
  return import("./projection/direction-clones.js");
}

/** load modules of the older build and look at them */
export async function loadOlder<T>(look: () => Promise<T>): Promise<T> {
  vi.resetModules();
  replaceModules();
  try { return await look(); } finally { restoreModules(); }
}

function restoreModules(): void { for (const path of [CATALOG, REGISTRY, CONFIGS, FILES, READER, ADMISSION]) vi.doUnmock(path); }

/** the build that runs a command. the unguarded one is an older build that also lacks the check of a record's kind. */
export type Build = "unguarded" | "older" | "this";

/** run one `arc` command in a checkout, from the registered command down, in one of these builds. each run loads its build
 * afresh, as a process of its own would. a test opens no store and runs no helper that writes after it. */
export async function arc(build: Build, checkout: string, ...argv: readonly string[]): Promise<HandlerRunResult> {
  if (build !== "this") replaceModules();
  if (build === "unguarded") replaceKindCheck();
  try {
    return await runHandlerAt(checkout, async () => {
      // the process itself ends an error that no command caught with its message and a failure
      try { await dispatchRegisteredCli(["--no-input", ...argv]); }
      catch (error) { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 1; }
    });
  } finally {
    restoreModules();
    if (build !== "this") await expectOwnIndexes();
  }
}

/** hold each index that the older build wrote to this build's schemas, since its own have no entry for a document */
async function expectOwnIndexes(): Promise<void> {
  for (const { path } of takeProjectionIndexViolations()) {
    const written = await readFile(path, "utf8").catch(() => null);
    if (written !== null) expect(projectionIndexIssues(path, written), path).toBeNull();
  }
}
