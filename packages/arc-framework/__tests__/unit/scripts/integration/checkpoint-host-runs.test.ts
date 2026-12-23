/** the checkpoint states the tree each host run at the published head exercised, from the runs it already read */
import { describe, expect, it } from "vitest";
import type { RequiredCheck } from "../../../../src/scripts/review-gate/checks-await.js";
import { observeHostRunTrees } from "../../../../src/scripts/integration/checkpoint-host-runs.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";

const oid = (character: string): string => character.repeat(40);
const HEAD = oid("c"), BASE = oid("b"), TREE = oid("7");
const target = { repository: "owner/repo", pullRequest: 42, headSha: HEAD };

function check(name: string, runId: number, baseSha?: string): RequiredCheck {
  return { name, state: "green", witness: { ...target, event: "pull_request", runId, workflowId: 7, attempt: 1,
    ...(baseSha === undefined ? {} : { baseSha }) } };
}

function git(contained: "yes" | "no" | "missing") {
  return scriptGitExec([
    { match: ["merge-base", "--is-ancestor", BASE, HEAD], responses: [contained === "yes" ? { stdout: "", stderr: "" }
      : { failure: { exitCode: contained === "no" ? 1 : 128 } }] },
    { match: ["rev-parse", "--verify", `${HEAD}^{tree}`], responses: [{ stdout: `${TREE}\n`, stderr: "" }] },
  ]);
}

describe("the tree each host run exercised", () => {
  it("is the head's tree where the base the run's entry names is contained in the head", async () => {
    const { exec, calls } = git("yes");
    const runs = await observeHostRunTrees({ exec, cwd: "/repo", headSha: HEAD, checks: [check("CI", 9, BASE)] });
    expect(runs).toEqual([{ runId: 9, workflowId: 7, attempt: 1, checks: ["CI"], baseSha: BASE,
      tree: { state: "head", oid: TREE }, identity: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u) }]);
    expect(calls.every(call => call.options?.objectAccess === "local-only")).toBe(true);
  });

  it.each([
    ["the base is not contained in the head", "no", "not contained"],
    ["the base is not in the local history", "missing", "local history"],
  ] as const)("is unknown, with why, where %s", async (_case, contained, reason) => {
    const { exec } = git(contained);
    const [run] = await observeHostRunTrees({ exec, cwd: "/repo", headSha: HEAD, checks: [check("CI", 9, BASE)] });
    expect(run?.tree).toEqual({ state: "unknown", reason: expect.stringContaining(reason) });
  });

  it("is unknown without reading Git where the run's entry names no base revision", async () => {
    const { exec, calls } = git("yes");
    const [run] = await observeHostRunTrees({ exec, cwd: "/repo", headSha: HEAD, checks: [check("CI", 9)] });
    expect(run).toMatchObject({ baseSha: null, tree: { state: "unknown", reason: expect.stringContaining("names no base") } });
    expect(calls).toEqual([]);
  });

  it("states one run once for every check it reported, and reads the head's tree once", async () => {
    const { exec, calls } = git("yes");
    const runs = await observeHostRunTrees({ exec, cwd: "/repo", headSha: HEAD,
      checks: [check("lint", 9, BASE), check("test", 9, BASE), check("build", 10, BASE), { name: "external", state: "green" }] });
    expect(runs.map(run => [run.runId, run.checks])).toEqual([[9, ["lint", "test"]], [10, ["build"]]]);
    expect(runs[0]?.identity).not.toBe(runs[1]?.identity);
    expect(calls.filter(call => call.args[0] === "rev-parse")).toHaveLength(1);
  });

  it("keeps one identity for the same run read again", async () => {
    const first = await observeHostRunTrees({ exec: git("yes").exec, cwd: "/repo", headSha: HEAD, checks: [check("CI", 9, BASE)] });
    const again = await observeHostRunTrees({ exec: git("no").exec, cwd: "/repo", headSha: HEAD, checks: [check("CI", 9, BASE)] });
    expect(again[0]?.identity).toBe(first[0]?.identity);
  });
});
