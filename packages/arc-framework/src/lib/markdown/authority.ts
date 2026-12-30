/** repository-relative authority and selection for Markdown operations */

import { join } from "node:path";
import { UserFacingError } from "../errors.js";
import { buildConfigMap } from "../config/index.js";
import { INTERNAL_DIR_SEGMENTS, MANIFEST_FILENAME } from "../constants.js";
import { ArcError, validateManagedPath, type ManagedPath } from "../kernel/index.js";
import { resolveArcPath } from "../layout/index.js";
import { readManifest, validateManifest } from "../manifest/index.js";
import { decideClaim, resolveInstallSet, type InstallResolution } from "../template/claims-resolution.js";
import { loadRecipeFile, refuseAmbiguousInstallClaims } from "../template/recipe.js";
import { listPackageFiles, type PackageListingFs } from "../template/package-listing.js";
import type { Classification, Manifest, Recipe } from "../types.js";
import {
  createBlockedMarkdownCopyError, createMissingMarkdownCopyError, isFrameworkMarkdownCopy, validateMarkdownPath,
} from "./contracts.js";

export { validateMarkdownPath } from "./contracts.js";

const PACKAGE_ARC_PREFIX = "packages/arc-framework/arc/";
const PROJECT_ARC_PREFIX = ".arc/";
const PROJECT_INBOX_PATH = resolveArcPath({ kind: "inbox", scope: { kind: "project" } });

/** stable authority identities consumed by Markdown operation policy */
export type MarkdownAuthorityKind =
  | "package-framework"
  | "rendered-framework"
  | "package-configurable"
  | "project-configurable"
  | "package-scaffold"
  | "project-owned"
  | "derived-readiness"
  | "managed-meta"
  | "excluded";

/** one repository-relative Markdown path and any current package/instance relationship */
export interface MarkdownPathIdentity {
  readonly path: ManagedPath;
  readonly kind: MarkdownAuthorityKind;
  readonly counterpart?: ManagedPath;
  /** the installed Framework Markdown counterpart is absent and can be projected */
  readonly pendingCounterpart?: true;
  readonly classification?: Classification;
}

/** inputs whose combined evidence defines current package/instance relationships */
export interface CreateMarkdownAuthorityOptions {
  readonly recipe: Recipe;
  /** source paths relative to the package template directory */
  readonly listing: readonly string[];
  readonly manifest: Manifest;
  readonly existingPaths: ReadonlySet<string>;
}

/** filesystem boundaries for loading current-install authority evidence */
export interface LoadMarkdownAuthorityOptions {
  readonly root: string;
  readonly readFile: (path: string) => Promise<string>;
  readonly lstat: (path: string) => Promise<MarkdownPathStat>;
  readonly fs?: PackageListingFs;
  /** record absent Framework Markdown copies so the renderer can create them */
  readonly allowPendingFrameworkCopies?: boolean;
}

/** pure classifier over one validated current-install authority index */
export interface MarkdownAuthority {
  classify(path: string): MarkdownPathIdentity;
}

/** loaded current-install evidence and its derived Markdown authority */
export interface LoadedMarkdownAuthority {
  readonly authority: MarkdownAuthority;
  readonly manifest: Manifest;
  readonly recipe: Recipe;
}

interface MarkdownPathStat {
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
}

/** deterministic formatting disposition resolved before content is read */
export type MarkdownFormattingRoute =
  | { readonly action: "format-source"; readonly writes: readonly ManagedPath[] }
  | { readonly action: "format-direct"; readonly writes: readonly [ManagedPath] }
  | { readonly action: "regenerate"; readonly path: ManagedPath }
  | { readonly action: "normalize-meta"; readonly path: ManagedPath }
  | { readonly action: "refuse"; readonly reason: "wrong-direction" | "excluded"; readonly remedy?: ManagedPath };

interface Relationship {
  readonly source: ManagedPath;
  readonly output: ManagedPath;
  readonly classification: Classification;
}

function authorityError(message: string, code = "markdown.authority"): ArcError {
  return new ArcError(message, code as `markdown.${Lowercase<string>}`);
}

/** whether a canonical Markdown path is outside the selected current corpus */
export function isMarkdownPathExcluded(path: ManagedPath): boolean {
  const segments = path.split("/");
  return segments.some((segment) => segment === "node_modules" || segment === "venv" || segment.startsWith(".venv"))
    || path.startsWith(".arc/completed/")
    || /^\.arc\/user\/[^/]+\/(?:WORKING-MEMORY|USER-INBOX|INBOX\.USER)\.md$/u.test(path)
    || path === PROJECT_INBOX_PATH
    || /^\.arc\/(?:.*\/)?temp-[^/]*\.md$/u.test(path)
    || path.startsWith("arc/");
}

function isManagedMeta(path: ManagedPath): boolean {
  return /(?:^|\/)(?:meta)-[^/]+\.md$/u.test(path)
    && (path.startsWith(".arc/active/") || path.startsWith(".arc/backlog/"));
}

/**
 * build current package/instance authority from recipe, stored install config, and manifest evidence
 *
 * @param options - validated current-install evidence and paths known to exist
 * @returns a pure repository-relative classifier
 */
export function createMarkdownAuthority(options: CreateMarkdownAuthorityOptions): MarkdownAuthority {
  validateAuthorityManifest(options.manifest);
  const resolution = resolveInstallSet(options.recipe, options.listing, buildConfigMap(options.manifest.install_config));
  return createResolvedMarkdownAuthority(options, resolution);
}

function validateAuthorityManifest(manifest: Manifest): void {
  const manifestValidation = validateManifest(manifest);
  if (!manifestValidation.valid) {
    throw authorityError(
      `Invalid ARC manifest: ${manifestValidation.errors.join("; ")}`,
      "markdown.manifest-invalid",
    );
  }
}

function createResolvedMarkdownAuthority(
  options: Omit<CreateMarkdownAuthorityOptions, "listing"> & {
    readonly pendingOutputs?: ReadonlySet<string>;
    readonly blockedOutputs?: ReadonlyMap<string, string>;
  },
  resolution: InstallResolution,
): MarkdownAuthority {
  refuseAmbiguousInstallClaims(resolution.ambiguous);
  const bySource = new Map<string, Relationship>();
  const byOutput = new Map<string, Relationship>();

  for (const { templatePath, outputPath, classification } of resolution.installed) {
    const source = validateManagedPath(`${PACKAGE_ARC_PREFIX}${templatePath}`);
    const output = validateManagedPath(`${PROJECT_ARC_PREFIX}${outputPath}`);
    const blocker = options.blockedOutputs?.get(output);
    if (blocker !== undefined) throw createBlockedMarkdownCopyError(output, classification, blocker);
    if (!options.existingPaths.has(output) && !options.pendingOutputs?.has(output)) {
      throw createMissingMarkdownCopyError(source, output, classification);
    }
    const manifestEntry = options.manifest.files[outputPath];
    if (manifestEntry !== undefined && manifestEntry.classification !== classification) {
      throw authorityError(`Manifest classification contradicts recipe mapping for ${output}`, "markdown.manifest-contradiction");
    }
    const relationship = { source, output, classification };
    bySource.set(source, relationship);
    byOutput.set(output, relationship);
  }

  return {
    classify(candidate: string): MarkdownPathIdentity {
      const path = validateMarkdownPath(candidate);
      if (isMarkdownPathExcluded(path)) return { path, kind: "excluded" };
      if (path === ".arc/backlog/ROADMAP.md") return { path, kind: "derived-readiness" };
      if (isManagedMeta(path)) return { path, kind: "managed-meta" };

      const sourceRelationship = bySource.get(path);
      if (sourceRelationship !== undefined) {
        const identity = packageIdentity(path, sourceRelationship.classification, sourceRelationship.output);
        return options.pendingOutputs?.has(sourceRelationship.output)
          ? { ...identity, pendingCounterpart: true }
          : identity;
      }

      const outputRelationship = byOutput.get(path);
      if (outputRelationship !== undefined) {
        const { classification, source } = outputRelationship;
        if (classification === "Framework") {
          return { path, kind: "rendered-framework", counterpart: source, classification };
        }
        return {
          path,
          kind: classification === "Configurable" ? "project-configurable" : "project-owned",
          counterpart: source,
          classification,
        };
      }

      if (path.startsWith(PACKAGE_ARC_PREFIX)) {
        return unmappedPackageIdentity(path, options.recipe);
      }

      const arcRelative = path.startsWith(PROJECT_ARC_PREFIX)
        ? path.slice(PROJECT_ARC_PREFIX.length)
        : undefined;
      const manifestEntry = arcRelative === undefined ? undefined : options.manifest.files[arcRelative];
      if (manifestEntry?.classification === "Framework") {
        throw authorityError(`Manifest claims an unmapped Framework relationship for ${path}`, "markdown.manifest-contradiction");
      }
      return { path, kind: "project-owned", classification: manifestEntry?.classification };
    },
  };
}

function unmappedPackageIdentity(path: ManagedPath, recipe: Recipe): MarkdownPathIdentity {
  const sourceRelative = path.slice(PACKAGE_ARC_PREFIX.length);
  const decision = decideClaim(recipe.claims, sourceRelative);
  if (decision.kind === "ambiguous") {
    refuseAmbiguousInstallClaims([{ path: sourceRelative, claimIndexes: decision.claimIndexes }]);
  }
  const classification = decision.kind === "decided" ? decision.claim.class : "Framework";
  return packageIdentity(path, classification);
}

const PACKAGE_KIND: Record<Classification, MarkdownAuthorityKind> = {
  Framework: "package-framework",
  Configurable: "package-configurable",
  Scaffolded: "package-scaffold",
};

function packageIdentity(
  path: ManagedPath, classification: Classification, counterpart?: ManagedPath,
): MarkdownPathIdentity {
  return { path, classification, kind: PACKAGE_KIND[classification], ...(counterpart === undefined ? {} : { counterpart }) };
}

/**
 * load current-install manifest and recipe evidence without reading selected Markdown content
 *
 * @param options - repository root and injected read-only filesystem boundaries
 * @returns current authority classifier
 */
export async function loadMarkdownAuthorityContext(
  options: LoadMarkdownAuthorityOptions,
): Promise<LoadedMarkdownAuthority> {
  const manifestPath = join(
    options.root,
    resolveArcPath({ kind: "arc-root" }),
    ...INTERNAL_DIR_SEGMENTS,
    MANIFEST_FILENAME,
  );
  let manifest: Manifest | null;
  try {
    manifest = await readManifest(manifestPath, options.readFile);
  } catch (error) {
    throw new ArcError("Cannot load valid Markdown authority manifest evidence", "markdown.manifest-invalid", {
      cause: error,
    });
  }
  if (manifest === null) {
    throw authorityError("Markdown authority manifest evidence is missing", "markdown.manifest-missing");
  }

  const recipePath = join(options.root, "packages/arc-framework/init-recipe.json");
  let recipe: Recipe;
  try {
    recipe = await loadRecipeFile(recipePath, options.readFile);
  } catch (error) {
    const detail = error instanceof UserFacingError ? `${error.why} ${error.whatToDo}` : recipePath;
    throw new ArcError(`Cannot load valid Markdown authority claims. ${detail}`, "markdown.recipe-invalid", {
      cause: error,
    });
  }

  const listing = await listPackageFiles(join(options.root, PACKAGE_ARC_PREFIX), options.fs);
  const resolution = resolveInstallSet(recipe, listing, buildConfigMap(manifest.install_config));
  const copyPaths = await readMarkdownCopyPaths(options, resolution);
  return {
    authority: createResolvedMarkdownAuthority({ recipe, manifest, ...copyPaths }, resolution),
    manifest,
    recipe,
  };
}

async function readMarkdownCopyPaths(options: LoadMarkdownAuthorityOptions, resolution: InstallResolution): Promise<{
  existingPaths: ReadonlySet<string>;
  pendingOutputs: ReadonlySet<string>;
  blockedOutputs: ReadonlyMap<string, string>;
}> {
  const existingPaths = new Set<string>();
  const pendingOutputs = new Set<string>();
  const blockedOutputs = new Map<string, string>();
  for (const { outputPath, classification } of resolution.installed) {
    const output = validateManagedPath(`${PROJECT_ARC_PREFIX}${outputPath}`);
    const state = await examineCopyPath(options, output);
    if (state === "file") existingPaths.add(output);
    else if (state !== "absent") blockedOutputs.set(output, state);
    else if (options.allowPendingFrameworkCopies && isFrameworkMarkdownCopy(classification, output)) {
      pendingOutputs.add(output);
    }
  }
  return { existingPaths, pendingOutputs, blockedOutputs };
}

/** report a copy path as `file`, `absent`, `not-file`, or the error code examining it raised */
async function examineCopyPath(options: LoadMarkdownAuthorityOptions, output: string): Promise<string> {
  try {
    return (await options.lstat(join(options.root, ...output.split("/")))).isFile() ? "file" : "not-file";
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "an error";
    // a file standing in for a parent folder reads as ENOTDIR, or as ENOENT on Windows; the pending-path check refuses it
    return code === "ENOENT" || code === "ENOTDIR" ? "absent" : code;
  }
}

/** load only the current Markdown authority classifier */
export async function loadMarkdownAuthority(options: LoadMarkdownAuthorityOptions): Promise<MarkdownAuthority> {
  return (await loadMarkdownAuthorityContext(options)).authority;
}

/**
 * derive formatter policy from path identity without performing I/O
 *
 * @param identity - authority identity produced by {@link createMarkdownAuthority}
 * @returns formatting action or refusal
 */
export function routeMarkdownFormatting(identity: MarkdownPathIdentity): MarkdownFormattingRoute {
  switch (identity.kind) {
    case "package-framework":
      return identity.counterpart === undefined
        ? { action: "format-direct", writes: [identity.path] }
        : { action: "format-source", writes: [identity.path, identity.counterpart] };
    case "rendered-framework":
      return { action: "refuse", reason: "wrong-direction", remedy: identity.counterpart };
    case "derived-readiness":
      return { action: "regenerate", path: identity.path };
    case "managed-meta":
      return { action: "normalize-meta", path: identity.path };
    case "excluded":
      return { action: "refuse", reason: "excluded" };
    case "package-configurable":
    case "package-scaffold":
    case "project-configurable":
    case "project-owned":
      return { action: "format-direct", writes: [identity.path] };
  }
}

/** lint includes every current authority copy and excludes only explicit non-corpus identities */
export function isMarkdownLintIncluded(identity: MarkdownPathIdentity): boolean {
  return identity.kind !== "excluded";
}
