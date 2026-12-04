/**
 * File change plan — pure computation of what needs to happen during
 * update or reconfigure.
 *
 * Separates the "what" (plan) from the "how" (apply). The plan is built
 * from already-loaded data with no filesystem or git side effects.
 *
 * @module
 */

import type { InstallResolution } from "../template/claims-resolution.js";
import { hashContent } from "./hash.js";
import { diffFileLists } from "./update-files.js";
import type { Classification, FileEntry, Manifest } from "../types.js";

// --- Plan Types ---

/** A file to render from template and write to disk. */
export interface PlannedAddition {
  outputPath: string;
  templateFile: string;
  classification: Classification;
}

/** A file to remove from the installation. */
export interface PlannedRemoval {
  outputPath: string;
  classification: Classification;
}

/** A file to three-way merge (keep-set, non-scaffolded). */
export interface PlannedMerge {
  outputPath: string;
  templateFile: string;
  classification: Classification;
  /** Merge base from the pristine store or the verified copy of a file raised to Configurable. Undefined triggers baseline recovery. */
  pristineContent: string | undefined;
}

/** A scaffolded file to skip (adopter-owned, carried forward in manifest). */
export interface PlannedSkip {
  outputPath: string;
  existingEntry: FileEntry | undefined;
}

/** A file kept under its recorded class when its claim raises ownership. */
export interface HeldReclassification {
  outputPath: string;
  recordedClass: Classification;
  claimedClass: Classification;
  condition: "copy-differs" | "copy-missing" | "no-recorded-hash";
}

/** The complete computed delta — no I/O, no side effects. */
export interface FileChangePlan {
  additions: PlannedAddition[];
  removals: PlannedRemoval[];
  merges: PlannedMerge[];
  skipped: PlannedSkip[];
  /** Classification changes detected: "path: Old → New". */
  reclassified: string[];
  /** Raised claims that could not be verified as unedited. */
  held: HeldReclassification[];
  /** Mapping from output path to template path, for all files in the new list. */
  outputToTemplate: Record<string, string>;
}

// --- Plan Builder ---

function raisesOwnership(recordedClass: Classification, claimedClass: Classification): boolean {
  return (recordedClass === "Scaffolded" && claimedClass !== "Scaffolded")
    || (recordedClass === "Configurable" && claimedClass === "Framework");
}

function matchesRecordedHash(copy: string, recordedHash: string): boolean {
  if (hashContent(copy) === recordedHash) return true;
  const lfCopy = copy.replaceAll("\r\n", "\n");
  return hashContent(lfCopy) === recordedHash || hashContent(lfCopy.replaceAll("\n", "\r\n")) === recordedHash;
}

function assessRaise(
  outputPath: string,
  existing: FileEntry | undefined,
  claimedClass: Classification,
  currentCopies: ReadonlyMap<string, string> | undefined,
): { hold?: HeldReclassification; verifiedCopy?: string } {
  if (!currentCopies || !existing || !raisesOwnership(existing.classification, claimedClass)) return {};
  const holdDetails = { outputPath, recordedClass: existing.classification, claimedClass };
  const recordedHash = existing.pristine_hash;
  if (recordedHash === undefined) return { hold: { ...holdDetails, condition: "no-recorded-hash" } };
  const copy = currentCopies.get(outputPath);
  if (copy === undefined) return { hold: { ...holdDetails, condition: "copy-missing" } };
  if (matchesRecordedHash(copy, recordedHash)) return { verifiedCopy: copy };
  return { hold: { ...holdDetails, condition: "copy-differs" } };
}

function planKeptFile(
  plan: FileChangePlan,
  resolved: InstallResolution["installed"][number],
  existing: FileEntry | undefined,
  pristineStore: Record<string, string>,
  currentCopies: ReadonlyMap<string, string> | undefined,
): void {
  const { outputPath, templatePath: templateFile, classification: claimedClass } = resolved;
  const { hold, verifiedCopy } = assessRaise(outputPath, existing, claimedClass, currentCopies);
  const classification = hold?.recordedClass ?? claimedClass;

  if (hold) plan.held.push(hold);
  if (existing && existing.classification !== classification) {
    plan.reclassified.push(`${outputPath}: ${existing.classification} → ${classification}`);
  }

  if (classification === "Scaffolded") {
    plan.skipped.push({ outputPath, existingEntry: existing });
    return;
  }

  const takeoverBase = classification === "Configurable" ? verifiedCopy : undefined;
  plan.merges.push({ outputPath, templateFile, classification, pristineContent: takeoverBase ?? pristineStore[outputPath] });
}

/**
 * Build a file change plan by diffing old manifest state against a new file list.
 *
 * Pure function — all inputs are pre-loaded data, no I/O or side effects.
 *
 * With current copies supplied, a raised claim uses the recorded class if the copy is missing,
 * the recorded hash is absent, or the copy fails to match it after checking line-ending variants.
 * A verified copy raised to Configurable supplies its merge base as read. Omitting the copies
 * plans all kept files by their claimed classes.
 *
 * @param pristineStore - Loaded pristine content keyed by output path.
 * @param currentCopies - Text as read for raised files, keyed by output path.
 */
export function buildChangePlan(
  manifest: Manifest,
  installed: readonly InstallResolution["installed"][number][],
  pristineStore: Record<string, string>,
  currentCopies?: ReadonlyMap<string, string>,
): FileChangePlan {
  // Build output→template mapping
  const outputToTemplate: Record<string, string> = {};
  const byOutput = new Map(installed.map((entry) => [entry.outputPath, entry]));
  for (const { templatePath, outputPath } of installed) {
    outputToTemplate[outputPath] = templatePath;
  }

  // Diff file lists
  const newOutputFiles = [...byOutput.keys()];
  const oldOutputFiles = Object.keys(manifest.files);
  const diff = diffFileLists(oldOutputFiles, newOutputFiles);

  const plan: FileChangePlan = {
    additions: [], removals: [], merges: [], skipped: [], reclassified: [], held: [], outputToTemplate,
  };

  // Process keep files (merge candidates or skips)
  for (const outputPath of diff.keep) {
    const resolved = byOutput.get(outputPath);
    if (!resolved) continue;
    planKeptFile(plan, resolved, manifest.files[outputPath], pristineStore, currentCopies);
  }

  // Process added files
  for (const outputPath of diff.added) {
    const resolved = byOutput.get(outputPath);
    if (!resolved) continue;
    plan.additions.push({ outputPath, templateFile: resolved.templatePath, classification: resolved.classification });
  }

  // Process removed files
  for (const outputPath of diff.removed) {
    const entry = manifest.files[outputPath];
    if (!entry) continue;

    plan.removals.push({
      outputPath,
      classification: entry.classification,
    });
  }

  return plan;
}
