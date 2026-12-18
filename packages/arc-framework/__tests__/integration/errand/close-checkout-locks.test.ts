/** an Errand close deletes its branch without locking any other checkout's HEAD */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, beforeEach, expect, it } from "vitest";

import { findErrandBranchOccupant } from "../../../src/lib/errand/branch-occupancy.js";
import type { CloseTarget } from "../../../src/lib/errand/close-locus.js";
import { cleanupOrdinaryErrandRefs } from "../../../src/lib/errand/close-runtime.js";
import { TransientIdentityRecordV3Schema } from "../../../src/lib/errand/identity-record.js";
import type { OrdinaryErrandRecord } from "../../../src/lib/errand/identity-transitions.js";
import type { GitExec } from "../../../src/lib/git/exec.js";
import { scanRegisteredWorktrees } from "../../../src/lib/git/worktree-roster.js";
import { makeGitExec } from "../../helpers/integration.js";

const BRANCH = "chore/done";
let root: string;
let primary: string;
let other: string;
let otherHeadLock: string;
let head: string;

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}

function target(): CloseTarget {
  const changeRequest = { repositoryRef: "owner/repo", hostRef: "github.com", baseRef: "main", headRef: BRANCH, headSha: head };
  const record = TransientIdentityRecordV3Schema.parse({
    version: 3, slug: "done", claimId: "c".repeat(32), createdAt: "2026-12-18T12:00:00.000Z",
    updatedAt: "2026-12-18T12:01:00.000Z", kind: "errand", purpose: "errand", intent: "done", branch: BRANCH,
    origin: "description", originEntry: null, state: "awaiting-merge", savedHead: null, changeRequest,
  }) as OrdinaryErrandRecord;
  return { kind: "merged", record, changeRequest };
}

/** run git through ARC's executor, doing `before` just ahead of the Errand branch's local delete */
function execWithBeforeDelete(before: () => void): GitExec {
  const exec = makeGitExec(primary);
  return async (command, args, options) => {
    if (args[0] === "update-ref" && args[1] === "-d" && args[2] === `refs/heads/${BRANCH}`) before();
    return exec(command, args, options);
  };
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "arc-close-locks-"));
  primary = join(root, "primary");
  other = join(root, "other");
  const remote = join(root, "remote.git");
  git(root, ["init", "-q", "--bare", "--initial-branch=main", remote]);
  git(root, ["init", "-q", "--initial-branch=main", primary]);
  git(primary, ["config", "user.name", "Test"]);
  git(primary, ["config", "user.email", "test@example.com"]);
  git(primary, ["commit", "-q", "--allow-empty", "-m", "base"]);
  head = git(primary, ["rev-parse", "HEAD"]);
  git(primary, ["remote", "add", "origin", remote]);
  git(primary, ["branch", BRANCH]);
  git(primary, ["push", "-q", "origin", "main", BRANCH]);
  git(primary, ["worktree", "add", "-q", "-b", "other", other]);
  otherHeadLock = `${resolve(other, git(other, ["rev-parse", "--git-path", "HEAD"]))}.lock`;
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it("deletes the Errand branch without locking another checkout's HEAD", async () => {
  let lockedDuringDelete: boolean | undefined;
  const exec = execWithBeforeDelete(() => { lockedDuringDelete = existsSync(otherHeadLock); });

  await expect(cleanupOrdinaryErrandRefs(exec, target())).resolves.toEqual({ kind: "applied", deletedLocalHead: head });

  expect(lockedDuringDelete).toBe(false);
  expect(git(primary, ["branch", "--list", BRANCH])).toBe("");
  expect(git(primary, ["ls-remote", "origin", `refs/heads/${BRANCH}`])).toBe("");
});

it("deletes the Errand branch while a Git operation holds another checkout's HEAD, leaving that lock alone", async () => {
  await writeFile(otherHeadLock, "ref: refs/heads/other\n");

  await expect(cleanupOrdinaryErrandRefs(makeGitExec(primary), target())).resolves.toEqual({ kind: "applied", deletedLocalHead: head });

  expect(git(primary, ["branch", "--list", BRANCH])).toBe("");
  await expect(readFile(otherHeadLock, "utf8")).resolves.toBe("ref: refs/heads/other\n");
});

it("leaves a checkout that switches onto the branch mid-delete unborn, where the next occupancy read finds it", async () => {
  const exec = execWithBeforeDelete(() => { git(other, ["switch", "-q", BRANCH]); });

  await expect(cleanupOrdinaryErrandRefs(exec, target())).resolves.toEqual({ kind: "applied", deletedLocalHead: head });

  expect(git(other, ["status", "--short", "--branch"])).toContain(`No commits yet on ${BRANCH}`);
  const occupied = await scanRegisteredWorktrees(makeGitExec(primary));
  if (!occupied.ok) throw new Error(occupied.message);
  expect(findErrandBranchOccupant(occupied.worktrees, BRANCH)).toMatchObject({ branch: BRANCH });

  git(other, ["switch", "-q", "other"]);
  const released = await scanRegisteredWorktrees(makeGitExec(primary));
  if (!released.ok) throw new Error(released.message);
  expect(findErrandBranchOccupant(released.worktrees, BRANCH)).toBeUndefined();
});
