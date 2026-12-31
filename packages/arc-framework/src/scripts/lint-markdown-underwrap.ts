/** Check indexed Markdown for under-wrapping, or explicit worktree files for feedback. */
import { isMainModule } from "../lib/main-module.mjs";
import { lstat, readFile, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { parseArgs } from "node:util";
import MarkdownIt from "markdown-it";
import { lint } from "markdownlint/promise";
import type { MarkdownItBaseToken } from "markdownlint";
import { z } from "zod";
import { formatUnexpectedError } from "../lib/errors.js";
import type { GitExec } from "../lib/git/index.js";
import { gitExec } from "../lib/io-context.js";
import { type ManagedPath, ArcError } from "../lib/kernel/index.js";
import { validateMarkdownPath } from "../lib/markdown/authority.js";
import { assertIndexedMarkdownCheckerAlignment, resolveIndexedMarkdownCheckerPaths } from "../lib/markdown/checker-alignment.js";
import { loadIndexedMarkdownDependencies } from "../lib/markdown/indexed-dependencies.js";
import type { ReadIndexedBlob } from "../lib/markdown/indexed-snapshot.js";
import { createIndexedMarkdownReader } from "../lib/markdown/indexed-reader.js";
import { explicitProjectedMarkdownPaths, type ReadProjectedMarkdownPaths } from "../lib/markdown/projected-operands.js";
import {
  isMarkdownStylePathExcluded, resolveMarkdownRepositoryRoot, validateExplicitMarkdownPaths,
} from "../lib/markdown/selection.js";
import { enumerateStagedMarkdownGatePaths } from "../lib/markdown/staged-gate.js";
import { underwrapRule } from "../lib/markdown/underwrap.js";
import { enumerateWorktreeIndexDriftPaths } from "../lib/markdown/worktree-index-drift.js";
import { markdownRuntimeVersions } from "./verify-markdown-dependencies.js";

const entryPaths = ["packages/arc-framework/src/scripts/lint-markdown-underwrap.ts"];
const require = createRequire(import.meta.url);

async function assertParserDependency(root: string, readBlob: ReadIndexedBlob): Promise<void> {
  const version = z.object({ version: z.string() }).parse(require("markdown-it/package.json")).version;
  const manifestSchema = z.object({ devDependencies: z.object({ "markdown-it": z.literal(version) }) });
  const lockSchema = z.object({ packages: z.object({
    "": manifestSchema,
    "node_modules/markdown-it": z.object({ version: z.literal(version) }),
  }) });
  const [manifest, lock] = await Promise.all(["package.json", "package-lock.json"].map(async path => {
    const bytes = await readBlob(root, path);
    if (bytes === null) throw new ArcError(`Indexed dependency input is missing: ${path}`, "markdown.dependency-misaligned");
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  }));
  if (!manifestSchema.safeParse(manifest).success || !lockSchema.safeParse(lock).success) {
    throw new ArcError("Indexed markdown-it differs from the loaded parser. Run npm install and re-stage dependency inputs.",
      "markdown.dependency-misaligned");
  }
}

interface UnderwrapInputs {
  readonly root: string;
  readonly paths: readonly string[];
  readonly worktree: boolean;
  readonly allowIgnored: boolean;
  readonly exec: GitExec;
  readonly readBlob: ReadIndexedBlob;
  readonly readProjectedSelection?: ReadProjectedMarkdownPaths;
}

async function readUnderwrapBytes(options: UnderwrapInputs, path: string, automatic: boolean, worktree: boolean): Promise<Uint8Array | null> {
  const worktreePath = join(options.root, ...path.split("/"));
  const bytes = worktree ? await readFile(worktreePath) : await options.readBlob(options.root, path);
  if (bytes === null) {
    if (automatic) return null;
    throw new ArcError(`Indexed Markdown blob is missing: ${path}. Stage an included file and retry, `
      + "or use --worktree to check an included worktree file.", "markdown.index-blob-missing");
  }
  return bytes;
}

async function assertExplicitIndexAlignment(options: UnderwrapInputs, paths: readonly string[]): Promise<void> {
  const requested = new Set(paths);
  const { stdout } = await options.exec("git", ["ls-files", "-v", "-z"], { cwd: options.root });
  for (const entry of stdout.split("\0").filter(Boolean)) {
    const tag = entry.charAt(0);
    const path = entry.slice(2);
    if (requested.has(path) && (tag === "S" || tag === tag.toLowerCase())) {
      throw new ArcError(`Markdown index flags hide worktree changes: ${path}. Clear assume-unchanged/skip-worktree ` +
        "for this path, or use --worktree to check it without certifying the Git index.", "markdown.index-flags-hide-drift");
    }
  }
  const drifted = new Set<string>(await enumerateWorktreeIndexDriftPaths(options.root, options.exec));
  const path = paths.find(path => drifted.has(path));
  if (path !== undefined) {
    throw new ArcError(`Markdown worktree/index drift: ${path}. Re-stage the file to check its indexed bytes, ` +
      "or use --worktree to check the edited file without certifying the Git index.", "markdown.worktree-index-drift");
  }
}

async function selectUnderwrapPaths(options: UnderwrapInputs): Promise<readonly ManagedPath[]> {
  if (options.paths.length === 0) {
    return (await enumerateStagedMarkdownGatePaths(options.root, options.exec))
      .filter(path => path.endsWith(".md") && !isMarkdownStylePathExcluded(path));
  }
  const paths = [...new Set(options.paths.map(validateMarkdownPath))];
  const excluded = paths.find(isMarkdownStylePathExcluded);
  if (excluded !== undefined) throw new ArcError(`Markdown path is excluded: ${excluded}`, "markdown.excluded-path");
  return paths;
}

async function readUnderwrapStrings(options: UnderwrapInputs): Promise<{
  strings: Record<string, string>; indexed: boolean;
}> {
  const automatic = options.paths.length === 0;
  const paths = await selectUnderwrapPaths(options);
  const allowed = options.allowIgnored ? new Set(paths)
    : automatic || options.worktree ? new Set<ManagedPath>()
    : await explicitProjectedMarkdownPaths(options.root, paths, options.exec, options.readProjectedSelection);
  const worktreePaths = options.worktree ? paths : paths.filter(path => allowed.has(path));
  const worktree = new Set(worktreePaths);
  const indexPaths = paths.filter(path => !worktree.has(path));
  if (!automatic && indexPaths.length > 0) await assertExplicitIndexAlignment(options, indexPaths);
  if (worktreePaths.length > 0) {
    await validateExplicitMarkdownPaths({ root: options.root, paths: worktreePaths, operation: "lint-read", exec: options.exec,
      lstat, realpath, allowIgnoredPaths: allowed.size > 0 ? allowed : undefined });
    const scope = indexPaths.length > 0 ? "Projected files are checked against their worktree bytes."
      : "Working-tree feedback only; does not certify the Git index.";
    process.stderr.write(`${scope}\n`);
  }
  const strings: Record<string, string> = {};
  for (const path of paths) {
    const bytes = await readUnderwrapBytes(options, path, automatic, worktree.has(path));
    if (bytes === null) continue;
    strings[path] = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }
  return { strings, indexed: !options.worktree && (automatic || indexPaths.length > 0) };
}

/** Certify indexed paths and check explicitly named projected records in the worktree. */
export async function main(cwd = process.cwd(), receivedPaths: readonly string[] = process.argv.slice(2),
  overrides: { readProjectedSelection?: ReadProjectedMarkdownPaths } = {}): Promise<number> {
  try {
    const { values, positionals } = parseArgs({ args: [...receivedPaths], allowPositionals: true,
      options: { worktree: { type: "boolean", default: false }, "allow-ignored": { type: "boolean", default: false } } });
    if (values["allow-ignored"] && !values.worktree) {
      throw new ArcError("--allow-ignored requires --worktree and explicit Markdown paths", "markdown.invalid-option");
    }
    if (values.worktree && positionals.length === 0) {
      throw new ArcError("--worktree requires at least one Markdown path", "markdown.empty-selection");
    }
    const indexFile = process.env.GIT_INDEX_FILE;
    const exec: GitExec = (command, args, options) => gitExec(command, args, { ...options, indexFile });
    const root = await resolveMarkdownRepositoryRoot({ cwd, exec, realpath });
    const { readBlob, readBlobs } = createIndexedMarkdownReader(indexFile);
    const { strings, indexed } = await readUnderwrapStrings({ root, paths: positionals, worktree: values.worktree,
      allowIgnored: values["allow-ignored"], exec, readBlob, readProjectedSelection: overrides.readProjectedSelection });
    if (Object.keys(strings).length === 0) {
      process.stderr.write("No changed indexed Markdown files to check for under-wrapping.\n");
      return 5;
    }
    if (indexed) {
      const runtimePaths = await resolveIndexedMarkdownCheckerPaths({ root, readBlob, readBlobs, entryPaths });
      await assertIndexedMarkdownCheckerAlignment({ root, readBlob, readBlobs, readFile, runtimePaths });
      await loadIndexedMarkdownDependencies({ root, readBlob, runtimeVersions: markdownRuntimeVersions() });
      await assertParserDependency(root, readBlob);
    }
    const result = await lint({ strings, customRules: [underwrapRule], markdownItFactory: () => {
      const parser = new MarkdownIt({ html: true });
      // markdownlint's parser declaration narrows token attributes to strings.
      return { parse: (source, environment) => parser.parse(source, environment as Record<string, unknown>) as MarkdownItBaseToken[] };
    },
      config: { default: false, ARC001: {} } });
    for (const [path, errors] of Object.entries(result)) {
      for (const error of errors) process.stderr.write(`${path}:${error.lineNumber} ARC001 ${error.errorDetail}\n`);
    }
    return Object.values(result).some(errors => errors.length > 0) ? 1 : 0;
  } catch (error) {
    process.stderr.write(`${formatUnexpectedError(error)}\n`);
    return 1;
  }
}

if (await isMainModule(import.meta, process.argv[1])) process.exitCode = await main();
