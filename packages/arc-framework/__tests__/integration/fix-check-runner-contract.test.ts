/** Pins who may let a fix check's non-independent report count, in both copies of the review methods. */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../../../..");
const flat = (text: string): string => text.replace(/\n>?\s*/gu, " ").replace(/\s+/gu, " ");

describe.each([
  { copy: "shipped", base: "packages/arc-framework/arc/system/methods" },
  { copy: "installed", base: ".arc/system/methods" },
])("$copy fix-check runner rule", ({ base }) => {
  const read = async (name: string): Promise<string> => flat(await readFile(resolve(root, base, name), "utf8"));

  it("lets only the Owner accept a separation-failure report, with a note, keeping its runner label", async () => {
    const grounding = await read("source-grounding.md");
    expect(grounding).toContain("An `author` report does not count: the Owner reruns it or skips it with a note, never the author alone.");
    expect(grounding).toContain("A `separation-failure` report does not count either unless the Owner accepts it. Rerunning is the default;");
    expect(grounding).toMatch(/the Owner may instead skip it with a note, or accept it as counting with a note naming what author reasoning reached the reviewer/u);
    expect(grounding).toMatch(/keeps its `separation-failure` runner and is never relabelled `independent`, and its findings are still checked at source/u);
    expect(grounding).toContain("Neither choice is the author's alone.");
    expect(grounding).toContain("an `author` or `separation-failure` report never counts as independent evidence");
  });

  it("states the same choices in the adversarial review's runner label", async () => {
    const review = await read("adversarial-review.md");
    expect(review).toContain("An `author` fix-check report does not count; the Owner reruns it or skips it with a note, never the author alone.");
    expect(review).toMatch(/`separation-failure` fix-check report does not count unless the Owner accepts it: rerunning stays the default, and the Owner may instead skip it with a note or accept it with a note naming what author reasoning reached the reviewer, the report keeping its runner label/u);
    expect(review).not.toContain("An `author` or `separation-failure` fix-check report does not count");
  });
});
