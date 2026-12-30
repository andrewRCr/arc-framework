import { describe, expect, it } from "vitest";

import { scriptGitExec, type GitExecCall } from "../../../../../helpers/git-exec-fake.js";
import { createReviewTarget } from "../../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import { confirmLocalReviewCorrectionTarget, confirmLocalReviewTarget, observeReviewBaseTip } from
  "../../../../../../src/scripts/review-gate/hosts/local/repository-target.js";

const headSha = "c".repeat(40);
const target = createReviewTarget({
  schemaVersion: 2,
  semanticsVersion: "review-gate/v2",
  kind: "change-set",
  repositoryId: "repo-1",
  baseRef: "main",
  diffBaseSha: "a".repeat(40),
  diffBaseTree: "b".repeat(40),
  headSha,
  headTree: "d".repeat(40),
});

it("refuses to confirm a recorded tree that differs at the same head", async () => {
  const headTree = "e".repeat(40);
  const { exec } = scriptGitExec([
    { match: ["rev-parse", "--verify", "HEAD"], responses: [{ stdout: headSha }] },
    { match: ["cat-file", "-t", headSha], responses: [{ stdout: "commit" }] },
    { match: ["rev-parse", `${headSha}^{tree}`], responses: [{ stdout: headTree }] },
  ]);
  await expect(confirmLocalReviewTarget({ exec, cwd: "/repo", attemptedTarget: target })).resolves.toMatchObject({
    state: "stale-target", attemptedTarget: target, currentTarget: { headSha, headTree, diffBaseSha: target.diffBaseSha },
  });
});

it("fetches the base once for a command and rereads the tip the fetch left", async () => {
  const tracking = "refs/remotes/origin/main";
  const { exec, calls } = scriptGitExec([
    { match: ["config", "--get", "branch.main.remote"], responses: [{ stdout: "origin" }] },
    { match: ["fetch", "--no-tags", "origin", `+refs/heads/main:${tracking}`], responses: [{ stdout: "" }] },
    { match: ["rev-parse", "--verify", `${tracking}^{commit}`], responses: [{ stdout: "1".repeat(40) }, { stdout: "2".repeat(40) }] },
  ]);
  const observe = observeReviewBaseTip({ exec, cwd: "/repo", baseRef: "main" });
  expect([await observe(), await observe()]).toEqual(["1".repeat(40), "2".repeat(40)]);
  expect(calls.filter(({ args }) => args[0] === "fetch")).toHaveLength(1);
});

it("leaves the tip unavailable when the fetch fails, whatever the last fetch recorded", async () => {
  const { exec, calls } = scriptGitExec([
    { match: ["config", "--get", "branch.main.remote"], responses: [{ stdout: "origin" }] },
    { match: ["fetch", "--no-tags", "origin", "+refs/heads/main:refs/remotes/origin/main"], responses: [{ failure: { exitCode: 128, stderr: "fatal: unable to access the remote" } }] },
  ]);
  await expect(observeReviewBaseTip({ exec, cwd: "/repo", baseRef: "main" })()).rejects.toMatchObject({
    name: "LocalTargetDerivationError", reason: "unavailable-base-tip", message: expect.stringContaining("Could not fetch main") });
  expect(calls.some(({ args }) => args[0] === "rev-parse")).toBe(false);
});

function gitWithStatus(stdout: string) {
  return scriptGitExec([
    { match: ["rev-parse", "--verify", "HEAD"], responses: [{ stdout: headSha }] },
    { match: ["status", "--porcelain=v1", "-z", "--untracked-files=all"], responses: [{ stdout }] },
  ]);
}

function expectExactReads(calls: GitExecCall[]): void {
  expect(calls.map(({ command, args, options }) => [command, args, options])).toEqual([
    ["git", ["rev-parse", "--verify", "HEAD"], { cwd: "/repo" }],
    ["git", ["status", "--porcelain=v1", "-z", "--untracked-files=all"], { cwd: "/repo" }],
  ]);
}

describe("local correction target dirt authorization", () => {
  it("preserves the leading status column for an authorized unstaged edit", async () => {
    const { exec, calls } = gitWithStatus(" M src/index.ts\0");

    await expect(confirmLocalReviewCorrectionTarget({
      exec,
      cwd: "/repo",
      attemptedTarget: target,
      expectedFixPaths: ["src/index.ts"],
    })).resolves.toEqual({ state: "current", target, dirtyPaths: ["src/index.ts"] });
    expectExactReads(calls);
  });

  it("refuses an unrelated unstaged edit even when its suffix is authorized", async () => {
    const { exec, calls } = gitWithStatus(" M src/index.ts\0");

    await expect(confirmLocalReviewCorrectionTarget({
      exec,
      cwd: "/repo",
      attemptedTarget: target,
      expectedFixPaths: ["rc/index.ts"],
    })).resolves.toEqual({
      state: "unexpected-dirty-paths", target, unexpectedPaths: ["src/index.ts"],
    });
    expectExactReads(calls);
  });

  it("checks both destination and source of a porcelain rename", async () => {
    const { exec, calls } = gitWithStatus("R  expected.ts\0unrelated.ts\0");

    await expect(confirmLocalReviewCorrectionTarget({
      exec,
      cwd: "/repo",
      attemptedTarget: target,
      expectedFixPaths: ["expected.ts"],
    })).resolves.toEqual({
      state: "unexpected-dirty-paths",
      target,
      unexpectedPaths: ["unrelated.ts"],
    });
    expectExactReads(calls);
  });

  it("refuses a rename status with no source path", async () => {
    const { exec, calls } = gitWithStatus("R  expected.ts\0");

    await expect(confirmLocalReviewCorrectionTarget({
      exec,
      cwd: "/repo",
      attemptedTarget: target,
      expectedFixPaths: ["expected.ts"],
    })).rejects.toThrow("rename/copy status lacks its source path");
    expectExactReads(calls);
  });
});

