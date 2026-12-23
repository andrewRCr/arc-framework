/** A branch counts as landed only when base holds everything it carries, however it was merged. */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isLandedInBase, isLandedInBaseStrict } from "../../src/lib/git/branch-containment.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { reconcileBranch } from "../../src/lib/work-unit/mutators/reconcile-branch.js";
import { makeGitExec } from "../helpers/integration.js";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";

const roots: string[] = [];
afterEach(async () => { await removeGitBackedDirs(roots.splice(0)); });

type Method = "merge" | "squash" | "rebase";

/** main and feat/x have each moved on from a shared first commit; `earlier` is main before feat/x lands */
async function fixture(commits: number) {
  const root = await createTempRepoCore({ prefix: "arc-branch-landing-" });
  roots.push(root);
  const exec = makeGitExec(root);
  const git = async (...args: string[]): Promise<string> => (await exec("git", args)).stdout.trim();
  const commit = async (file: string): Promise<void> => {
    await writeFile(join(root, file), `${file}\n`);
    await git("add", file);
    await git("commit", "-q", "-m", `chore: add ${file}`);
  };
  await commit("base.txt");
  await git("switch", "-q", "-c", "feat/x");
  for (let index = 1; index <= commits; index++) await commit(`work-${index}.txt`);
  await git("switch", "-q", "main");
  await commit("other.txt");
  const earlier = await git("rev-parse", "HEAD");
  return { root, exec, git, commit, earlier };
}

/** land feat/x on main, leave the branch itself where it was and return the commit that landed it */
async function land(git: (...args: string[]) => Promise<string>, method: Method): Promise<string> {
  if (method === "merge") await git("merge", "-q", "--no-ff", "--no-edit", "feat/x");
  else if (method === "squash") {
    await git("merge", "-q", "--squash", "feat/x");
    await git("commit", "-q", "-m", "feat: x");
  } else {
    await git("switch", "-q", "-c", "replayed", "feat/x");
    await git("rebase", "-q", "main");
    await git("switch", "-q", "main");
    await git("merge", "-q", "--ff-only", "replayed");
  }
  return git("rev-parse", "HEAD");
}

describe.each<Method>(["merge", "squash", "rebase"])("a one-commit branch landed by %s", method => {
  it("is safe to delete", async () => {
    const { exec, git } = await fixture(1);
    await land(git, method);
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(true);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main")).toBe(true);
  });

  it("is kept when a later commit has not landed", async () => {
    const { exec, git, commit } = await fixture(1);
    await land(git, method);
    await git("switch", "-q", "feat/x");
    await commit("later.txt");
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main")).toBe(false);
  });

  it("is kept when a later merge commit holds a file that never reached base", async () => {
    const { root, exec, git, earlier } = await fixture(1);
    await land(git, method);
    await git("switch", "-q", "feat/x");
    await git("merge", "-q", "--no-commit", "--no-ff", earlier);
    await writeFile(join(root, "local-only.txt"), "only this merge holds it\n");
    await git("add", "local-only.txt");
    await git("commit", "-q", "-m", "chore: merge main");
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main")).toBe(false);
  });
});

describe.each<Method>(["merge", "squash", "rebase"])("a three-commit branch landed by %s, with its landing recorded", method => {
  it("is safe to delete, even once base has changed the same file again", async () => {
    const { root, exec, git } = await fixture(3);
    const landing = await land(git, method);
    await writeFile(join(root, "work-1.txt"), "rewritten on main\n");
    await git("commit", "-q", "-am", "chore: rewrite");
    expect(await isLandedInBase(exec, "feat/x", "main", landing)).toBe(true);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main", landing)).toBe(true);
  });

  it("is safe to delete when it had merged base in before landing", async () => {
    const { exec, git } = await fixture(3);
    // a rebase drops the branch's own merge commit, so only its recorded landing can show nothing was lost
    await git("switch", "-q", "feat/x");
    await git("merge", "-q", "--no-edit", "main");
    await git("switch", "-q", "main");
    const landing = await land(git, method);
    expect(await isLandedInBase(exec, "feat/x", "main", landing)).toBe(true);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main", landing)).toBe(true);
  });

  it("is kept when a later commit has not landed", async () => {
    const { exec, git, commit } = await fixture(3);
    const landing = await land(git, method);
    await git("switch", "-q", "feat/x");
    await commit("later.txt");
    expect(await isLandedInBase(exec, "feat/x", "main", landing)).toBe(false);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main", landing)).toBe(false);
  });

  it("is kept when a later merge commit holds a file that never reached base", async () => {
    const { root, exec, git, earlier } = await fixture(3);
    const landing = await land(git, method);
    await git("switch", "-q", "feat/x");
    await git("merge", "-q", "--no-commit", "--no-ff", earlier);
    await writeFile(join(root, "local-only.txt"), "only this merge holds it\n");
    await git("add", "local-only.txt");
    await git("commit", "-q", "-m", "chore: merge main");
    expect(await isLandedInBase(exec, "feat/x", "main", landing)).toBe(false);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main", landing)).toBe(false);
  });
});

describe("a squash of several commits", () => {
  it("is kept when no landing is recorded", async () => {
    const { exec, git } = await fixture(3);
    await land(git, "squash");
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main")).toBe(false);
  });

  it("is kept when the recorded landing is not on this base or names no commit here", async () => {
    const { exec, git } = await fixture(3);
    await git("switch", "-q", "-c", "elsewhere");
    const landing = await land(git, "squash");
    for (const recorded of [landing, "f".repeat(40)]) {
      expect(await isLandedInBase(exec, "feat/x", "main", recorded)).toBe(false);
      expect(await isLandedInBaseStrict(exec, "feat/x", "main", recorded)).toBe(false);
    }
  });
});

describe.each<Method>(["squash", "rebase"])("a branch that merged base in before landing by %s, with no landing recorded", method => {
  it("is safe to delete, though later commits edit the same lines as earlier ones", async () => {
    const { root, exec, git } = await fixture(1);
    await git("switch", "-q", "feat/x");
    await git("merge", "-q", "--no-edit", "main");
    if (method === "rebase") {
      await writeFile(join(root, "work-1.txt"), "edited after the merge\n");
      await git("commit", "-q", "-am", "fix: edit");
    }
    await git("switch", "-q", "main");
    const landing = await land(git, method);
    for (const recorded of [undefined, landing]) {
      expect(await isLandedInBase(exec, "feat/x", "main", recorded)).toBe(true);
      expect(await isLandedInBaseStrict(exec, "feat/x", "main", recorded)).toBe(true);
    }
  });
});

describe("a merge rule that always keeps its own version of a file", () => {
  it.each((["squash", "rebase"] as const).flatMap(method => (["one file", "every file"] as const).map(scope => ({ method, scope }))))(
    "does not hide a later change after a $method when it covers $scope", async ({ method, scope }) => {
      const { root, exec, git } = await fixture(2);
      await git("config", "merge.ours.driver", "true");
      if (scope === "every file") await git("config", "merge.default", "ours");
      else await writeFile(join(root, ".gitattributes"), "base.txt merge=ours\n");
      await writeFile(join(root, "base.txt"), "changed on main\n");
      await git("add", ".");
      await git("commit", "-q", "-m", "chore: keep our base.txt");
      const landing = await land(git, method);
      expect(await isLandedInBase(exec, "feat/x", "main", landing)).toBe(true);

      await git("switch", "-q", "feat/x");
      await writeFile(join(root, "base.txt"), "changed later on the branch\n");
      await git("commit", "-q", "-am", "fix: base");
      await git("switch", "-q", "main");
      expect(await isLandedInBase(exec, "feat/x", "main", landing)).toBe(false);
      expect(await isLandedInBaseStrict(exec, "feat/x", "main", landing)).toBe(false);
    });
});

describe("a branch that merged base in several times before a rebase dropped those merges", () => {
  /** feat/x after `merges` merges of a moving main, landed by rebase, and the number of Git commands its proof takes */
  async function provenAfter(merges: number) {
    const built = await fixture(1), { exec, git, commit } = built;
    for (let index = 1; index <= merges; index++) {
      await git("switch", "-q", "main");
      await commit(`main-${index}.txt`);
      await git("switch", "-q", "feat/x");
      await git("merge", "-q", "--no-edit", "main");
      await commit(`after-${index}.txt`);
    }
    await git("switch", "-q", "main");
    await land(git, "rebase");
    let commands = 0;
    const counting: GitExec = (command, args, options) => { commands += 1; return exec(command, args, options); };
    return { ...built, landed: await isLandedInBase(counting, "feat/x", "main"), commands: () => commands };
  }

  it("is safe to delete, and takes as many Git commands for five merges as for one", async () => {
    const one = await provenAfter(1), five = await provenAfter(5);
    expect([one.landed, five.landed]).toEqual([true, true]);
    expect(five.commands()).toBe(one.commands());
  });

  it("is kept when only the oldest of those merges holds a file that never reached base", async () => {
    const { root, exec, git, commit, earlier } = await fixture(1);
    await git("switch", "-q", "feat/x");
    await git("merge", "-q", "--no-commit", "--no-ff", earlier);
    await writeFile(join(root, "local-only.txt"), "only this merge holds it\n");
    await git("add", "local-only.txt");
    await git("commit", "-q", "-m", "chore: merge main");
    await git("switch", "-q", "main");
    await commit("newer.txt");
    await git("cherry-pick", "feat/x^1");
    await git("switch", "-q", "feat/x");
    await git("merge", "-q", "--no-edit", "main");
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main")).toBe(false);
  });
});

describe("a branch holding one merge of three branches at once that leaves the third one's work out", () => {
  it("is kept, though base has a patch equal to every ordinary commit", async () => {
    const { exec, git, commit } = await fixture(1);
    for (const side of ["side-a", "side-b"]) {
      await git("switch", "-q", "-c", side, "main");
      await commit(`${side}.txt`);
    }
    const withoutThird = await git("merge-tree", "--write-tree", "feat/x", "side-a");
    const merge = await git("commit-tree", withoutThird, "-p", "feat/x", "-p", "side-a", "-p", "side-b", "-m", "chore: merge both sides");
    await git("switch", "-q", "main");
    await git("cherry-pick", "feat/x", "side-a", "side-b");
    await git("branch", "-f", "feat/x", merge);
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
    expect(await isLandedInBaseStrict(exec, "feat/x", "main")).toBe(false);
  });
});

describe("deleting a branch", () => {
  const remains = async (git: (...args: string[]) => Promise<string>) =>
    await git("for-each-ref", "--format=%(refname)", "refs/heads/feat/x") !== "";

  it("checks the branch itself when a tag shares its name", async () => {
    const { exec, git, commit } = await fixture(1);
    await land(git, "squash");
    await git("tag", "feat/x", "feat/x");
    await git("switch", "-q", "-C", "feat/x", "refs/heads/feat/x");
    await commit("later.txt");
    await git("switch", "-q", "main");
    await reconcileBranch({ exec }, { mutation: "delete-merged", branch: "feat/x", base: "main" });
    expect(await remains(git)).toBe(true);
  });

  it.each((["merge", "squash", "rebase"] as const).flatMap(method => (["kept", "deleted", "pruned"] as const).map(host => ({ method, host }))))(
    "keeps a later commit whatever the host did with its copy of the branch ($method, $host)", async ({ method, host }) => {
      const { exec, git, commit } = await fixture(1);
      const origin = await createTempRepoCore({ prefix: "arc-branch-landing-origin-" });
      roots.push(origin);
      await git("remote", "add", "origin", origin);
      await land(git, method);
      await git("switch", "-q", "feat/x");
      await commit("later.txt");
      await git("switch", "-q", "main");
      await git("push", "-q", "origin", "feat/x");
      if (host !== "kept") await makeGitExec(origin)("git", ["update-ref", "-d", "refs/heads/feat/x"]);
      if (host === "pruned") await git("fetch", "-q", "--prune", "origin");
      await reconcileBranch({ exec }, { mutation: "delete-merged", branch: "feat/x", base: "main" });
      expect(await remains(git)).toBe(true);
    });
});
