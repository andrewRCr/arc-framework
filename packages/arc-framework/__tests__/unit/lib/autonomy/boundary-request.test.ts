/** what a session hands to a boundary: the form of its request, and the text that would hide the rest of a report */
import { describe, expect, it } from "vitest";
import { AutonomyBoundaryRequestSchema, findOpenBlock } from "../../../../src/lib/autonomy/boundary-request.js";

const request = (members: object): boolean => AutonomyBoundaryRequestSchema.safeParse({ schemaVersion: 1, ...members }).success;

describe("a boundary's request", () => {
  it("holds the checks, the changed behavior and the act's own result, each only where there is one", () => {
    expect(request({})).toBe(true);
    expect(request({ checks: [{ name: "unit", result: "passed" }, { name: "lint", result: "failed", detail: "1 error" }], changed: "Sorted.", result: { state: "act-ready" } })).toBe(true);
  });
  it.each<[string, object]>([
    ["a member it does not know", { level: "merge-ready" }], ["a check with an unknown end", { checks: [{ name: "unit", result: "skipped" }] }],
    ["a changed behavior with no text", { changed: " " }], ["a result that is no object", { result: "act-ready" }],
  ])("is refused with %s", (_what, members) => { expect(request(members)).toBe(false); });
});

describe("text that hides what comes after it", () => {
  it.each<[string, string, string]>([
    ["a fence", "Before:\n\n```text\na b", "```"],
    ["a longer fence, with a shorter one inside", "`````\n```\na\n```", "`````"],
    ["a fence of tildes, with one of backticks inside", "~~~\na\n```", "~~~"],
    ["a closing line that is indented as code", "```\na\n    ```", "```"],
    ["a fence inside a list", "- one\n\n  ```\n  a", "```"],
    ["a fence inside a quote", "> ```\n> a", "```"],
    ["the last of two fences", "```\na\n```\n\n```ts\nb", "```"],
  ])("is named by what closes it: %s", (_what, text, closer) => { expect(findOpenBlock(text)).toEqual({ what: "a code fence", closer }); });
  it("is an open HTML comment too, which hides as much", () => { expect(findOpenBlock("Sorted.\n\n<!-- a note")).toEqual({ what: "an HTML block", closer: "-->" }); });
  it.each<[string, string]>([
    ["no fence", "Sorted by path."], ["a closed fence", "```text\na b\n```"], ["a fence closed by a longer one", "```\na\n`````"], ["a closed fence in a list", "- one\n\n  ```\n  a\n  ```"],
    ["a closed fence in a quote", "> ```\n> a\n> ```"], ["a fence with nothing in it", "```\n```"], ["code that is only indented", "Text:\n\n    a b"], ["a code span left open", "The `order is new."],
    ["a closed comment", "<!-- a note -->\n\nSorted."], ["a tag that a blank line ends", "<details>\nmore"],
  ])("is not seen where there is none: %s", (_what, text) => { expect(findOpenBlock(text)).toBeNull(); });
});
