/** The capability flip admits every target spelling the capture gate reads. */
import { expect, it } from "vitest";
import { planUserReferenceReconcile } from "../../src/lib/user-reference-reconcile.js";

const plan = (line: string) => planUserReferenceReconcile({
  stateOffBranch: true,
  transitions: [{ subject: "origin", outcome: { kind: "rename", targetSlug: "successor" } }],
  userInbox: { path: "inbox.md", content: `## Work Unit\n### **Title**\n${line}\n` },
});

it.each(['- `WU_Target: origin (planned)`', '- _WU_Target:_ `origin (planned)`'])("rewrites a former slug through the entry grammar: %s", (line) => {
  expect(plan(line).edits[0]?.content).toContain(line.replace("origin", "successor"));
});

it("refuses to rewrite an inbox whose target is in a spelling ARC does not write", () => {
  expect(() => plan("- WU_Target: origin (planned)")).toThrow(/malformed personal inbox/u);
});
