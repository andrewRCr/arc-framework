import { describe, it, expect } from "vitest";

import {
  assessReapSafety,
  isContainedIn,
  isLandedInBase,
} from "../../../src/lib/git/branch-containment.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";

/**
 * Build a recording {@link GitExec}. `stdoutFor` maps an invocation's args to its
 * stdout (default empty); `failOn` names invocations that should reject (matched
 * on the joined args), modeling a non-zero git exit — e.g. `rev-parse --verify`
 * on an absent ref.
 */
function makeExec(opts?: {
  stdoutFor?: (args: string[]) => string;
  failOn?: (args: string[]) => boolean;
}): ReturnType<typeof scriptGitExec> {
  return scriptGitExec([{
    match: { predicate: () => true },
    responses: [({ args }) => opts?.failOn?.(args) === true
      ? { failure: { exitCode: 128, stderr: `git ${args.join(" ")} failed` } }
      : { stdout: opts?.stdoutFor?.(args) ?? "" }],
  }]);
}

describe("isContainedIn", () => {
  it("is true when the ahead-set is empty", async () => {
    const { exec, calls } = makeExec();
    expect(await isContainedIn(exec, "feat/x", "origin/feat/x")).toBe(true);
    expect(calls.map(({ command, args }) => [command, ...args])).toEqual([["git", "rev-list", "feat/x", "^origin/feat/x"]]);
  });

  it("is false when the branch carries commits the container lacks", async () => {
    const { exec } = makeExec({ stdoutFor: () => "abc123\ndef456\n" });
    expect(await isContainedIn(exec, "feat/x", "origin/feat/x")).toBe(false);
  });

  it("reads an exec failure as not-contained (safe default)", async () => {
    const { exec } = makeExec({ failOn: () => true });
    expect(await isContainedIn(exec, "feat/x", "origin/feat/x")).toBe(false);
  });
});

describe("isLandedInBase", () => {
  it("is true for empty cherry output (nothing ahead of base)", async () => {
    const { exec, calls } = makeExec();
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(true);
    expect(calls.map(({ command, args }) => [command, ...args])).toEqual([
      ["git", "cherry", "main", "feat/x"],
      ["git", "rev-list", "--min-parents=2", "feat/x", "^main"],
    ]);
  });

  it("is true when every commit has a patch-equivalent in base (rebase / single-commit squash → all '-')", async () => {
    const { exec } = makeExec({ stdoutFor: (args) => args[0] === "cherry" ? "- 1111111\n- 2222222\n" : "" });
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(true);
  });

  it("is false when any commit has no patch-equivalent in base ('+')", async () => {
    const { exec } = makeExec({ stdoutFor: () => "- 1111111\n+ 3333333\n" });
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
  });

  it("is false when the merge commits cannot be listed, though every patch landed", async () => {
    const { exec } = makeExec({ failOn: (args) => args[0] === "rev-list" });
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
  });

  it("asks for the recorded landing only when the patches cannot show it", async () => {
    const { exec, calls } = makeExec();
    expect(await isLandedInBase(exec, "feat/x", "main", "abc123")).toBe(true);
    expect(calls.some(({ args }) => args[0] === "merge-tree")).toBe(false);
  });

  it("is false when Git cannot write the merge that would check a recorded landing", async () => {
    const { exec, calls } = makeExec({
      failOn: (args) => args[0] === "merge-tree",
      stdoutFor: (args) => (args[0] === "cherry" ? "+ 3333333\n" : args[0] === "rev-parse" ? "tree\n" : ""),
    });
    expect(await isLandedInBase(exec, "feat/x", "main", "abc123")).toBe(false);
    expect(calls.at(-1)?.args).toEqual(["merge-tree", "--write-tree", "abc123^1", "feat/x"]);
  });

  it("reads an exec failure as not-landed (safe default)", async () => {
    const { exec } = makeExec({ failOn: () => true });
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
  });
});

describe("assessReapSafety", () => {
  it("is safe when contained in its upstream (pushed) — base check not consulted", async () => {
    // rev-parse verifies upstream exists; rev-list empty → contained. No cherry.
    const { exec, calls } = makeExec();
    expect(await assessReapSafety(exec, { branch: "feat/x", base: "main" })).toEqual({
      safe: true,
      reason: "",
    });
    expect(calls.map(({ command, args }) => [command, ...args])).toEqual([
      ["git", "rev-parse", "--verify", "--quiet", "origin/feat/x"],
      ["git", "rev-list", "feat/x", "^origin/feat/x"],
    ]);
  });

  it("falls back to the base patch-check when the upstream is gone (auto-delete-on-merge / pruning pull)", async () => {
    // rev-parse rejects (no remote-tracking ref); cherry shows all '-' → landed.
    const { exec, calls } = makeExec({
      failOn: (args) => args[0] === "rev-parse",
      stdoutFor: (args) => (args[0] === "cherry" ? "- 1111111\n" : ""),
    });
    expect(await assessReapSafety(exec, { branch: "feat/x", base: "main" })).toEqual({
      safe: true,
      reason: "",
    });
    expect(calls.map(({ command, args }) => [command, ...args])).toEqual([
      ["git", "rev-parse", "--verify", "--quiet", "origin/feat/x"],
      ["git", "cherry", "main", "feat/x"],
      ["git", "rev-list", "--min-parents=2", "feat/x", "^main"],
    ]);
  });

  it("is safe via the base check when pushed-but-ahead yet merged (upstream stale, landed in base)", async () => {
    // upstream exists but branch is ahead of it (rev-list non-empty); cherry → landed.
    const { exec } = makeExec({
      stdoutFor: (args) => {
        if (args[0] === "rev-list" && args[1] !== "--min-parents=2") return "aaaa\n"; // ahead of upstream
        return ""; // cherry empty and no unlanded merge → landed
      },
    });
    expect(await assessReapSafety(exec, { branch: "feat/x", base: "main" })).toEqual({
      safe: true,
      reason: "",
    });
  });

  it("is unsafe when no upstream and not landed in base", async () => {
    const { exec } = makeExec({
      failOn: (args) => args[0] === "rev-parse",
      stdoutFor: (args) => (args[0] === "cherry" ? "+ 3333333\n" : ""),
    });
    const result = await assessReapSafety(exec, { branch: "fix/wip", base: "main" });
    expect(result.safe).toBe(false);
    expect(result.reason).toMatch(/could not confirm that 'fix\/wip' landed in 'main', and it has no upstream branch/u);
  });

  it("is unsafe when ahead of upstream and not landed in base", async () => {
    const { exec } = makeExec({
      stdoutFor: (args) => {
        if (args[0] === "rev-list") return "aaaa\n"; // ahead of upstream
        if (args[0] === "cherry") return "+ 3333333\n"; // not landed
        return "";
      },
    });
    const result = await assessReapSafety(exec, { branch: "feat/x", base: "main" });
    expect(result.safe).toBe(false);
    expect(result.reason).toMatch(/could not confirm that 'feat\/x' landed in 'main', and it has commits its upstream lacks/u);
  });

  it("honors an explicit remote for the upstream", async () => {
    const { exec, calls } = makeExec();
    await assessReapSafety(exec, { branch: "feat/x", base: "main", remote: "upstream" });
    expect(calls[0] && [calls[0].command, ...calls[0].args]).toEqual([
      "git", "rev-parse", "--verify", "--quiet", "upstream/feat/x",
    ]);
  });
});
