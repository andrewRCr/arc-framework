/**
 * apply a file change plan — the I/O side of update and reconfigure.
 *
 * takes a `FileChangePlan` (pure data) and executes it: renders templates,
 * reads current files, performs three-way merges, writes results, and builds
 * the new manifest and pristine store.
 *
 * @module
 */

import { join, dirname } from "node:path";
import { unlink } from "node:fs/promises";

import { UserFacingError } from "../errors.js";

import type { FileChangePlan, PlannedMerge } from "./plan.js";
import { hashContent } from "./hash.js";
import { findRecordedText, previousTextKey, toLf } from "./recorded-text.js";
import { mergeFileContents } from "./merge.js";
import type { FileMergeFn } from "./merge.js";
import { ensureDir } from "../template/index.js";
import type { Classification, FileEntry, Manifest } from "../types.js";
import type { ReadFileFn, WriteFileFn, MkdirFn } from "../template/index.js";
import {
  renderTokens, renderConditionals, renderConfigOverrides,
} from "../template/index.js";
import { needsRendering } from "../classification.js";
import {
  ARC_CONFIG_TEMPLATE_PATH,
} from "../constants.js";

// --- types ---

/** I/O dependencies for applying a change plan */
export interface ApplyIO {
  readFile: ReadFileFn;
  writeFile: WriteFileFn;
  mkdir: MkdirFn;
}

/** rendering context needed to render templates during apply */
export interface RenderContext {
  templateDir: string;
  tokens: Record<string, string>;
  config: Record<string, string>;
  configKeyOverrides: Record<string, string>;
}

/** result of applying a file change plan */
export interface ApplyResult {
  /** files cleanly updated with new framework content */
  updated: number;
  /** conflicted file paths requiring manual resolution */
  conflicts: string[];
  /** customized files with no stored baseline, kept local without this update's upstream changes */
  pristineRebuilt: string[];
  /** newly added file paths */
  added: string[];
  /** removed Framework file paths (auto-deleted) */
  removed: string[];
  /** removed Configurable file paths (kept on disk for review) */
  keptForReview: string[];
  /** files with no changes needed */
  unchanged: number;
  /** Scaffolded files skipped (adopter-owned) */
  skipped: number;
  /** new manifest file entries (keyed by output path) */
  newManifestFiles: Record<string, FileEntry>;
  /** new pristine store (keyed by output path), with the text each Configurable file's last change replaced */
  newPristineStore: Record<string, string>;
}

// --- shared helpers ---

/**
 * render a template file with install config.
 *
 * arc-config.yml uses programmatic line-by-line override (preserving comments).
 * all other files use token substitution + conditional rendering.
 */
export async function renderTemplate(
  templateDir: string,
  templateFile: string,
  tokens: Record<string, string>,
  config: Record<string, string>,
  configKeyOverrides: Record<string, string>,
  readFile: ReadFileFn,
): Promise<string> {
  const raw = await readFile(join(templateDir, templateFile));

  if (templateFile === ARC_CONFIG_TEMPLATE_PATH) {
    return renderConfigOverrides(raw, configKeyOverrides);
  }

  if (needsRendering(templateFile)) {
    return renderConditionals(renderTokens(raw, tokens), config, templateFile);
  }

  return raw;
}

/** read an installed Configurable copy, treating only ENOENT as absence */
export async function readConfigurableCopy(
  arcDir: string,
  outputPath: string,
  readFile: ReadFileFn,
): Promise<string | undefined> {
  try {
    return await readFile(join(arcDir, outputPath));
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code === "ENOENT") return undefined;
    const message = error instanceof Error ? error.message : String(error);
    throw new UserFacingError({
      code: "manifest.configurable-copy-unreadable",
      whatHappened: `Could not read Configurable file .arc/${outputPath}`,
      why: typeof code === "string" ? `${code}: ${message}` : message,
      whatToDo: "Resolve the reported error at that path, for example restore read access, then retry.",
    });
  }
}

/** delete a file, ignoring ENOENT */
export async function safeUnlink(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}

// --- apply orchestrator ---

/**
 * apply a file change plan to disk.
 *
 * processes additions, removals, and merges from the plan, writing files
 * and building the new manifest entries and pristine store. Scaffolded
 * files are carried forward from the old manifest unchanged.
 *
 * @param plan - the computed change plan (from `buildChangePlan`)
 * @param arcDir - absolute path to the `.arc/` directory
 * @param oldManifest - the existing manifest (for carry-forward entries)
 * @param mergeFn - content-based merge function (wraps git merge-file)
 * @param io - filesystem I/O
 * @param renderCtx - template rendering context
 * @returns result with counts, file lists, and new manifest/pristine data
 */
export async function applyChangePlan(
  plan: FileChangePlan,
  arcDir: string,
  oldManifest: Manifest,
  mergeFn: FileMergeFn,
  io: ApplyIO,
  renderCtx: RenderContext,
): Promise<ApplyResult> {
  const result: ApplyResult = {
    updated: 0,
    conflicts: [],
    pristineRebuilt: [],
    added: [],
    removed: [],
    keptForReview: [],
    unchanged: 0,
    skipped: 0,
    newManifestFiles: {},
    newPristineStore: {},
  };

  const render = (templateFile: string) =>
    renderTemplate(
      renderCtx.templateDir, templateFile,
      renderCtx.tokens, renderCtx.config, renderCtx.configKeyOverrides,
      io.readFile,
    );

  // read Configurable copies before the first write so one unreadable file cannot leave a partially applied plan
  const configurableCopies = new Map<string, string | undefined>();
  for (const entry of plan.merges) {
    if (entry.classification !== "Framework") {
      configurableCopies.set(entry.outputPath, await readConfigurableCopy(arcDir, entry.outputPath, io.readFile));
    }
  }

  for (const entry of plan.merges) {
    await applyMerge(entry, {
      updated: await render(entry.templateFile), arcDir, oldManifest, mergeFn, io, result,
      configurableCopy: configurableCopies.get(entry.outputPath),
    });
  }

  // --- process additions ---

  for (const entry of plan.additions) {
    const rendered = await render(entry.templateFile);
    const destPath = join(arcDir, entry.outputPath);
    await ensureDir(dirname(destPath), io.mkdir);
    await io.writeFile(destPath, rendered);

    if (entry.classification !== "Scaffolded") {
      result.newPristineStore[entry.outputPath] = rendered;
    }

    result.newManifestFiles[entry.outputPath] = buildEntry(entry.classification, rendered);
    result.added.push(entry.outputPath);
  }

  // --- process removals ---

  for (const entry of plan.removals) {
    const currentPath = join(arcDir, entry.outputPath);

    switch (entry.classification) {
      case "Framework":
        await safeUnlink(currentPath);
        result.removed.push(entry.outputPath);
        break;
      case "Configurable":
        result.keptForReview.push(entry.outputPath);
        break;
      case "Scaffolded":
        // leave untouched — adopter-owned
        break;
    }
  }

  // --- carry forward scaffolded files ---

  for (const entry of plan.skipped) {
    if (entry.existingEntry) {
      result.newManifestFiles[entry.outputPath] = {
        ...entry.existingEntry,
        classification: "Scaffolded",
      };
    }
    result.skipped++;
  }

  return result;
}

function buildEntry(classification: Classification, content: string): FileEntry {
  const entry: FileEntry = { classification };
  if (classification !== "Scaffolded") {
    entry.pristine_hash = hashContent(content);
  }
  return entry;
}

/** record the package's text as what a Configurable file now starts from, keeping the text it replaces */
function recordInstalledText(entry: PlannedMerge, updated: string, oldManifest: Manifest, result: ApplyResult): void {
  const { outputPath, classification, pristineContent, previousContent } = entry;
  const replaced = findRecordedText([pristineContent, previousContent], oldManifest.files[outputPath]?.pristine_hash);
  const previous = replaced === undefined || replaced === updated ? previousContent : replaced;
  result.newPristineStore[outputPath] = updated;
  if (previous !== undefined && previous !== updated) result.newPristineStore[previousTextKey(outputPath)] = previous;
  result.newManifestFiles[outputPath] = buildEntry(classification, updated);
}

async function applyMerge(entry: PlannedMerge, context: {
  updated: string;
  configurableCopy: string | undefined;
  arcDir: string;
  oldManifest: Manifest;
  mergeFn: FileMergeFn;
  io: ApplyIO;
  result: ApplyResult;
}): Promise<void> {
  const { updated, configurableCopy, arcDir, oldManifest, mergeFn, io, result } = context;
  const currentPath = join(arcDir, entry.outputPath);

  // Framework files: wholesale replacement — skip merge, write directly.
  // adopter modifications are intentionally overwritten; customization
  // uses methods, check declarations, or config — not direct Framework edits.
  if (entry.classification === "Framework") {
    let current: string | undefined;
    try {
      current = await io.readFile(currentPath);
    } catch {
      // file missing from disk
    }

    if (current === updated) {
      result.newPristineStore[entry.outputPath] = updated;
      result.newManifestFiles[entry.outputPath] = buildEntry(entry.classification, updated);
      result.unchanged++;
    } else {
      await ensureDir(dirname(currentPath), io.mkdir);
      await io.writeFile(currentPath, updated);
      result.newPristineStore[entry.outputPath] = updated;
      result.newManifestFiles[entry.outputPath] = buildEntry(entry.classification, updated);
      result.updated++;
    }
    return;
  }

  // Configurable files: three-way merge preserving adopter customizations
  if (configurableCopy === undefined) {
    await ensureDir(dirname(currentPath), io.mkdir);
    await io.writeFile(currentPath, updated);
    recordInstalledText(entry, updated, oldManifest, result);
    result.updated++;
    return;
  }

  const current = configurableCopy;

  // with no stored baseline, the update stands in as the base, so the merge keeps the local content
  const effectiveBase = entry.pristineContent ?? updated;
  const keptLocal = entry.pristineContent === undefined && toLf(current) !== toLf(updated);

  const merged = await mergeFileContents(mergeFn, current, effectiveBase, updated);

  // rewriting the bytes already on disk would let a concurrent reader, such as another update's uncommitted-changes
  // check, see the file truncated mid-write
  if (merged.content !== current) {
    await ensureDir(dirname(currentPath), io.mkdir);
    await io.writeFile(currentPath, merged.content);
  }

  if (keptLocal) {
    result.pristineRebuilt.push(entry.outputPath);
  }

  // a conflicted file holds both versions, so whatever the project settles on starts from the new one
  recordInstalledText(entry, updated, oldManifest, result);

  switch (merged.status) {
    case "clean":
      result.updated++;
      break;
    case "conflict":
      result.conflicts.push(entry.outputPath);
      break;
    case "unchanged":
      result.unchanged++;
      break;
  }
}
