/** Repository-local orchestration shared by explicit Markdown write commands. */

import { lstat, readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ArcError } from "../lib/kernel/index.js";

import type { GitExec } from "../lib/git/index.js";
import { recordPristineHashes, type PristineHash } from "../lib/install-check/pristine-hashes.js";
import { gitExec } from "../lib/io-context.js";
import { hashContent } from "../lib/manifest/hash.js";
import { readManifest, writeManifest } from "../lib/manifest/store.js";
import {
  createAtomicMarkdownPlanWriter,
  executeMarkdownFormatPlan,
  prepareExplicitMarkdownFormat,
  prepareFrameworkProjection,
  resolveMarkdownRepositoryRoot,
  type ExplicitMarkdownFormatPlan,
  type MarkdownPlanExecution,
  type MarkdownPlanWriter,
  type PrepareMarkdownFormatOptions,
} from "../lib/markdown/index.js";

const COPY_PREFIX = ".arc/";
const MANIFEST_PATH = `${COPY_PREFIX}system/.internal/manifest.json`;

/** A completed plan, noting whether the manifest's recorded hashes changed with the copies it wrote. */
export interface MarkdownWriteExecution extends MarkdownPlanExecution {
  readonly manifestUpdated: boolean;
}

export type MarkdownWriteCommand = "format-tables" | "format-prose" | "render-framework";

/** Injectable boundaries for repository-local Markdown command tests. */
export interface MarkdownWriteCommandDependencies {
  readonly exec: GitExec;
  readonly lstat: typeof lstat;
  readonly realpath: typeof realpath;
  readonly readText: (path: string) => Promise<string>;
  readonly readBytes: (path: string) => Promise<Uint8Array>;
  readonly writer: (root: string) => MarkdownPlanWriter;
}

const productionDependencies: MarkdownWriteCommandDependencies = {
  exec: gitExec,
  lstat,
  realpath,
  readText: (path) => readFile(path, "utf8"),
  readBytes: (path) => readFile(path),
  writer: createAtomicMarkdownPlanWriter,
};

function proseArguments(args: readonly string[]): Pick<PrepareMarkdownFormatOptions, "paths" | "prose"> {
  const { values, positionals } = parseArgs({ args: [...args], allowPositionals: true,
    options: { line: { type: "string" } } });
  const line = values.line === undefined ? undefined : Number(values.line);
  if (line !== undefined && (!Number.isSafeInteger(line) || line < 1 || positionals.length !== 1)) {
    throw new ArcError("Use --line with a positive line number and exactly one Markdown path, or omit --line and retry.",
      "markdown.prose-selection");
  }
  return { paths: positionals, prose: line === undefined ? {} : { line } };
}

/** Record the hash of each Framework copy that now holds its rendered content, so the manifest never trails a write. */
async function recordProjectedHashes(root: string, plan: ExplicitMarkdownFormatPlan, execution: MarkdownPlanExecution,
  readText: MarkdownWriteCommandDependencies["readText"]): Promise<boolean> {
  const unwritten = new Set(execution.result.files.filter(({ write }) => write === "not-written").map(({ path }) => path));
  const hashes: PristineHash[] = plan.files
    .filter(({ path, source }) => source === "framework-projection" && !unwritten.has(path))
    .map(({ path, bytes }) => ({ outputPath: path.slice(COPY_PREFIX.length), pristineHash: hashContent(Buffer.from(bytes).toString("utf8")) }));
  if (hashes.length === 0) return false;
  const manifestFile = join(root, ...MANIFEST_PATH.split("/"));
  const manifest = await readManifest(manifestFile, readText);
  const recorded = manifest === null ? undefined : recordPristineHashes(manifest, hashes);
  if (recorded === undefined) return false;
  await writeManifest(manifestFile, recorded);
  return true;
}

/** Resolve the Git top level, validate the complete input, then execute its atomic write plan. */
export async function runMarkdownWriteCommand(
  command: MarkdownWriteCommand,
  cwd: string,
  paths: readonly string[],
  dependencies: MarkdownWriteCommandDependencies = productionDependencies,
): Promise<MarkdownWriteExecution> {
  const root = await resolveMarkdownRepositoryRoot({ cwd, exec: dependencies.exec, realpath: dependencies.realpath });
  const prepare = command === "render-framework" ? prepareFrameworkProjection : prepareExplicitMarkdownFormat;
  const input = command === "format-prose" ? proseArguments(paths) : { paths };
  const plan = await prepare({
    root,
    ...input,
    exec: dependencies.exec,
    lstat: dependencies.lstat,
    realpath: dependencies.realpath,
    readText: dependencies.readText,
    readBytes: (path) => dependencies.readBytes(join(root, ...path.split("/"))),
  });
  const execution = await executeMarkdownFormatPlan(plan, dependencies.writer(root));
  return { ...execution, manifestUpdated: await recordProjectedHashes(root, plan, execution, dependencies.readText) };
}

/** Stable human-readable result lines, including every changed source byte range. */
export function renderMarkdownWriteExecution(execution: MarkdownPlanExecution & Partial<MarkdownWriteExecution>): {
  readonly stdout: string;
  readonly stderr: string;
} {
  const files = execution.result.files.map((file) => {
    if (file.write === "unchanged") return `unchanged ${file.path}`;
    if (file.write === "not-written") return `not written ${file.path}`;
    const ranges = file.changedRanges.map(({ start, end }) => `[${start},${end})`).join(", ");
    return ranges === "" ? `rendered ${file.path}` : `formatted ${file.path} ${ranges}`;
  });
  const stdout = [...files, ...(execution.manifestUpdated ? [`recorded hashes in ${MANIFEST_PATH}`] : [])].join("\n");
  const stderr = execution.failure === undefined
    ? ""
    : [
        `Atomic Markdown write failed at ${execution.failure.failed}.`,
        `Written: ${execution.failure.written.join(", ") || "[none]"}`,
        `Untouched: ${execution.failure.untouched.join(", ") || "[none]"}`,
      ].join("\n");
  return { stdout, stderr };
}
