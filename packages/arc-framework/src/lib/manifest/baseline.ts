/**
 * merge baselines for Configurable files — checking the stored ones against the tracked manifest, recovering the ones it
 * can prove, and naming the rest.
 *
 * a three-way merge needs the content last installed. the pristine store holds it but is not committed, so a fresh
 * clone, another machine, or another worktree has none, and a checkout whose manifest Git moved has the wrong one. the
 * committed manifest records each file's installed hash, which rejects a stored baseline that is not the one installed
 * and recovers it whenever either side still matches: an unedited file is its own baseline, and an update that upstream
 * never changed is the baseline. a customized file matching neither cannot be merged without dropping upstream changes,
 * so update and reconfigure refuse it unless the caller opts to keep it local.
 *
 * @module
 */

import { readConfigurableCopy, renderTemplate, type RenderContext } from "./apply.js";
import type { FileChangePlan, PlannedMerge } from "./plan.js";
import { findRecordedText, previousTextKey, toLf } from "./recorded-text.js";
import { UserFacingError } from "../errors.js";
import type { ReadFileFn } from "../template/index.js";
import type { Manifest } from "../types.js";
import { PRISTINE_FILENAME } from "../constants.js";

/** reads for baseline resolution: the file's bytes for hashing, templates, and the comparison with the update */
export interface BaselineReads {
  readFile: ReadFileFn;
}

/** corrections to the stored baselines, and the customized files left with none */
export interface MissingBaselineResolution {
  /**
   * entries to assign over the pristine store before planning again: each corrected baseline by output path, and the
   * stored text it displaces as the file's earlier one. undefined clears a stored text that the manifest does not record.
   */
  recovered: Record<string, string | undefined>;
  /** output paths whose upstream changes a merge would drop */
  edits: string[];
}

/**
 * check Configurable copies and their stored merge baselines before installation writes, and resolve the baselines that
 * are missing or are not the ones the manifest records
 *
 * @param plan - the change plan over the stored baselines
 * @param manifest - the committed manifest, whose `pristine_hash` records each file's installed content
 * @param arcDir - absolute path to the `.arc/` directory
 * @param reads - file reads
 * @param renderCtx - template rendering context
 * @returns the corrected baselines and the customized files with none
 */
export async function resolveMissingBaselines(
  plan: FileChangePlan,
  manifest: Manifest,
  arcDir: string,
  reads: BaselineReads,
  renderCtx: RenderContext,
): Promise<MissingBaselineResolution> {
  const resolution: MissingBaselineResolution = { recovered: {}, edits: [] };
  for (const entry of plan.merges) {
    if (entry.classification !== "Configurable") continue;
    const current = await readConfigurableCopy(arcDir, entry.outputPath, reads.readFile);
    if (current === undefined) continue;
    const installedHash = manifest.files[entry.outputPath]?.pristine_hash;
    const { baseline, edited } = await resolveBaseline(entry, current, installedHash, () => renderTemplate(
      renderCtx.templateDir, entry.templateFile,
      renderCtx.tokens, renderCtx.config, renderCtx.configKeyOverrides,
      reads.readFile,
    ));
    if (baseline !== entry.pristineContent) {
      resolution.recovered[entry.outputPath] = baseline;
      // the displaced text is the right base again if Git takes the manifest back to it
      if (baseline !== undefined && entry.pristineContent !== undefined) {
        resolution.recovered[previousTextKey(entry.outputPath)] = entry.pristineContent;
      }
    }
    if (edited) resolution.edits.push(entry.outputPath);
  }
  return resolution;
}

/** find the baseline the manifest records for one file, and tell whether a file without one holds edits */
async function resolveBaseline(
  entry: PlannedMerge, current: string, installedHash: string | undefined, renderUpdate: () => Promise<string>,
): Promise<{ baseline: string | undefined; edited: boolean }> {
  const stored = findRecordedText([entry.pristineContent, entry.previousContent], installedHash);
  if (stored !== undefined) return { baseline: stored, edited: false };
  const updated = await renderUpdate();
  const baseline = installedHash === undefined ? undefined : findRecordedText([current, updated], installedHash);
  return { baseline, edited: baseline === undefined && toLf(current) !== toLf(updated) };
}

/**
 * build the refusal for customized files that have no merge baseline
 *
 * @param paths - output paths with no baseline
 * @param command - the refusing command, named in the message
 * @returns the user-facing refusal, naming each file and both remedies
 */
export function missingBaselineError(paths: readonly string[], command: "update" | "reconfigure"): UserFacingError {
  const files = paths.map((path) => `.arc/${path}`).join(", ");
  return new UserFacingError({
    code: "manifest.baseline-missing",
    whatHappened: `${command} could drop upstream changes to customized files with no merge baseline`,
    why: `This checkout has no merge baseline for: ${files}. Baselines live in the uncommitted `
      + `.arc/system/.internal/${PRISTINE_FILENAME}, so a fresh clone or another worktree has none, and one whose `
      + "manifest changed through Git, such as by pulling another update, can hold the wrong ones.",
    whatToDo: `Copy .arc/system/.internal/${PRISTINE_FILENAME} from the checkout that last installed or updated ARC `
      + "and retry, or run `arc update --keep-local-without-baseline` to keep these files as they are, skipping "
      + "their upstream changes.",
  });
}
