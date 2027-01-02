/** the generation a review command prints is the one it read: on its result and on each step that checks it, and never in what review stores */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { continuedResultSchema, reviewContinuation } from "../../../../src/scripts/review-gate/core/review-continuation.js";
import { stampSteps, withGeneration, withoutGeneration, withoutPrintedGeneration } from "../../../../src/scripts/review-gate/core/run-fields.js";

const GENERATION = "2b3c4d5e";
const step = (argv: string, stdin: object = { schemaVersion: 1 }) => ({ argv: argv.split(" "), stdin });

describe("a given generation", () => {
  it("is taken out of a request at every depth, and nothing else is", () => {
    const request = { schemaVersion: 1, autonomyGeneration: "1", reply: { policyRequest: { lane: "standard", autonomyGeneration: "2" }, groups: [{ id: "a", autonomyGeneration: "3" }, "b", null] } };
    expect(withoutGeneration(request)).toEqual({ schemaVersion: 1, reply: { policyRequest: { lane: "standard" }, groups: [{ id: "a" }, "b", null] } });
    expect(withoutGeneration("text")).toBe("text");
  });
});

describe("a printed generation", () => {
  it("is on the result and on each step of it that a review command takes", () => {
    const result = { state: "ready", continuation: step("arc review local prepare -"), retry: step("arc review resolve -"), remedy: step("arc review change-request open --head-ref x -"),
      action: { provider: "codex-pr" }, payload: { policyRequest: { lane: "standard" } } };
    const carried = { schemaVersion: 1, autonomyGeneration: GENERATION };
    expect(withGeneration(result, GENERATION)).toEqual({ state: "ready", continuation: { ...result.continuation, stdin: carried }, retry: { ...result.retry, stdin: carried },
      remedy: { ...result.remedy, stdin: carried }, action: { provider: "codex-pr", autonomyGeneration: GENERATION }, payload: result.payload, autonomyGeneration: GENERATION });
  });
  it.each(["git push origin HEAD", "arc errand close x -", "arc review status --target x", "arc review launch -"])("is not on a step that takes none: %s", argv => {
    expect(stampSteps({ continuation: step(argv) }, GENERATION)).toEqual({ continuation: step(argv) });
  });
  it("is on an approved merge and on the base merge that a result starts, also where a refusal holds that step, and on no other input of the same command", () => {
    const merge = (kind: string) => step("arc errand merge x - --json", { kind, request: { identity: { generation: "errand-v1/x/1" } } });
    for (const taking of [step("arc errand merge x - --json"), merge("reconcile-base")]) {
      const stamped = { ...taking, stdin: { ...taking.stdin, autonomyGeneration: GENERATION } };
      expect(stampSteps({ continuation: taking }, GENERATION)).toEqual({ continuation: stamped });
      expect(stampSteps({ continuation: { kind: "remedy", remedy: taking } }, GENERATION)).toEqual({ continuation: { kind: "remedy", remedy: stamped } });
    }
    for (const other of [merge("continue-conflict"), merge("after-conflict-push")]) {
      expect(stampSteps({ continuation: other, retry: { kind: "remedy", remedy: other } }, GENERATION)).toEqual({ continuation: other, retry: { kind: "remedy", remedy: other } });
    }
  });
  it("is nowhere where no grant releases anything, and leaves the result as it is", () => {
    const result = { state: "ready", continuation: step("arc review resolve -") };
    expect(withGeneration(result, undefined)).toBe(result);
    expect(stampSteps(result, undefined)).toBe(result);
  });
  it("comes off a printed result and its action for the schema of the result alone", () => {
    expect(withoutPrintedGeneration({ state: "ready", autonomyGeneration: "1", action: { provider: "x", autonomyGeneration: "1" } })).toEqual({ state: "ready", action: { provider: "x" } });
  });
});

describe("the schema of a printed result", () => {
  const Done = z.strictObject({ state: z.literal("done"), nextAction: z.literal("none") });
  const Open = z.strictObject({ state: z.literal("open"), nextAction: z.literal("go"), action: z.strictObject({ id: z.string() }).readonly() });
  const printed = continuedResultSchema(z.union([Done, Open]));
  const continuation = reviewContinuation({ invariant: "It is open.", correction: "Go on", argv: ["arc", "review", "resolve", "-"], stdin: { schemaVersion: 1 } });

  it("takes the generation in every arm and on the action, beside what the result's own schema takes", () => {
    for (const result of [{ state: "done", nextAction: "none" }, { state: "open", nextAction: "go", action: { id: "a" }, continuation }]) {
      expect(printed.parse(result)).toEqual(result);
      const stamped = withGeneration(result, GENERATION);
      expect(printed.parse(stamped)).toEqual(stamped);
    }
    expect(Done.safeParse({ state: "done", nextAction: "none", autonomyGeneration: GENERATION }).success).toBe(false);
  });
  it("still refuses a member that no schema names", () => {
    expect(printed.safeParse({ state: "done", nextAction: "none", autonomyGeneration: GENERATION, other: 1 }).success).toBe(false);
    expect(printed.safeParse({ state: "open", nextAction: "go", action: { id: "a", other: 1 }, continuation }).success).toBe(false);
  });
});
