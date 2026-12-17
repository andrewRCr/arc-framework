import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ExecResult, GitExec } from "../../src/lib/git/exec.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import {
  createUserSurfaceResolver,
  resolveUserSurfaceResolver,
} from "../../src/lib/user-surfaces.js";

function execReturningWorktrees(primary: string, linked: string): GitExec {
  return vi.fn(async (_cmd, args): Promise<ExecResult> => {
    expect(args).toEqual(["worktree", "list", "--porcelain", "-z"]);
    return {
      stderr: "",
      stdout:
        `worktree ${primary}\0HEAD ${"1".repeat(40)}\0branch refs/heads/main\0\0`
        + `worktree ${linked}\0HEAD ${"2".repeat(40)}\0branch refs/heads/feat/demo\0\0`,
    };
  });
}

const REPO_ROOT = resolve("/repo");
const LINKED_ROOT = resolve("/repo-linked");

const slug = (value: string) => SlugSchema.parse(value);

describe("createUserSurfaceResolver", () => {
  it("keeps identity-global files under the canonical root", () => {
    const resolver = createUserSurfaceResolver({
      cwd: LINKED_ROOT,
      identity: slug("andrew"),
      identityGlobalRoot: join(REPO_ROOT, ".arc", "user", "andrew"),
    });

    expect(resolver.identityGlobalPath("INBOX.USER.md"))
      .toBe(join(REPO_ROOT, ".arc", "user", "andrew", "INBOX.USER.md"));
    expect(resolver.identityGlobalPath("WORKING-MEMORY.md"))
      .toBe(join(REPO_ROOT, ".arc", "user", "andrew", "WORKING-MEMORY.md"));
    expect(resolver.workingMemoryPath)
      .toBe(join(REPO_ROOT, ".arc", "user", "andrew", "WORKING-MEMORY.md"));
    expect(resolver.identityGlobalPath("STATUS.USER.md"))
      .toBe(join(REPO_ROOT, ".arc", "user", "andrew", "STATUS.USER.md"));
    expect(resolver.identityGlobalPath(".internal", "errand-reminder-last-nudge.txt"))
      .toBe(join(REPO_ROOT, ".arc", "user", "andrew", ".internal", "errand-reminder-last-nudge.txt"));
  });

  it("keeps SESSION-NOTES scoped to the active worktree", () => {
    const resolver = createUserSurfaceResolver({
      cwd: LINKED_ROOT,
      identity: slug("andrew"),
      identityGlobalRoot: join(REPO_ROOT, ".arc", "user", "andrew"),
    });

    expect(resolver.sessionNotesPath(slug("feature-demo")))
      .toBe(join(LINKED_ROOT, ".arc", "user", "andrew", "feature-demo", "SESSION-NOTES.md"));
  });

  it("renders repo-relative display paths only when the path is under the active checkout", () => {
    const primaryResolver = createUserSurfaceResolver({
      cwd: REPO_ROOT,
      identity: slug("andrew"),
      identityGlobalRoot: join(REPO_ROOT, ".arc", "user", "andrew"),
    });
    const linkedResolver = createUserSurfaceResolver({
      cwd: LINKED_ROOT,
      identity: slug("andrew"),
      identityGlobalRoot: join(REPO_ROOT, ".arc", "user", "andrew"),
    });

    expect(primaryResolver.identityGlobalDisplayPath("WORKING-MEMORY.md"))
      .toBe(".arc/user/andrew/WORKING-MEMORY.md");
    expect(linkedResolver.identityGlobalDisplayPath("WORKING-MEMORY.md"))
      .toBe(join(REPO_ROOT, ".arc", "user", "andrew", "WORKING-MEMORY.md"));
    expect(linkedResolver.workingMemoryDisplayPath)
      .toBe(join(REPO_ROOT, ".arc", "user", "andrew", "WORKING-MEMORY.md"));
  });
});

describe("resolveUserSurfaceResolver", () => {
  it("uses the primary worktree as the identity-global root from a linked worktree", async () => {
    const resolver = await resolveUserSurfaceResolver({
      cwd: LINKED_ROOT,
      identity: slug("andrew"),
      exec: execReturningWorktrees(REPO_ROOT, LINKED_ROOT),
    });

    expect(resolver.identityGlobalRoot).toBe(join(REPO_ROOT, ".arc", "user", "andrew"));
    expect(resolver.sessionNotesPath(slug("feature-demo")))
      .toBe(join(LINKED_ROOT, ".arc", "user", "andrew", "feature-demo", "SESSION-NOTES.md"));
  });

  it("falls back to the active checkout when git topology is unavailable", async () => {
    const resolver = await resolveUserSurfaceResolver({
      cwd: REPO_ROOT,
      identity: slug("andrew"),
      exec: vi.fn(async () => {
        throw new Error("not a git repo");
      }),
    });

    expect(resolver.identityGlobalRoot).toBe(join(REPO_ROOT, ".arc", "user", "andrew"));
  });
});

describe("resolveUserSurfaceResolver purity", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "arc-user-surfaces-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("resolves the canonical root without migrating a linked worktree's stale durable copy", async () => {
    const primary = join(root, "primary");
    const linked = join(root, "linked");
    const primaryUserDir = join(primary, ".arc", "user", "andrew");
    const linkedUserDir = join(linked, ".arc", "user", "andrew");
    await mkdir(primaryUserDir, { recursive: true });
    await mkdir(linkedUserDir, { recursive: true });
    await writeFile(join(linkedUserDir, "WORKING-MEMORY.md"), "linked memory\n");

    const resolver = await resolveUserSurfaceResolver({
      cwd: linked,
      identity: slug("andrew"),
      exec: execReturningWorktrees(primary, linked),
    });

    expect(resolver.identityGlobalRoot).toBe(primaryUserDir);
    await expect(readFile(join(linkedUserDir, "WORKING-MEMORY.md"), "utf8")).resolves.toBe("linked memory\n");
    await expect(readFile(join(primaryUserDir, "WORKING-MEMORY.md"), "utf8"))
      .rejects.toMatchObject({ code: "ENOENT" });
  });
});
