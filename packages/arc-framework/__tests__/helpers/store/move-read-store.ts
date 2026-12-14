import { rename } from "node:fs/promises";
import { join } from "node:path";
import type { GitExec } from "../../../src/lib/git/exec.js";

/** Copy store state to the other layout and switch which repository the checkout selects. */
export async function moveReadStore(root: string, git: GitExec, layout: "default" | "separate"): Promise<string> {
  const common = join(root, ".git"), directory = join(common, "arc", "store");
  const refspec = "+refs/arc/*:refs/arc/*";
  if (layout === "default") {
    await git("git", ["init", "--bare", "--ref-format=reftable", directory]);
    await git("git", [`--git-dir=${directory}`, "fetch", "--no-tags", "--no-write-fetch-head", common, refspec]);
    return directory;
  }
  await git("git", ["fetch", "--no-tags", "--no-write-fetch-head", directory, refspec]);
  const moved = `${directory}-departed`;
  await rename(directory, moved);
  return moved;
}
