import { join } from "node:path";
import { git } from "../e2e/helpers.js";

/** publish the base to a fixture remote without changing the origin used for hosted review */
export async function seedReviewBaseRemote(root: string): Promise<void> {
  const remote = join(root, ".git", "review-base.git");
  await git(root, ["init", "--bare", "--initial-branch=main", remote]);
  await git(root, ["remote", "add", "review-base", remote]);
  await git(root, ["push", "--set-upstream", "review-base", "main"]);
  await git(root, ["fetch", "review-base", "main"]);
}
