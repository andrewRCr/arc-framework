/** read what the level in force goes by, as this machine and the project have it now */
import { readAutonomyCeiling } from "../config/autonomy-ceiling.js";
import { readCommitInterlockChoice, readPushInterlockChoice } from "../config/resolved-settings.js";
import type { GitExec } from "../git/exec.js";
import type { LevelRuleFacts } from "./level-rule.js";
import type { GrantState } from "./standing.js";

/**
 * read the ceiling and the two settings beside the level that the grant gives. each setting is the one this checkout has
 * @param state - what has become of the grant. one that stands gives its level, also while it can't be used
 */
export async function readLevelFacts({ checkoutRoot, exec }: { checkoutRoot: string; exec: GitExec }, state: GrantState["state"]): Promise<LevelRuleFacts> {
  const here: GitExec = (command, args, options) => exec(command, args, { ...options, cwd: checkoutRoot });
  const [ceiling, commitInterlock, pushInterlock] = await Promise.all([readAutonomyCeiling(checkoutRoot), readCommitInterlockChoice(here), readPushInterlockChoice(here)]);
  return { level: state === "none" ? "task" : "merge-ready", ceiling, commitInterlock, pushInterlock };
}
