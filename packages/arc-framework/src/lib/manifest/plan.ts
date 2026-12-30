/**
 * file change plan — pure computation of what needs to happen during
 * update or reconfigure.
 *
 * separates the "what" (plan) from the "how" (apply). the plan is built
 * from already-loaded data with no filesystem or git side effects.
 *
 * @module
 */

import type { InstallResolution } from "../template/claims-resolution.js";
import { matchesRecordedHash, previousTextKey } from "./recorded-text.js";
import { diffFileLists } from "./update-files.js";
import type { Classification, FileEntry, Manifest } from "../types.js";

// --- plan types ---

/** a file to render from template and write to disk */
export interface PlannedAddition {
  outputPath: string;
  templateFile: string;
  classification: Classification;
}

/** a file to remove from the installation */
export interface PlannedRemoval {
  outputPath: string;
  classification: Classification;
}

/** a file to three-way merge (keep-set, non-scaffolded) */
export interface PlannedMerge {
  outputPath: string;
  templateFile: string;
  classification: Classification;
  /** merge base from the pristine store or the verified copy of a file raised to Configurable. undefined triggers baseline recovery. */
  pristineContent: string | undefined;
  /** the text the file's last change replaced, which is the base again once that change is undone */
  previousContent?: string;
}

/** a scaffolded file to skip (adopter-owned, carried forward in manifest) */
export interface PlannedSkip {
  outputPath: string;
  existingEntry: FileEntry | undefined;
}

/** a file kept under its recorded class when its claim raises ownership */
export interface HeldReclassification {
  outputPath: string;
  recordedClass: Classification;
  claimedClass: Classification;
  condition: "copy-differs" | "copy-missing" | "no-recorded-hash";
}

/** the complete computed delta — no I/O, no side effects */
export interface FileChangePlan {
  additions: PlannedAddition[];
  removals: PlannedRemoval[];
  merges: PlannedMerge[];
  skipped: PlannedSkip[];
  /** classification changes detected: "path: Old → New" */
  reclassified: string[];
  /** raised claims that could not be verified as unedited */
  held: HeldReclassification[];
  /** mapping from output path to template path, for all files in the new list */
  outputToTemplate: Record<string, string>;
}

// --- plan builder ---

/** tell whether the claimed class gives ARC more ownership than the recorded class */
export function raisesOwnership(recordedClass: Classification, claimedClass: Classification): boolean {
  return (recordedClass === "Scaffolded" && claimedClass !== "Scaffolded")
    || (recordedClass === "Configurable" && claimedClass === "Framework");
}

function assessRaise(
  outputPath: string,
  existing: FileEntry | undefined,
  claimedClass: Classification,
  currentCopies: ReadonlyMap<string, string>,
): { hold?: HeldReclassification; verifiedCopy?: string } {
  if (!existing || !raisesOwnership(existing.classification, claimedClass)) return {};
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
  currentCopies: ReadonlyMap<string, string>,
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
  const previousContent = pristineStore[previousTextKey(outputPath)];
  plan.merges.push({
    outputPath, templateFile, classification, pristineContent: takeoverBase ?? pristineStore[outputPath],
    ...previousContent === undefined ? {} : { previousContent },
  });
}

/**
 * build a file change plan by diffing old manifest state against a new file list.
 *
 * pure function — all inputs are pre-loaded data, no I/O or side effects.
 *
 * a raised claim uses the recorded class if the copy is missing,
 * the recorded hash is absent, or the copy fails to match it after checking line-ending variants.
 * a verified copy raised to Configurable supplies its merge base as read.
 *
 * @param pristineStore - loaded pristine content keyed by output path
 * @param currentCopies - text as read for raised files, keyed by output path
 */
export function buildChangePlan(
  manifest: Manifest,
  installed: readonly InstallResolution["installed"][number][],
  pristineStore: Record<string, string>,
  currentCopies: ReadonlyMap<string, string>,
): FileChangePlan {
  // build output→template mapping
  const outputToTemplate: Record<string, string> = {};
  const byOutput = new Map(installed.map((entry) => [entry.outputPath, entry]));
  for (const { templatePath, outputPath } of installed) {
    outputToTemplate[outputPath] = templatePath;
  }

  // diff file lists
  const newOutputFiles = [...byOutput.keys()];
  const oldOutputFiles = Object.keys(manifest.files);
  const diff = diffFileLists(oldOutputFiles, newOutputFiles);

  const plan: FileChangePlan = {
    additions: [], removals: [], merges: [], skipped: [], reclassified: [], held: [], outputToTemplate,
  };

  // process keep files (merge candidates or skips)
  for (const outputPath of diff.keep) {
    const resolved = byOutput.get(outputPath);
    if (!resolved) continue;
    planKeptFile(plan, resolved, manifest.files[outputPath], pristineStore, currentCopies);
  }

  // process added files
  for (const outputPath of diff.added) {
    const resolved = byOutput.get(outputPath);
    if (!resolved) continue;
    plan.additions.push({ outputPath, templateFile: resolved.templatePath, classification: resolved.classification });
  }

  // process removed files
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
