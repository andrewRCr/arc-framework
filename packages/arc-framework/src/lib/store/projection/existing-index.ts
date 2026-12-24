/** read a checkout's projection index as it stands, without creating projection state */
import { lstat, readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { readGitDirectories } from "../../git/directories.js";
import { readProjectionIndex, type ProjectionIndexRead, type ProjectionIndexReadOptions } from "./index-file.js";
import { PROJECTION_STATE_FOLDER } from "./location.js";

/** missing checkout metadata carries no projection; an unreadable index is reported as unusable */
export async function readExistingIndex(checkout: string, groups: ProjectionIndexReadOptions["groups"]): Promise<ProjectionIndexRead> {
  try {
    const { gitDir, commonDir } = await readGitDirectories(checkout, { lstat, realpath, readFile: path => readFile(path, "utf8") });
    return await readProjectionIndex({ gitDir, commonDir, primary: gitDir === commonDir,
      stateDir: join(gitDir, PROJECTION_STATE_FOLDER) }, false, { groups, retry: true });
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? { kind: "no-projection" }
      : { kind: "unusable", cause: "unreadable" };
  }
}
