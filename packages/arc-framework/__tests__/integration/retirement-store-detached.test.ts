/** a design unit's checkout that is on no branch goes only when base or a local branch holds its commit */
import { realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { cleanupTempDir, createTempRepo, makeGitExec } from "../helpers/integration.js";
import { fixture, registersCheckout, retirementFixtureRoots } from "../helpers/store/projection-retirement.js";
import { seedProjection } from "../helpers/store/projection/seeded-projection.js";

const ENDS = ["landed", "abandoned"] as const;

afterEach(async () => {
  for (const root of retirementFixtureRoots.splice(0)) await cleanupTempDir(root);
});

/** an ended design unit whose ARC-created checkout is detached at the unit's own commit */
async function detachedCheckout(end: (typeof ENDS)[number]) {
  const h = await fixture({ ...(end === "landed" ? { end: "archive" as const } : {}), createRoot: async () => realpath(await createTempRepo()) });
  await h.exec("git", ["switch", "main"]);
  if (end === "landed") {
    await h.exec("git", ["merge", "--no-ff", "--no-edit", "feat/demo"]);
    await h.exec("git", ["push", "origin", "main"]);
  }
  const path = join(h.root, "checkout");
  await h.exec("git", ["worktree", "add", "--detach", path, "feat/demo"]);
  h.marker.spawnedByArc = true;
  h.setHolder(path);
  await writeWorktreeMarker(path, h.marker);
  await seedProjection({ checkout: path, store: h.store, identity: SlugSchema.parse("test-user"), files: [] });
  const inside = makeGitExec(path);
  const commit = async (): Promise<string> => {
    await writeFile(join(path, "extra.txt"), "only this checkout holds it\n");
    await inside("git", ["add", "extra.txt"]);
    await inside("git", ["commit", "-q", "-m", "chore: extra"]);
    return (await inside("git", ["rev-parse", "HEAD"])).stdout.trim();
  };
  return { ...h, path, inside, commit };
}

it.each(ENDS)("keeps the checkout of a design unit that %s while it holds the only copy of a commit, until a branch has it", async (end) => {
  const h = await detachedCheckout(end), extra = await h.commit();

  await expect(h.teardown()).rejects.toThrow(/on no branch.*git switch -c <name>.*retry/su);
  expect(await registersCheckout(h.exec, h.path)).toBe(true);
  expect(await h.local("refs/heads/feat/demo")).toBe(h.workOid);

  await h.inside("git", ["switch", "-q", "-c", "keep"]);
  expect(await h.teardown()).toMatchObject({ status: "torn-down", worktreeRemoved: h.path, branchDeleted: true });
  expect(await h.local("refs/heads/keep")).toBe(extra);
});

it.each(ENDS.flatMap(end => (["the unit's own branch", "another branch"] as const).map(holder => ({ end, holder }))))(
  "removes the checkout of a design unit that $end when $holder holds its commit", async ({ end, holder }) => {
    const h = await detachedCheckout(end);
    if (holder === "another branch") await h.exec("git", ["branch", "keep", await h.commit()]);

    expect(await h.teardown()).toMatchObject({ status: "torn-down", worktreeRemoved: h.path, branchDeleted: true });
    expect(await registersCheckout(h.exec, h.path)).toBe(false);
  });
