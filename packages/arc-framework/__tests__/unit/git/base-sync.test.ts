import { describe, expect, it } from "vitest";

import { syncLocalBase } from "../../../src/lib/git/base-sync.js";

import type { ExecResult, GitExec } from "../../../src/lib/git/exec.js";
import { worktreePorcelainZ } from "../../helpers/worktree-porcelain.js";
import { makeGitProcessError } from "../../helpers/git-exec-fake.js";

interface RepoState {
  base?: string;
  local: string | null;
  remote: string;
  distance?: string;
  baseWorktree?: string;
  dirty?: boolean;
  fetchFails?: boolean;
  worktreeListFails?: boolean;
  moveAfterStatus?: string;
  ambiguousShortName?: boolean;
  managedAddFails?: boolean;
  moveOnManagedAddFailure?: string;
  moveAfterManagedClaim?: string;
  managedCleanupFails?: boolean;
  mergeFails?: boolean;
}

const tempDirectories = {
  create: async (): Promise<string> => "/tmp/arc-base-sync-test",
  remove: async (): Promise<void> => undefined,
};

function fakeRepo(initial: RepoState): {
  exec: GitExec;
  currentBase: () => string | null;
  managedWorktreePresent: () => boolean;
} {
  const state = { ...initial };
  const base = state.base ?? "main";
  let localReads = 0;
  let managedWorktree = false;
  const ok = (stdout = ""): ExecResult => ({ stdout, stderr: "" });

  const exec: GitExec = async (command, args) => {
    if (args[0] === "remote") return ok("test://origin");
    if (args[0] === "fetch") {
      if (state.fetchFails) throw makeGitProcessError({ command, args, exitCode: 128, stderr: "fetch failed" });
      return ok();
    }
    if (
      args[0] === "rev-parse"
      && (args[2] === `origin/${base}` || args[2] === `refs/remotes/origin/${base}`)
    ) return ok(state.remote);
    if (args[0] === "rev-parse" && (args[2] === base || args[2] === `refs/heads/${base}`)) {
      if (args[2] === base && state.ambiguousShortName) {
        throw makeGitProcessError({ command, args, exitCode: 128, stderr: "ambiguous refname" });
      }
      localReads += 1;
      if (localReads > 1 && state.moveAfterStatus !== undefined) state.local = state.moveAfterStatus;
      if (state.local === null) throw makeGitProcessError({ command, args, exitCode: 128, stderr: "missing local base" });
      return ok(state.local);
    }
    if (args[0] === "rev-list") return ok(state.distance ?? "0 1");
    if (args[0] === "worktree" && args[1] === "list") {
      if (state.worktreeListFails) {
        throw makeGitProcessError({ command, args, exitCode: 128, stderr: "worktree list failed" });
      }
      const roster = state.baseWorktree === undefined
        ? ""
        : `worktree ${state.baseWorktree}\nHEAD ${state.local ?? state.remote}\nbranch refs/heads/${base}\n`;
      return ok(worktreePorcelainZ(roster));
    }
    if (args[0] === "worktree" && args[1] === "add") {
      if (state.managedAddFails) {
        if (state.moveOnManagedAddFailure !== undefined) state.local = state.moveOnManagedAddFailure;
        throw makeGitProcessError({ command, args, exitCode: 128, stderr: "base became busy" });
      }
      managedWorktree = true;
      if (args.includes("-b")) state.local = state.remote;
      if (state.moveAfterManagedClaim !== undefined) state.local = state.moveAfterManagedClaim;
      return ok();
    }
    if (args[0] === "worktree" && args[1] === "remove") {
      if (state.managedCleanupFails) throw makeGitProcessError({ command, args, exitCode: 128, stderr: "cleanup failed" });
      managedWorktree = false;
      return ok();
    }
    if (args[0] === "symbolic-ref") return ok(`refs/heads/${base}`);
    if (args[0] === "status") return ok(state.dirty ? "?? local.txt\0" : "");
    if (args[0] === "merge") {
      if (state.mergeFails) throw makeGitProcessError({ command, args, exitCode: 128, stderr: "index is locked" });
      state.local = state.remote;
      return ok();
    }
    throw new Error(`unexpected git invocation: ${args.join(" ")}`);
  };

  return {
    exec,
    currentBase: () => state.local,
    managedWorktreePresent: () => managedWorktree,
  };
}

describe("syncLocalBase", () => {
  it("reports an already-current base without inspecting worktrees", async () => {
    const repo = fakeRepo({ local: "same", remote: "same", worktreeListFails: true });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main", tempDirectories });

    expect(result).toEqual({ status: "unchanged", base: "main", at: "same" });
    expect(repo.currentBase()).toBe("same");
  });

  it("refuses a local-ahead base without moving it", async () => {
    const repo = fakeRepo({ local: "local", remote: "remote", distance: "2 0" });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main", tempDirectories });

    expect(result).toEqual({ status: "refused", reason: "local-ahead", base: "main" });
    expect(repo.currentBase()).toBe("local");
  });

  it("refuses a diverged base without moving it", async () => {
    const repo = fakeRepo({ local: "local", remote: "remote", distance: "2 3" });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main" });

    expect(result).toEqual({ status: "refused", reason: "diverged", base: "main" });
    expect(repo.currentBase()).toBe("local");
  });

  it("refuses when worktree state cannot be proven before a ref update", async () => {
    const repo = fakeRepo({ local: "local", remote: "remote", worktreeListFails: true });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main" });

    expect(result).toEqual({ status: "refused", reason: "worktree-list-failed", base: "main" });
    expect(repo.currentBase()).toBe("local");
  });

  it("creates a missing, non-checked-out local base at the remote head", async () => {
    const repo = fakeRepo({ local: null, remote: "remote" });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main", tempDirectories });

    expect(result).toEqual({
      status: "updated",
      method: "managed-worktree",
      base: "main",
      from: null,
      to: "remote",
      worktreePath: null,
    });
    expect(repo.currentBase()).toBe("remote");
    expect(repo.managedWorktreePresent()).toBe(false);
  });

  it("honors a configured non-default base branch", async () => {
    const repo = fakeRepo({ base: "develop", local: "local", remote: "remote" });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "develop", tempDirectories });

    expect(result).toMatchObject({ status: "updated", base: "develop", to: "remote" });
    expect(repo.currentBase()).toBe("remote");
  });

  it("resolves the local base unambiguously when a tag has the same name", async () => {
    const repo = fakeRepo({
      local: "local",
      remote: "remote",
      ambiguousShortName: true,
    });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main", tempDirectories });

    expect(result).toMatchObject({
      status: "updated",
      base: "main",
      from: "local",
      to: "remote",
    });
    expect(repo.currentBase()).toBe("remote");
  });

  it("refuses when the base moves while its managed worktree is being claimed", async () => {
    const repo = fakeRepo({
      local: "local",
      remote: "remote",
      managedAddFails: true,
      moveOnManagedAddFailure: "concurrent",
    });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main", tempDirectories });

    expect(result).toEqual({ status: "refused", reason: "base-moved", base: "main",
      detail: expect.stringContaining("base became busy") });
    expect(repo.currentBase()).toBe("concurrent");
  });

  it("revalidates the base after claiming its managed worktree", async () => {
    const repo = fakeRepo({
      local: "local",
      remote: "remote",
      moveAfterManagedClaim: "concurrent",
    });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main", tempDirectories });

    expect(result).toEqual({ status: "refused", reason: "base-moved", base: "main" });
    expect(repo.currentBase()).toBe("concurrent");
    expect(repo.managedWorktreePresent()).toBe(false);
  });

  it("surfaces a retained managed worktree when cleanup fails after updating", async () => {
    const repo = fakeRepo({
      local: "local",
      remote: "remote",
      managedCleanupFails: true,
    });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main", tempDirectories });

    expect(result).toEqual({
      status: "cleanup-required",
      base: "main",
      baseUpdated: true,
      to: "remote",
      worktreePath: "/tmp/arc-base-sync-test",
      detail: expect.stringContaining("cleanup failed"),
    });
    expect(repo.currentBase()).toBe("remote");
    expect(repo.managedWorktreePresent()).toBe(true);
  });

  it.each([
    { failure: "its worktree cannot be updated", state: { baseWorktree: "/repo", mergeFails: true },
      expected: { worktreePath: "/repo", detail: expect.stringContaining("index is locked") } },
    { failure: "the temporary worktree cannot be created", state: { managedAddFails: true },
      expected: { detail: expect.stringContaining("base became busy") } },
    { failure: "the temporary worktree cannot be updated", state: { mergeFails: true },
      expected: { detail: expect.stringContaining("index is locked") } },
  ])("reports what Git said when $failure", async ({ state, expected }) => {
    const repo = fakeRepo({ local: "local", remote: "remote", ...state });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main", tempDirectories });

    expect(result).toEqual({ status: "refused", reason: "update-failed", base: "main", ...expected });
    expect(repo.currentBase()).toBe("local");
    expect(repo.managedWorktreePresent()).toBe(false);
  });

  it("reports why the temporary folder could not be created", async () => {
    const repo = fakeRepo({ local: "local", remote: "remote" });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main",
      tempDirectories: { ...tempDirectories, create: () => Promise.reject(new Error("no space left on device")) } });

    expect(result).toEqual({ status: "refused", reason: "update-failed", base: "main", detail: "no space left on device" });
  });

  it("refuses when the checked-out base moves after its cleanliness check", async () => {
    const repo = fakeRepo({
      local: "local",
      remote: "remote",
      baseWorktree: "/repo",
      moveAfterStatus: "concurrent",
    });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main" });

    expect(result).toEqual({ status: "refused", reason: "base-moved", base: "main" });
    expect(repo.currentBase()).toBe("concurrent");
  });

  it("reports fetch failures without inspecting or moving the local base", async () => {
    const repo = fakeRepo({ local: "local", remote: "remote", fetchFails: true });

    const result = await syncLocalBase({ exec: repo.exec, baseBranch: "main" });

    expect(result).toEqual({ status: "refused", reason: "fetch-failed", base: "main" });
    expect(repo.currentBase()).toBe("local");
  });
});
