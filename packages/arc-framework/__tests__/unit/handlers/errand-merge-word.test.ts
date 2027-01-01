/** the merge command's second request, which goes by an approval given ahead: how it is read, what it prints, and what repeats it */
import { describe, expect, it } from "vitest";
import { formatErrandMergeResult, handleErrandMerge, type ErrandMergeHandlerDependencies } from "../../../src/handlers/errand-merge.js";
import { ErrandMergeResultSchema } from "../../../src/scripts/integration/errand-merge.js";
import { blockedErrandBaseReconcile } from "../../../src/scripts/integration/errand-base-reconcile.js";
import { again, printed } from "../../helpers/approved-errand.js";
import { digest, planned } from "../../helpers/approved-merge.js";
import { givenAheadErrand, readLog } from "../../helpers/given-ahead-errand.js";
import { behind } from "../../helpers/host-merge-answers.js";

const { request } = givenAheadErrand();
const method = { method: "merge", policyFingerprint: digest("d") };
type Asked = Parameters<ErrandMergeHandlerDependencies["merge"]>[2];

/** run the command on one request, over a merge that gives the answer a case needs */
async function run(input: unknown, overrides: Partial<ErrandMergeHandlerDependencies> = {}) {
  const output: string[] = [], exits: number[] = [], merges: Asked[] = [];
  await handleErrandMerge("example", "-", { json: true }, undefined, {
    readText: async () => JSON.stringify(input), resolveRoot: () => "/repo", resolveIdentity: async () => "andrew",
    merge: async (_root, _identity, asked) => { merges.push(asked); return givenAheadErrand(readLog(null)).merge(); },
    reconcile: () => Promise.reject(new Error("unexpected base reconcile")),
    write: text => { output.push(text); }, setExitCode: code => { exits.push(code); }, ...overrides,
  });
  return { result: JSON.parse(output.join("")) as Record<string, unknown>, exits, merges };
}

describe("a merge request given ahead", () => {
  it("reaches the merge as it was submitted, and its answer exits as a stop that is no failure", async () => {
    const { result, exits, merges } = await run(request);
    expect(merges).toEqual([request]);
    expect(result).toMatchObject({ state: "approval-needed", nextAction: "request-approval" });
    expect(exits).toEqual([0]);
  });

  it.each([
    { name: "a method, which only an approval can give it", input: { ...request, mergeMethod: method }, says: "mergeMethod" },
    { name: "a branch that is not the Errand's", input: { ...request, approvedTarget: { ...request.approvedTarget, headRef: "chore/other" } }, says: "current Errand branch" },
    { name: "another Errand than the command", input: { ...request, identity: { ...request.identity, slug: "other",
      generation: `errand-v1/other/${request.identity.claimId}` } }, says: "does not match" },
    { name: "a kind no build knows", input: { ...request, kind: "given-later" }, says: "kind" },
    { name: "no kind and no method", input: { ...request, kind: undefined }, says: "expected object" },
    { name: "a base merge to start", input: { kind: "reconcile-base", request, expectedBase: "a".repeat(40), manual: false }, says: "kind" },
  ])("is refused with $name", async ({ input, says }) => {
    const { result, exits, merges } = await run(input);
    expect(result).toMatchObject({ state: "refused", reason: "invalid-input", detail: expect.stringContaining(says) });
    expect(merges).toEqual([]);
    expect(exits).toEqual([64]);
  });

  it.each<{ name: string; failing: Partial<ErrandMergeHandlerDependencies>; detail: string }>([
    { name: "no project", failing: { resolveRoot: () => null }, detail: "Not inside an ARC project." },
    { name: "no identity", failing: { resolveIdentity: async () => null }, detail: "No ARC identity is configured." },
    { name: "an identity that can't be read", failing: { resolveIdentity: async () => { throw new Error("Git failed."); } }, detail: "Git failed." },
    { name: "a merge that failed to start", failing: { merge: async () => { throw new Error("The store is locked."); } }, detail: "The store is locked." },
  ])("is the step again after $name, with no method and no count", async ({ failing, detail }) => {
    const { result, exits } = await run(request, failing), failed = ErrandMergeResultSchema.parse(result);
    expect(failed).toMatchObject({ state: "operation-failed", nextAction: "retry", detail });
    expect(printed(failed)).toMatchObject({ argv: again, stdin: request });
    expect(result).not.toHaveProperty("approvalAskedAgain");
    expect(exits).toEqual([1]);
  });
});

describe("the step that merges the base in first", () => {
  const planning = (plan: object) => ({ overrides: { readFinalPlan: async (asked: Parameters<typeof planned>[0]) => ({ ...planned(asked), plan }) as ReturnType<typeof planned> } });

  it.each([
    { name: "a base that changes the same files", state: "reconcile-base", arranged: planning({ state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" }) },
    { name: "a generated file to rebuild", state: "reconcile-regenerable", arranged: planning({ state: "reconcile", nextAction: "reconcile-regenerable", rule: "regenerable-conflict" }) },
    { name: "a head the host calls behind", state: "reconcile-base", arranged: { verdict: () => behind } },
  ])("carries the merge with its method, and reaches nothing that could send it: $name", async ({ state, arranged }) => {
    const { completed, merge } = givenAheadErrand(undefined, arranged), result = await merge();
    expect(result.state).toBe(state);
    const step = printed(result), started: unknown[] = [];
    expect(step).toMatchObject({ argv: again, stdin: { kind: "reconcile-base", request: completed } });
    const { merges } = await run(step.stdin, { reconcile: async (_root, _identity, input) => { started.push(input); return blockedErrandBaseReconcile(input, "Stopped here."); } });
    expect(merges).toEqual([]);
    expect(started).toEqual([step.stdin]);
  });
});

describe("the reading of an answer given ahead", () => {
  const lines = (result: Parameters<typeof formatErrandMergeResult>[0]) => formatErrandMergeResult(result, false).text.split("\n");

  it("has a line for each condition that failed, and the command that asks", async () => {
    const reading = lines(await givenAheadErrand(readLog(null)).merge());
    expect(reading).toContain("word (no-word): The Errand's log holds no merge approval given ahead.");
    expect(reading.join("\n")).toContain("arc errand merge-word ask example --at other --json");
  });

  it("has a line for each condition that could not be read, with its repair", async () => {
    const conditions = [{ condition: "word", reason: "pull-failed", detail: "The pull from origin failed.", repair: "Check the remote." }] as const;
    expect(lines(await givenAheadErrand({ status: "unread", conditions }).merge()))
      .toContain("word (pull-failed): The pull from origin failed. Repair: Check the remote.");
  });
});
