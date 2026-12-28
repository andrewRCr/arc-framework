/** the states a clone's checkouts last recorded, read from their Git directories without a Git process */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { StateVersion } from "../identity.js";
import { readProjectionIndex } from "./index-file.js";
import { PROJECTION_STATE_FOLDER } from "./location.js";

/**
 * read the state each checkout of a clone last laid its files from, one whose folder is missing included. a checkout with
 * no readable record adds none.
 * @param commonDir - the clone's common Git directory, which holds every linked worktree's own
 */
export async function readRecordedStates(commonDir: string): Promise<StateVersion[]> {
  const linked = await readdir(join(commonDir, "worktrees")).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  });
  const states = new Set<StateVersion>();
  for (const gitDir of [commonDir, ...linked.sort().map((name) => join(commonDir, "worktrees", name))]) {
    const read = await readProjectionIndex({ gitDir, commonDir, primary: gitDir === commonDir, stateDir: join(gitDir, PROJECTION_STATE_FOLDER) },
      false, { retry: true });
    const state = read.kind === "index" ? read.index.state : read.kind === "unusable" ? read.header?.state : null;
    if (state) states.add(state);
  }
  return [...states];
}
