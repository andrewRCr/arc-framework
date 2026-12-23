/** A branch counts as landed only when base holds everything it carries, however it was merged. */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { assessReapSafety, isLandedInBase, isLandedInBaseStrict } from "../../src/lib/git/branch-containment.js";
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
    expect(await assessReapSafety(exec, { branch: "feat/x", base: "main" })).toEqual({ safe: true, reason: "" });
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
    expect(await assessReapSafety(exec, { branch: "feat/x", base: "main" })).toMatchObject({ safe: false });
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
    expect(await assessReapSafety(exec, { branch: "feat/x", base: "main", landing })).toEqual({ safe: true, reason: "" });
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
  it("is kept, as unconfirmed rather than unmerged, when no landing is recorded", async () => {
    const { exec, git } = await fixture(3);
    await land(git, "squash");
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
    expect(await assessReapSafety(exec, { branch: "feat/x", base: "main" })).toMatchObject({
      safe: false, reason: expect.stringContaining("could not confirm that 'feat/x' landed in 'main'") });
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

describe("a project rule that always keeps its own version of a file", () => {
  it.each(["squash", "rebase"] as const)("does not hide a later change to that file after a %s", async method => {
    const { root, exec, git } = await fixture(2);
    await git("config", "merge.ours.driver", "true");
    await writeFile(join(root, ".gitattributes"), "base.txt merge=ours\n");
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

describe("deleting a branch", () => {
  it("checks the branch itself when a tag shares its name", async () => {
    const { exec, git, commit } = await fixture(1);
    await land(git, "squash");
    await git("tag", "feat/x", "feat/x");
    await git("switch", "-q", "-C", "feat/x", "refs/heads/feat/x");
    await commit("later.txt");
    await git("switch", "-q", "main");
    expect(await assessReapSafety(exec, { branch: "feat/x", base: "main" })).toMatchObject({ safe: false });
  });

  it.each((["merge", "squash", "rebase"] as const).flatMap(method => (["kept", "deleted", "pruned"] as const).map(host => ({ method, host }))))(
    "relies on the host's copy only while the host still has it ($method, $host)", async ({ method, host }) => {
      const { root, exec, git, commit } = await fixture(1);
      const origin = await createTempRepoCore({ prefix: "arc-branch-landing-origin-" });
      roots.push(origin);
      await git("remote", "add", "origin", origin);
      await land(git, method);
      await git("switch", "-q", "feat/x");
      await commit("later.txt");
      await git("switch", "-q", "main");
      await git("push", "-q", "origin", "feat/x");
      expect(await git("rev-parse", "refs/remotes/origin/feat/x")).toBe(await git("rev-parse", "refs/heads/feat/x"));
      if (host !== "kept") await makeGitExec(origin)("git", ["update-ref", "-d", "refs/heads/feat/x"]);
      if (host === "pruned") await git("fetch", "-q", "--prune", "origin");
      expect((await assessReapSafety(exec, { branch: "feat/x", base: "main" })).safe, root).toBe(host === "kept");
    });
});
