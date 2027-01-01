/** a person's own command for showing a range of commits */
import { gitConfigGet, type GitExec } from "../git/index.js";

/** Git applies its normal local and global precedence to this personal preference */
export const DIFF_COMMAND_GIT_CONFIG_KEY = "arc.diffCommand";

/**
 * read the command a person set for showing a range of commits, with its `{from}` and `{to}` left in place.
 *
 * it comes from Git configuration alone. people paste what ARC prints, so a command that a tracked file could supply
 * would let whoever writes that file choose what they run. a failed read is none as well: the command only shapes what
 * a report prints, and the report may be what says that Git configuration can't be read.
 *
 * @param exec - Git executor bound to the checkout
 * @returns the command's text, or null where there is none to print
 */
export async function readDiffCommand(exec: GitExec): Promise<string | null> {
  const configured = await gitConfigGet(exec, DIFF_COMMAND_GIT_CONFIG_KEY).catch(() => undefined);
  return configured === undefined || configured === "" ? null : configured;
}
