/** the act a boundary is asked for, read from the one result that review gives once it is ready */
import { describe, expect, it } from "vitest";
import { ACCEPTED, BASE_TIP, CLAIM, creditedAt, readyMerge, readyPush } from "../../../fixtures/autonomy-boundary.js";
import { commit } from "../../../fixtures/autonomy-log.js";
import { readReadyMerge, readReadyPublication } from "../../../../src/lib/autonomy/boundary-act.js";
import { withGeneration } from "../../../../src/scripts/review-gate/core/run-fields.js";

const HEAD = commit("a"), ERRAND = { head: HEAD, claimId: CLAIM };

describe("the publication a boundary is asked for", () => {
  it("is the command that review printed, with its input, for the repository it names", () => {
    const result = readyPush(HEAD);
    expect(readReadyPublication(result, HEAD)).toEqual({ outcome: "ready", repository: "example/project", command: { argv: result.continuation.argv, stdin: result.continuation.stdin } });
  });
  it.each<[string, ReturnType<typeof readyPush> | undefined]>([["none", undefined], ["the merge's", readyMerge(HEAD)], ["one that still waits for review", { ...readyPush(HEAD), state: "closure-open" }], ["something else", {}]])(
    "is refused on any other result, with the command that gives one: %s", (_what, result) => {
      expect(readReadyPublication(result, HEAD)).toMatchObject({ outcome: "refused", reason: "result-needed", condition: expect.stringContaining("the act-ready result of the publication"), remedy: { text: expect.stringContaining("\"errandAct\": \"push\""), argv: ["arc", "review", "resolve", "-", "--json"] } });
    });
  it("is refused where the result is for another head", () => {
    expect(readReadyPublication(readyPush(commit("c")), HEAD)).toMatchObject({ outcome: "refused", reason: "result-for-another-head", condition: expect.stringContaining(commit("c")), remedy: { argv: ["arc", "review", "resolve", "-", "--json"] } });
  });
});

const stamped = (result: object) => withGeneration(result, "1a2b3c4d") as Record<string, never>;
it.each([["publication", readReadyPublication(readyPush(HEAD), HEAD), readReadyPublication(stamped(readyPush(HEAD)), HEAD)],
  ["merge", readReadyMerge(readyMerge(HEAD), ERRAND), readReadyMerge(stamped(readyMerge(HEAD)), ERRAND)]] as const)("takes a %s as a granted run's command prints it, with the generation on it and on its step", (_what, plain, asPrinted) => {
  expect(asPrinted).toEqual(plain);
  expect(asPrinted.outcome).toBe("ready");
});

describe("the merge a boundary is asked for", () => {
  it("is the exact request with its method, and what review says of it", () => {
    const result = readyMerge(HEAD, { method: "squash", changes: { verdict: "held", note: "A check is late." } });
    expect(readReadyMerge(result, ERRAND)).toEqual({ outcome: "ready", command: { argv: result.continuation.argv, stdin: result.continuation.stdin },
      request: { repository: "example/project", pullRequest: 42, base: "main", head: HEAD, method: "squash" },
      account: { baseTip: BASE_TIP, verdict: "held", note: "A check is late.", review: { by: "pass", head: HEAD } } });
  });
  it.each<[string, Parameters<typeof readyMerge>[1], object]>([
    ["a pass from an earlier head", { closure: creditedAt(commit("c")) }, { by: "pass", head: commit("c") }], ["a risk the person accepted", { closure: { ...creditedAt(HEAD), ...ACCEPTED } }, { by: "accepted-risk" }],
    ["review switched off", { closure: {}, sources: [] }, { by: "off" }], ["review off with a pass it still credits", { sources: [] }, { by: "pass", head: HEAD }], ["nothing that is named", { closure: {} }, { by: "settled" }],
  ])("says what its review rests on: %s", (_what, changes, review) => { expect(readReadyMerge(readyMerge(HEAD, changes), ERRAND)).toMatchObject({ account: { review } }); });
  it("is refused until its method is filled in, with the command that gives the method", () => {
    expect(readReadyMerge(readyMerge(HEAD, { method: null }), ERRAND)).toMatchObject({ outcome: "refused", reason: "merge-method-needed",
      remedy: { text: expect.stringMatching(/continuation\.stdin\.mergeMethod/u), argv: ["arc", "review", "merge-method", "resolve", "--base", "main"] } });
  });
  it("is refused on any other result, for another head, and for another Errand", () => {
    expect(readReadyMerge(readyPush(HEAD), ERRAND)).toMatchObject({ outcome: "refused", reason: "result-needed", remedy: { text: expect.stringContaining("\"errandAct\": \"merge\"") } });
    expect(readReadyMerge(readyMerge(commit("c")), ERRAND)).toMatchObject({ outcome: "refused", reason: "result-for-another-head" });
    expect(readReadyMerge(readyMerge(HEAD), { ...ERRAND, claimId: "cd".repeat(16) })).toMatchObject({ outcome: "refused", reason: "result-for-another-errand" });
  });
});
