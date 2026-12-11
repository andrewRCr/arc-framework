/** Candidate/runtime byte alignment for staged Markdown checker implementation. */

import { Buffer } from "node:buffer";
import { join, posix } from "node:path";

import { createExecaRawGitExec } from "../git/process-executor.js";
import { ArcError, validateManagedPath, type ManagedPath } from "../kernel/index.js";
import type { ReadIndexedBlob, ReadIndexedBlobs } from "./indexed-snapshot.js";
import { MARKDOWN_RUNTIME_IMPLEMENTATION_PATHS } from "./staged-gate.js";

// A leading quote starts a side-effect import; binding names may contain quotes.
const STATIC_MODULE_SPECIFIER_RE =
  /^\s*(?<declaration>(?:import|export)\s+(?:(?!["'])[^;]*?\s+from\s+)?)["'](?<specifier>[^"']+)["']/gmu;
const DYNAMIC_MODULE_SPECIFIER_RE = /\bimport\s*\(\s*["'](?<specifier>[^"']+)["']\s*\)/gu;
// `type` can be a value binding; discard only explicit erased declaration forms.
const TYPE_ONLY_DECLARATION_RE =
  /^(?:import|export)\s+type\s+(?:\{|\*|[$_\p{ID_Start}][$_\u200c\u200d\p{ID_Continue}]*\s+from\b)/u;

/** Inputs for proving the executing checker matches its indexed candidate. */
export interface AssertIndexedMarkdownCheckerAlignmentOptions {
  readonly root: string;
  readonly readBlob: ReadIndexedBlob;
  readonly readBlobs?: ReadIndexedBlobs;
  readonly readFile: (path: string) => Promise<Uint8Array>;
  readonly runtimePaths?: readonly string[];
}

/** Inputs for resolving every indexed source module the staged checker can execute. */
export interface ResolveIndexedMarkdownCheckerPathsOptions {
  readonly root: string;
  readonly readBlob: ReadIndexedBlob;
  readonly readBlobs?: ReadIndexedBlobs;
  readonly entryPaths?: readonly string[];
}

function decodeSource(path: ManagedPath, bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    throw new ArcError(`Indexed Markdown checker is not valid UTF-8: ${path}`, "markdown.checker-misaligned", {
      cause: error,
    });
  }
}

function importedSpecifiers(source: string): readonly string[] {
  const found: string[] = [];
  for (const pattern of [STATIC_MODULE_SPECIFIER_RE, DYNAMIC_MODULE_SPECIFIER_RE]) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) {
      const declaration = match.groups?.declaration;
      if (declaration !== undefined && TYPE_ONLY_DECLARATION_RE.test(declaration)) continue;
      const specifier = match.groups?.specifier;
      if (specifier?.startsWith(".") === true) found.push(specifier);
    }
  }
  return found;
}

function resolveSourceImport(importer: ManagedPath, specifier: string): ManagedPath {
  const resolved = posix.normalize(posix.join(posix.dirname(importer), specifier));
  const source = resolved.endsWith(".js")
    ? `${resolved.slice(0, -3)}.ts`
    : resolved;
  if (!source.startsWith("packages/arc-framework/src/") || (!source.endsWith(".ts") && !source.endsWith(".mjs"))) {
    throw new ArcError(
      `Indexed Markdown checker has an unsupported relative import: ${importer} -> ${specifier}`,
      "markdown.checker-misaligned",
    );
  }
  return validateManagedPath(source);
}

function indexedDependencies(path: ManagedPath, bytes: Uint8Array | null): readonly ManagedPath[] {
  if (bytes === null) {
    throw new ArcError(`Indexed Markdown checker is missing: ${path}`, "markdown.checker-misaligned");
  }
  return importedSpecifiers(decodeSource(path, bytes)).map(specifier => resolveSourceImport(path, specifier));
}

/** Conservatively resolve every relative runtime dependency from indexed checker sources. */
export async function resolveIndexedMarkdownCheckerPaths(
  options: ResolveIndexedMarkdownCheckerPathsOptions,
): Promise<readonly ManagedPath[]> {
  const entries = (options.entryPaths ?? MARKDOWN_RUNTIME_IMPLEMENTATION_PATHS).map(validateManagedPath);
  const discovered = new Set<ManagedPath>(entries);
  const queue = [...entries];
  let frontier = entries;
  while (frontier.length > 0) {
    const blobs = options.readBlobs === undefined ? undefined : await options.readBlobs(options.root, frontier);
    const next: ManagedPath[] = [];
    for (const path of frontier) {
      const indexed = blobs === undefined ? await options.readBlob(options.root, path) : blobs.get(path) ?? null;
      for (const dependency of indexedDependencies(path, indexed)) {
        if (discovered.has(dependency)) continue;
        discovered.add(dependency);
        next.push(dependency);
      }
    }
    queue.push(...next);
    frontier = next;
  }
  return queue;
}

/** Use Git's clean conversion for CRLF differences while preserving the executing source check. */
async function checkerBytesMatch(
  root: string, path: ManagedPath, indexed: Uint8Array, runtime: Uint8Array,
): Promise<boolean> {
  const indexedBytes = Buffer.from(indexed);
  const runtimeBytes = Buffer.from(runtime);
  if (indexedBytes.equals(runtimeBytes)) return true;

  // A custom clean filter may discard real source edits. Only line endings may differ in the executing checker.
  const withoutCrLf = (bytes: Buffer) => bytes.toString("latin1").replaceAll("\r\n", "\n");
  if (withoutCrLf(indexedBytes) !== withoutCrLf(runtimeBytes)) return false;

  const git = createExecaRawGitExec(root);
  const [clean, staged] = await Promise.all([
    git(["hash-object", "--stdin", `--path=${path}`], { input: runtime }),
    git(["hash-object", "--stdin", "--no-filters"], { input: indexed }),
  ]);
  return clean.stdout.byteLength > 0 && Buffer.from(clean.stdout).equals(Buffer.from(staged.stdout));
}

/** Refuse partial staging when the checker executing from the worktree differs from its indexed source. */
export async function assertIndexedMarkdownCheckerAlignment(
  options: AssertIndexedMarkdownCheckerAlignmentOptions,
): Promise<void> {
  const runtimePaths = (options.runtimePaths ?? await resolveIndexedMarkdownCheckerPaths(options)).map(validateManagedPath);
  const blobs = options.readBlobs === undefined ? undefined : await options.readBlobs(options.root, runtimePaths);
  for (const path of runtimePaths) {
    const indexed = blobs === undefined ? await options.readBlob(options.root, path) : blobs.get(path) ?? null;
    if (indexed === null) {
      throw new ArcError(`Indexed Markdown checker is missing: ${path}`, "markdown.checker-misaligned");
    }
    let runtime: Uint8Array;
    try {
      runtime = await options.readFile(join(options.root, ...path.split("/")));
    } catch (error) {
      throw new ArcError(`Runtime Markdown checker is unreadable: ${path}`, "markdown.checker-misaligned", {
        cause: error,
      });
    }
    if (!(await checkerBytesMatch(options.root, path, indexed, runtime))) {
      throw new ArcError(
        `Indexed Markdown checker differs from executing worktree bytes: ${path}; stage or revert the checker change`,
        "markdown.checker-misaligned",
      );
    }
  }
}
