import { describe, expect, it } from "vitest";

import type { GitExec } from "../../../src/lib/git/exec.js";
import { ensureRepositoryLongPaths, withLongPathsHint, worktreeChange } from "../../../src/lib/git/long-paths.js";
import { GitProcessError } from "../../../src/lib/git/process-error.js";

const unset = (): GitProcessError => new GitProcessError({
  kind: "nonzero-exit", command: "git", args: ["config"], exitCode: 1,
});

/** a Git double that answers each call in turn and records the arguments it was given */
function scripted(...answers: Array<string | Error>): { exec: GitExec; calls: Array<{ args: readonly string[]; cwd?: string }> } {
  const calls: Array<{ args: readonly string[]; cwd?: string }> = [];
  const exec: GitExec = async (_command, args, options) => {
    calls.push({ args, ...(options?.cwd === undefined ? {} : { cwd: options.cwd }) });
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return { stdout: answer ?? "", stderr: "" };
  };
  return { exec, calls };
}

describe("worktreeChange", () => {
  it.each([
    [["worktree", "add", "--detach", "root", "HEAD"], [], "add"],
    [["-C", "/repo", "worktree", "remove", "root"], ["-C", "/repo"], "remove"],
    [["--no-lazy-fetch", "worktree", "move", "-f", "-f", "from", "to"], ["--no-lazy-fetch"], "move"],
    [["-c", "core.hooksPath=none", "worktree", "add", "root"], ["-c", "core.hooksPath=none"], "add"],
  ] as const)("reads %j as a worktree change", (args, options, subcommand) => {
    expect(worktreeChange(args)).toEqual({ options, subcommand });
  });

  it.each([
    [["worktree", "list", "--porcelain", "-z"]],
    [["worktree", "lock", "--reason", "held", "root"]],
    [["status", "--porcelain"]],
    [["-C", "worktree", "status"]],
    [[]],
  ] as const)("reads %j as no worktree change", (args) => {
    expect(worktreeChange(args)).toBeUndefined();
  });
});

describe("ensureRepositoryLongPaths", () => {
  it("sets the key in the repository's own config when no scope sets it", async () => {
    const { exec, calls } = scripted(unset(), "");

    await expect(ensureRepositoryLongPaths(exec, ["-C", "/repo"], { cwd: "/work" })).resolves.toBe("set");
    expect(calls).toEqual([
      { args: ["-C", "/repo", "config", "--type=bool", "--get", "core.longpaths"], cwd: "/work" },
      { args: ["-C", "/repo", "config", "--local", "core.longpaths", "true"], cwd: "/work" },
    ]);
  });

  it.each([
    ["true\n", "enabled"],
    ["false\n", "disabled"],
  ] as const)("leaves a value already set (%j) in place", async (value, state) => {
    const { exec, calls } = scripted(value);

    await expect(ensureRepositoryLongPaths(exec, [], undefined)).resolves.toBe(state);
    expect(calls).toHaveLength(1);
  });

  it("accepts a value another writer set while its own write was refused", async () => {
    const locked = new GitProcessError({ kind: "nonzero-exit", command: "git", args: ["config"], exitCode: 255,
      stderr: "error: could not lock config file .git/config: File exists" });
    const { exec, calls } = scripted(unset(), locked, "true\n");

    await expect(ensureRepositoryLongPaths(exec, [], undefined)).resolves.toBe("enabled");
    expect(calls).toHaveLength(3);
  });

  it("fails with its own write's error when the key is still unset after it", async () => {
    const locked = new GitProcessError({ kind: "nonzero-exit", command: "git", args: ["config"], exitCode: 255,
      stderr: "error: could not lock config file .git/config: File exists" });
    const { exec } = scripted(unset(), locked, unset());

    await expect(ensureRepositoryLongPaths(exec, [], undefined)).rejects.toBe(locked);
  });

  it("fails without writing when a read that exits 1 also reports a diagnostic", async () => {
    const diagnostic = new GitProcessError({
      kind: "nonzero-exit", command: "git", args: ["config"], exitCode: 1, stderr: "error: could not read the config\n",
    });
    const { exec, calls } = scripted(diagnostic);

    await expect(ensureRepositoryLongPaths(exec, [], undefined)).rejects.toBe(diagnostic);
    expect(calls).toHaveLength(1);
  });

  it("fails on a read Git refuses for another reason", async () => {
    const invalid = new GitProcessError({ kind: "nonzero-exit", command: "git", args: ["config"], exitCode: 128,
      stderr: "fatal: bad boolean config value 'maybe' for 'core.longpaths'" });
    const { exec, calls } = scripted(invalid);

    await expect(ensureRepositoryLongPaths(exec, [], undefined)).rejects.toBe(invalid);
    expect(calls).toHaveLength(1);
  });
});

describe("withLongPathsHint", () => {
  const tooLong = new GitProcessError({ kind: "nonzero-exit", command: "git", args: ["worktree", "add"], exitCode: 128,
    stderr: "fatal: cannot create directory at 'deep/file.md': Filename too long" });

  it("names the key when a disabled repository's worktree change fails on a long path", () => {
    const hinted = withLongPathsHint(tooLong, "disabled");

    expect(hinted).toBeInstanceOf(GitProcessError);
    expect(hinted).toMatchObject({ kind: "nonzero-exit", exitCode: 128, stderr: tooLong.stderr, args: ["worktree", "add"] });
    expect((hinted as Error).message).toContain("core.longpaths is false");
    expect((hinted as Error).message).toContain("Filename too long");
  });

  it.each(["enabled", "set"] as const)("returns the failure unchanged when the key was %s", (state) => {
    expect(withLongPathsHint(tooLong, state)).toBe(tooLong);
  });

  it("returns any other failure unchanged", () => {
    const other = new GitProcessError({ kind: "nonzero-exit", command: "git", args: ["worktree", "add"], exitCode: 128,
      stderr: "fatal: 'root' already exists" });

    expect(withLongPathsHint(other, "disabled")).toBe(other);
  });
});
