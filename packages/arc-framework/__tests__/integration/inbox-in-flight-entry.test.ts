/** the entry in flight is found from every checkout of a real repository, with Git started only where its files need it */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";

import type { GitExec } from "../../src/lib/git/exec.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { readPartialErrand, type PartialErrandRead } from "../../src/lib/inbox/in-flight-entry.js";
import { cleanupTempDir, createTempRepo, makeGitExec } from "../helpers/integration.js";
import { ENTRY_VERSION, partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { makeTempRoot } from "../helpers/temp-repo.js";

const HELD = { kind: "open", errand: "refresh-fixtures", entry: { kind: "id", list: "project", id: "12345678" } };
const LIST_WORKTREES = "git worktree list --porcelain -z";

/** a primary checkout with one commit, whose marker records a partial Errand holding an entry */
async function primaryHoldingEntry(): Promise<string> {
  const primary = await createTempRepo("arc-in-flight-");
  onTestFinished(() => cleanupTempDir(primary));
  await makeGitExec(primary)("git", ["commit", "--allow-empty", "-m", "seed"]);
  await writeWorktreeMarker(primary, partialErrandMarker("refresh-fixtures",
    { originEntry: "project:12345678", originEntryVersion: ENTRY_VERSION }));
  return primary;
}

async function tempFolder(): Promise<string> {
  const folder = await makeTempRoot("arc-in-flight-side-");
  onTestFinished(() => cleanupTempDir(folder));
  return folder;
}

/** move a primary checkout's Git directory out of it, leaving a `.git` file that points there */
async function separateGitDirectory(primary: string, name: string): Promise<void> {
  await makeGitExec(primary)("git", ["init", `--separate-git-dir=${join(await tempFolder(), name)}`]);
}

async function addLinked(repository: string): Promise<string> {
  const linked = join(await tempFolder(), "linked");
  await makeGitExec(repository)("git", ["worktree", "add", "--detach", linked]);
  return linked;
}

/** read from a checkout, listing the Git commands the read started */
async function readCounting(checkoutRoot: string): Promise<{ read: PartialErrandRead; gitStarts: string[] }> {
  const gitStarts: string[] = [], git = makeGitExec(checkoutRoot);
  const exec: GitExec = (command, args, options) => {
    gitStarts.push([command, ...args].join(" "));
    return git(command, args, options);
  };
  return { read: await readPartialErrand({ checkoutRoot, exec }), gitStarts };
}

describe("the entry in flight, by checkout", () => {
  it("is found from the primary checkout with no Git start", async () => {
    expect(await readCounting(await primaryHoldingEntry())).toEqual({ read: HELD, gitStarts: [] });
  });

  it("is found from a linked worktree with no Git start", async () => {
    const linked = await addLinked(await primaryHoldingEntry());
    expect(await readCounting(linked)).toEqual({ read: HELD, gitStarts: [] });
  });

  it("is found from a primary checkout whose Git directory is separate, with no Git start", async () => {
    const primary = await primaryHoldingEntry();
    await separateGitDirectory(primary, "git-data");
    expect(await readCounting(primary)).toEqual({ read: HELD, gitStarts: [] });
  });

  it.each(["git-data", ".git"])("reports from a linked worktree that the checkout of a separate Git directory named %s is not found", async name => {
    const primary = await primaryHoldingEntry();
    await separateGitDirectory(primary, name);
    expect(await readCounting(await addLinked(primary))).toEqual({ gitStarts: [LIST_WORKTREES],
      read: { kind: "unreadable", reason: expect.stringContaining("Cannot find the primary checkout") } });
  });

  it.each(["repository.git", ".git"])("is nothing, with nothing to report, in a worktree of a bare repository named %s", async name => {
    const bare = join(await tempFolder(), name);
    await makeGitExec(await primaryHoldingEntry())("git", ["clone", "--bare", ".", bare]);
    expect(await readCounting(await addLinked(bare))).toEqual({ read: { kind: "none" }, gitStarts: [LIST_WORKTREES] });
  });

  it("is found from a folder inside a linked worktree, where Git is asked", async () => {
    const folder = join(await addLinked(await primaryHoldingEntry()), "docs");
    await mkdir(folder);
    expect(await readCounting(folder)).toEqual({ read: HELD, gitStarts: [LIST_WORKTREES] });
  });
});
