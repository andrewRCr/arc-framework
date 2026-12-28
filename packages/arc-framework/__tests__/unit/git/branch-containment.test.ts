import { describe, it, expect } from "vitest";

import {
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
      ["git", "rev-list", "--min-parents=2", "feat/x", "^main", "--no-commit-header", "--format=%T %P"],
    ]);
  });

  it.each([1, 40])("redoes %i missing merges with one Git command", async (count) => {
    const merges = Array.from({ length: count }, (_, index) => index.toString(16).padStart(40, "0"));
    const { exec, calls } = makeExec({ stdoutFor: (args) => args[0] === "rev-list"
      ? merges.map((tree) => `${tree} ${"a".repeat(40)} ${"b".repeat(40)}\n`).join("")
      : args.includes("merge-tree") ? merges.map((tree) => `1\0${tree}\0\0`).join("") : "" });
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(true);
    expect(calls).toHaveLength(3);
  });

  it.each([
    ["comes out differently", `1\0${"d".repeat(40)}\0\0`],
    ["conflicts", `0\0${"c".repeat(40)}\x00100644 ${"d".repeat(40)} 1\tfile\0\0`],
    ["is not reported", ""],
  ])("is false when a missing merge %s once redone", async (_case, redone) => {
    const { exec } = makeExec({ stdoutFor: (args) => args[0] === "rev-list"
      ? `${"c".repeat(40)} ${"a".repeat(40)} ${"b".repeat(40)}\n` : args.includes("merge-tree") ? redone : "" });
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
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
    expect(await isLandedInBase(exec, "feat/x", "main", "a".repeat(40))).toBe(true);
    expect(calls.some(({ args }) => args.includes("merge-tree"))).toBe(false);
  });

  it("is false when Git cannot write the merge that would check a recorded landing", async () => {
    const { exec, calls } = makeExec({
      failOn: (args) => args.includes("merge-tree"),
      stdoutFor: (args) => (args[0] === "cherry" ? "+ 3333333\n" : args[0] === "rev-list" ? `${"c".repeat(40)} ${"b".repeat(40)}\n` : ""),
    });
    expect(await isLandedInBase(exec, "feat/x", "main", "a".repeat(40))).toBe(false);
    expect(calls.at(-1)?.args).toEqual(["--attr-source=4b825dc642cb6eb9a060e54bf8d69288fbee4904", "-c", "core.attributesFile=",
      "-c", "merge.default=text", "merge-tree", "--write-tree", "--stdin"]);
    expect(calls.at(-1)?.options?.input).toBe(`${"b".repeat(40)} feat/x\n`);
  });

  it("is false for a recorded landing with no parent to compare against", async () => {
    const { exec, calls } = makeExec({
      stdoutFor: (args) => (args[0] === "cherry" ? "+ 3333333\n" : args[0] === "rev-list" ? `${"c".repeat(40)} \n` : "") });
    expect(await isLandedInBase(exec, "feat/x", "main", "a".repeat(40))).toBe(false);
    expect(calls.some(({ args }) => args.includes("merge-tree"))).toBe(false);
  });

  it("reads an exec failure as not-landed (safe default)", async () => {
    const { exec } = makeExec({ failOn: () => true });
    expect(await isLandedInBase(exec, "feat/x", "main")).toBe(false);
  });
});
