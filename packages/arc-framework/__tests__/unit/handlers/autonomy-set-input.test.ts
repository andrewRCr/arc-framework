/** which options `arc autonomy set` takes together, for the checkout's Errand and for entries of the queue */
import { describe, expect, it } from "vitest";
import { AutonomySetInputSchema } from "../../../src/handlers/autonomy.js";

const entries = ["5e6f7a8b", "6f7a8b9c"];

describe("the entries that arc autonomy set acts on", () => {
  it.each([
    ["approves them", { level: "merge-ready", entries }],
    ["approves them with a reviewer chosen and an answer", { level: "merge-ready", entries, reviewSource: "delegated-agent", confirm: "sha256:abc", json: true }],
    ["takes their approval back", { level: "task", entries, json: true }],
  ])("%s, in the order they are named", (_what, input) => {
    expect(AutonomySetInputSchema.parse(input)).toEqual(input);
  });
  it.each([
    ["a plan", { level: "merge-ready", entries, plan: "plan.md" }, "Run --entries with no --plan and no --move."],
    ["a move", { level: "merge-ready", entries, move: true }, "Run --entries with no --plan and no --move."],
    ["a reviewer for an approval taken back", { level: "task", entries, reviewSource: "delegated-agent" }, "takes no plan, no reviewer, no move and no ID"],
    ["an answer for an approval taken back", { level: "task", entries, confirm: "sha256:abc" }, "takes no plan, no reviewer, no move and no ID"],
  ])("are refused beside %s", (_what, input, words) => {
    expect(AutonomySetInputSchema.safeParse(input).error?.issues).toMatchObject([{ code: "custom", message: expect.stringContaining(words) }]);
  });
});
