/** The pieces an operational store selection composes: the in-repo override, the ref backend's ports, and the refusal
 * that keeps a ref store from opening over a checkout whose branch still tracks ARC state. */

import type { GitExec } from "../git/exec.js";
import { isGitProcessError } from "../git/process-error.js";
import { PROJECTED_LIFECYCLE_PATTERNS } from "../layout/index.js";
import type { Store } from "./contract.js";
import type { RefStorePorts, StorePorts } from "./ports.js";
import type { StoreRefusal } from "./refusal.js";

/** The environment variable that, set and non-empty, selects the in-repo implementation. */
export const IN_REPO_STORE_OVERRIDE = "ARC_IN_REPO_STORE";

/** The roots under which a tracked file means the branch still carries state the ref store keeps. */
const TRACKED_STATE_ROOTS: readonly string[] = [...PROJECTED_LIFECYCLE_PATTERNS,
  ".arc/system/.internal/candidates/", ".arc/system/.internal/transitions/"];

/** The refusal a ref store composed over a tree that tracks ARC state returns from every operation. */
export type TrackedStateRefusal = Extract<StoreRefusal, { code: "tracked-state" }>;

/** Compose the ref backend's ports from an operational store caller's ports.
 * @param ports - The caller's ports. Its Git executors pass the Git floor gate. Its file access, clock, and identity
 *   carry over. Its remote and locks have no place: the ref backend takes its remotes from their designation and
 *   serializes its writes through its own ref lock.
 * @returns Ref ports bound to the caller's checkout, reading its backing pointer only at a destination decision.
 */
export async function composeRefStorePorts(ports: StorePorts): Promise<RefStorePorts> {
  const [{ createDefaultRefStorePorts }, { readBackingRepository }] = await Promise.all([
    import("./default-ports.js"), import("../config/status-reader.js")]);
  const { checkoutRoot } = ports;
  const base = createDefaultRefStorePorts({ checkoutRoot, exec: ports.exec, execInput: ports.execInput, fs: ports.fs,
    backingRepository: () => readBackingRepository(checkoutRoot) });
  return { ...base, clock: ports.clock, identity: ports.identity };
}

/** Find the state roots under which `HEAD`'s tree tracks a file, reading from the repository's top level whatever the
 * checkout's depth. The index is not read, so a staged deletion still counts until it is committed.
 * @param exec - Git executor run in the checkout.
 * @returns The roots tracked, in their fixed order: none for an unborn `HEAD` or outside a Git repository. Any other Git
 *   failure throws.
 */
export async function findTrackedStateRoots(exec: GitExec): Promise<string[]> {
  let tree: string;
  try {
    tree = (await exec("git", ["rev-parse", "--verify", "--quiet", "HEAD^{tree}"],
      { diagnosticLocale: "stable", objectAccess: "local-only" })).stdout.trim();
  } catch (error) {
    if (!isGitProcessError(error) || error.kind !== "nonzero-exit") throw error;
    if (error.exitCode === 128 && /not a git repository/iu.test(error.stderr)) return [];
    if (error.exitCode !== 1 || !await isUnbornHead(exec)) throw error;
    return [];
  }
  const listed = (await exec("git", ["ls-tree", "-z", "--full-tree", "--name-only", tree, "--", ...TRACKED_STATE_ROOTS],
    { clearPathspecEnvironment: true, objectAccess: "local-only" })).stdout.split("\0");
  return TRACKED_STATE_ROOTS.filter((root) => listed.some((path) => path.startsWith(root)));
}

async function isUnbornHead(exec: GitExec): Promise<boolean> {
  let branch: string;
  try {
    branch = (await exec("git", ["symbolic-ref", "--quiet", "--no-recurse", "HEAD"],
      { objectAccess: "local-only" })).stdout.trim();
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return false;
    throw error;
  }
  if (!branch.startsWith("refs/heads/")) return false;
  try {
    await exec("git", ["show-ref", "--exists", branch], { objectAccess: "local-only" });
    return false;
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 2) return true;
    throw error;
  }
}

const STATE_PATHS = TRACKED_STATE_ROOTS.join(" ");
const LIST_STATE = "git ls-tree -r --full-tree --name-only";
const HOLDS_STORE = "This repository holds a store.";
const MAINTENANCE_CONTEXT = "-m 'Context: standalone (maintenance)'";
const COMMIT_FORMAT = "If your project configures another commit format, reword each commit message to match it.";
const FROM_TOP = "Run the Git commands from the repository's top level (`git rev-parse --show-toplevel`). "
  + "First clear case-insensitive pathspecs with `unset GIT_ICASE_PATHSPECS` in your POSIX shell or Git Bash.";

const FETCH_REMOTE_TIP = [
  "remote_tip() {",
  '  advertised=$(git ls-remote --exit-code origin "$1") || return "$?"',
  `  exact=$(printf '%s\\n' "$advertised" | awk -v ref="$1" '$2 == ref {print $1}') || return 1`,
  '  if [ -z "$exact" ]; then',
  '    printf "Remote lookup did not list the exact ref %s\\n" "$1" >&2',
  "    return 1",
  "  fi",
  '  printf "%s\\n" "$exact"',
  "}",
  "",
  "fetch_remote_tip() {",
  '  expected=$(remote_tip "$1") || return "$?"',
  '  git fetch --no-tags --refmap= origin "$1" || return 1',
  "  actual=$(git rev-parse --verify FETCH_HEAD) || return 1",
  '  current=$(remote_tip "$1") || {',
  '    printf "Could not confirm remote ref %s after the fetch.\\n" "$1" >&2',
  "    return 1",
  "  }",
  '  if [ "$actual" != "$expected" ] || [ "$current" != "$expected" ]; then',
  '    printf "Remote ref %s moved during fetch. Start again.\\n" "$1" >&2',
  "    return 1",
  "  fi",
  "}",
].join("\n");

const PIN_TIPS = [
  "1. Pin the tips",
  "Replace <base> with the base branch (usually main), and <branch> with the refused branch. "
    + "When recovering the base itself, use its name for both. Choose unused local branch names for the three pins "
    + "and the recovery branch, and a new worktree path outside the refused checkout. Fill in the same names throughout, "
    + "preserving shell quoting.",
  "```sh",
  "branch='<branch>'",
  "base='<base>'",
  "local_pin='<local-tip>'",
  "host_pin='<host-tip>'",
  "base_pin='<base-tip>'",
  "",
  FETCH_REMOTE_TIP,
  "",
  "pin_remote_tip() {",
  '  fetch_remote_tip "$1" || return "$?"',
  '  git branch -f -- "$2" "$actual" || return 1',
  "}",
  "",
  "pin_tips() {",
  '  git branch -f -- "$local_pin" HEAD || return 1',
  '  if [ "$branch" != "$base" ]; then',
  '    if pin_remote_tip "refs/heads/$branch" "$host_pin"; then',
  "      :",
  "    else",
  '      [ "$?" -eq 2 ] || return 1',
  '      printf "Host branch is absent. Skip every command that uses the host tip.\\n"',
  "    fi",
  "  fi",
  '  pin_remote_tip "refs/heads/$base" "$base_pin" || {',
  '    printf "Could not pin the base branch %s.\\n" "$base" >&2',
  "    return 1",
  "  }",
  '  if [ "$branch" = "$base" ]; then',
  '    git branch -f -- "$host_pin" "refs/heads/$base_pin" || return 1',
  "  fi",
  "}",
  "",
  "pin_tips",
  "```",
  "Run the whole block in the shell you continue in, since step 4 uses its `remote_tip` function again, and continue "
    + "only if its last command, `pin_tips`, succeeds. The fetches pin the named branches independently "
    + "of the clone's fetch refspec and the refused branch's upstream. The second exact-name lookup catches a "
    + "branch that disappears during the fetch, even if Git fetches a similarly named ref at the same commit.",
].join("\n");

const INTEGRATE_TIPS = [
  "2. Integrate in a new worktree",
  '`git worktree add -b "<new-branch>" -- "<path>" refs/heads/<local-tip>`',
  'Enter the new worktree with `cd "<path>"`, then run `git sparse-checkout disable` there. Stop on errors unless '
    + "the step gives a different instruction.",
  "Use `git ls-tree -d refs/heads/<base-tip> -- .arc-legacy` to tell whether the base has a hand-migration archive.",
  "Merge the host if pinned with `git merge --no-edit refs/heads/<host-tip>`. If Git stops on conflicts, resolve "
    + "them as described below and commit that merge before going on. Stop on any other error.",
  `Remove tracked state with \`git rm -r -f -q --ignore-unmatch -- ${STATE_PATHS}\`. Run `
    + `\`git diff-index --quiet --cached HEAD -- ${STATE_PATHS}\`. If the result is 1, `
    + `commit with \`git commit -m 'chore(arc): remove tracked ARC state' ${MAINTENANCE_CONTEXT}\`. `
    + "Exit 0 means there is nothing to commit. Stop on other errors.",
  "Merge the base with `git merge --no-edit refs/heads/<base-tip>`. If it stops for a reason other than conflicts, stop.",
  "At either merge, list unmerged state with "
    + `\`git diff --no-ext-diff --name-only --diff-filter=U -- ${STATE_PATHS}\`. If it lists paths, delete them using `
    + `\`git diff --no-ext-diff --name-only --diff-filter=U -z -- ${STATE_PATHS} | `
    + "git --literal-pathspecs rm -f --ignore-unmatch --pathspec-from-file=- --pathspec-file-nul`.",
  "When the base has a hand-migration archive, take its two ARC trees after the base merge, even if Git already "
    + "committed the merge. At a stopped host merge, check for conflicts remaining under either tree after "
    + "deleting unmerged state (`git diff --no-ext-diff --name-only --diff-filter=U -- .arc .arc-legacy`). If any remain, "
    + "take the two trees there too. Run `git rm -r -f -q --ignore-unmatch -- .arc .arc-legacy` and "
    + "`git checkout refs/heads/<base-tip> -- .arc .arc-legacy`.",
  "Resolve and stage any other conflicts as usual, then complete the stopped merge with `git commit --no-edit`. "
    + "If the base merge completed on its own, run `git diff-index --quiet --cached HEAD -- .arc .arc-legacy` "
    + `after taking the two trees. If the result is 1, use \`git commit -m 'chore(arc): take ARC trees from the base' ${MAINTENANCE_CONTEXT}\`. `
    + "Exit 0 means there is nothing to commit. Stop on other errors.",
].join("\n");

const CHECK_RECOVERY = [
  "3. Check the new worktree",
  `\`${LIST_STATE} HEAD -- ${STATE_PATHS}\` must succeed and print nothing.`,
  "`git merge-base --is-ancestor refs/heads/<local-tip> HEAD` must succeed.",
  "If you pinned a host tip, `git merge-base --is-ancestor refs/heads/<host-tip> HEAD` must succeed.",
  "`git merge-base --is-ancestor refs/heads/<base-tip> HEAD` must succeed.",
  "When the base has a hand-migration archive, "
    + "`git diff-tree -r --quiet --no-ext-diff --ignore-submodules=none refs/heads/<base-tip> HEAD -- .arc .arc-legacy` "
    + "must succeed.",
  "If a check fails, stop. To discard a failed or abandoned attempt, return to the refused checkout's top level. "
    + 'If you created the recovery worktree, remove it with `git worktree remove --force "<path>"`. '
    + 'Delete the branches you created with `git branch -D -- "<new-branch>" "<local-tip>" "<base-tip>" "<host-tip>"`, '
    + "omitting any you did not create. Start again to pin fresh tips.",
].join("\n");

const FINISH_RECOVERY = [
  "4. Finish in the new worktree",
  "On every attempt run `arc status --fetch --skip-projection --json`. Inspect the report's warnings, including pull "
    + "notices. Stop on any warning even if the command exits 0. A prior pull may already have left a registry or other "
    + "records in the shared store.",
  "Run the original refused command again in the refused checkout. Stop unless its refusal now opens with "
    + `'${HOLDS_STORE}' If you know a work unit is stored, confirm it resolves in the new worktree `
    + "with `arc status <slug>`.",
  "Carry wanted changes into the store's records. From the refused checkout, list committed changes by commit with "
    + `\`git log --no-ext-diff --no-textconv -p --diff-merges=separate --full-history refs/heads/<base-tip>..refs/heads/<local-tip> -- ${STATE_PATHS} .arc/user/\` `
    + "and, if you pinned a host tip, "
    + `\`git log --no-ext-diff --no-textconv -p --diff-merges=separate --full-history refs/heads/<local-tip>..refs/heads/<host-tip> -- ${STATE_PATHS} .arc/user/\`.`,
  "Read wanted changes from the refused checkout's files and its index without changing either. "
    + `\`git ls-files -s -- ${STATE_PATHS} .arc/user/\` lists staged paths and their stages. `
    + 'Read any staged version with `git show ":<stage>:<path>"`, including each stage of a conflicted entry.',
  "The recovery stops here. Running the original command in the new worktree, following any further remedy, and "
    + "publishing are separate decisions. For example, arc sync publishes the store and, unless arc.pushInterlock "
    + "is manual, pushes the recovery branch under its own name.",
  "If you separately choose to publish to an existing host branch, first confirm its exact ref with "
    + '`remote_tip "refs/heads/<branch>"` using the function above. Then '
    + "`git push origin refs/heads/<new-branch>:refs/heads/<branch>` fast-forwards it and keeps its pull request. "
    + "Run the exact-name lookup again and verify that it reports the tip from "
    + "`git rev-parse refs/heads/<new-branch>`. Retire the refused checkout once you have everything you want from it.",
].join("\n");

const CHECK_UNMIGRATED_BASE = [
  "Check the remote base",
  "Replace <base> with the base branch (usually main), preserving shell quoting. Run the whole block. "
    + "Stop if the exact branch cannot be found, its tip changes during the fetch, or any command fails.",
  "```sh",
  "base='<base>'",
  FETCH_REMOTE_TIP,
  "",
  'fetch_remote_tip "refs/heads/$base" &&',
  `  ${LIST_STATE} "$actual" -- ${STATE_PATHS}`,
  "```",
  "If the listing is empty, continue to step 1. If it lists tracked state, migrate it by hand on the base branch first.",
  "Use a full, clean checkout of <base> at the fetched tip. Save the whole .arc/ directory with "
    + '`cp -R .arc "<saved-path>"`, replacing <saved-path> with an unused path outside the repository.',
  "Remove untracked files under .arc/ with `git clean -f -d -x -q -- .arc`, then check that "
    + "`git ls-files --others -- .arc` succeeds and prints nothing before continuing.",
  "Project ignore rules that name .arc/ paths stop matching after the rename, so personal files, drafts, "
    + "and other ignored files would otherwise be committed.",
  "With .arc-legacy/ absent, run `git mv .arc .arc-legacy`, which keeps every tracked file whatever the ignore rules say. "
    + `Commit the move with \`git commit -m 'chore(arc): archive tracked ARC state' ${MAINTENANCE_CONTEXT}\` so ARC can open the checkout.`,
  "Install fresh with `arc init`. Stage the install with `git add --all` and "
    + `commit it with \`git commit -m 'chore(arc): install ARC' ${MAINTENANCE_CONTEXT}\`. `
    + "Carry the wanted state into the store from .arc-legacy/ and the saved copy.",
  'In the shell where you ran the block, publish the base with `git push origin "HEAD:refs/heads/$base"`. '
    + 'Then run `remote_tip "refs/heads/$base"` and verify that it prints the same commit as `git rev-parse HEAD`.',
  "Publish the store with `arc sync`, which pushes the branch only when arc.pushInterlock is set away from its manual "
    + "default. Then retry the refused command. "
    + "Other checkouts that still track state can follow the recovery steps below.",
].join("\n");

/** Build the tracked-state refusal using the repository's local store registry. */
export async function trackedStateRefusal(exec: GitExec, roots: readonly string[]): Promise<TrackedStateRefusal> {
  const { storeImportedHere } = await import("./store-imported.js");
  const holdsStore = await storeImportedHere(exec);
  const opening = holdsStore ? HOLDS_STORE
    : "This repository does not hold a store. It may need a pull.";
  const text = [opening, FROM_TOP, COMMIT_FORMAT, ...(holdsStore ? [] : [CHECK_UNMIGRATED_BASE]), PIN_TIPS,
    INTEGRATE_TIPS, CHECK_RECOVERY, FINISH_RECOVERY].join("\n\n");
  return { code: "tracked-state", class: "recoverable", roots: [...roots],
    condition: `This checkout's HEAD tracks ARC state under ${roots.join(", ")}, which this build of ARC keeps in its `
      + "store rather than on the branch.", remedy: { text } };
}

/** The tracked-state refusal for a checkout whose `HEAD` tracks ARC state, or null where it tracks none. */
export async function findTrackedStateRefusal(exec: GitExec): Promise<TrackedStateRefusal | null> {
  const roots = await findTrackedStateRoots(exec);
  return roots.length === 0 ? null : trackedStateRefusal(exec, roots);
}

/** A ref-capable store that returns one refusal from every operation, writing nothing. */
export function refusingStore(refusal: StoreRefusal): Store {
  const refused = (): Promise<{ status: "refused"; refusal: StoreRefusal }> => Promise.resolve({ status: "refused", refusal });
  return { capabilities: { stateOffBranch: true }, read: refused, list: refused, write: refused, batch: refused,
    version: refused, history: refused, changes: refused, lookup: refused, push: refused, pull: refused, maintain: refused };
}
