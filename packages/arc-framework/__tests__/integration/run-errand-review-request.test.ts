/** Hold the review request an Errand's workflow composes by hand to the schema and routing policy that read it. */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { StandardReviewPolicyCommandRequestSchema } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { reduceReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { ReviewRoutingFactsSchema } from "../../src/scripts/review-gate/policy/routing-schema.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";

const workflowPath = resolve(import.meta.dirname, "../../arc/system/workflows/arc/supplemental/run-errand.md");

async function composition(): Promise<string> {
  const workflow = await readFile(workflowPath, "utf8");
  const start = workflow.indexOf("1. **Compose the review request**");
  const end = workflow.indexOf("2. **Review the local head.**", start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return workflow.slice(start, end);
}

function routed(facts: Record<string, string>) {
  const { reviewRisk = "routine", contentKind = "code-bearing", ownership = "self", surfaceAuthority = "ordinary" } = facts;
  return projectStandardReviewObligation(reduceReviewRouting(ReviewRoutingFactsSchema.parse({
    schemaVersion: 1, changeSetState: "known", contentKind, reviewRisk, changeDeterminacy: "atomic", ownership, surfaceAuthority,
    assurance: { workContext: "errand", workClass: "none" }, activity: { selfReview: true },
  })));
}

describe("an Errand's composed review request", () => {
  it("fills to a request the resolver accepts, with the current rubric", async () => {
    const block = (await composition()).match(/```json\n([\s\S]*?)```/u)?.[1] ?? "";
    const obligation = routed({ reviewRisk: "sensitive" });
    const filled = JSON.parse(block.replace("<owner>/<name>", "owner/repo").replace("<head-sha>", "a".repeat(40))
      .replace("<required | recommended>", obligation.obligation).replace("<full-final | incremental>", obligation.retrigger)
      .replace("<reason>", obligation.reasons[0] ?? "")) as { standardReview: unknown };

    expect(filled.standardReview).toEqual(obligation);
    expect(StandardReviewPolicyCommandRequestSchema.safeParse(filled).error).toBeUndefined();
  });

  it.each([
    ["- `sensitive`:", { reviewRisk: "sensitive" }],
    ["- `routine` and `documentation`:", { contentKind: "documentation" }],
    ["- `routine` and `code-bearing`:", {}],
    ["- An owner who is `foreign`", { ownership: "foreign" }],
    ["- An owner who is `foreign`", { ownership: "mixed" }],
    ["- An owner who is `foreign`", { ownership: "unknown" }],
    ["- A `design-authority` surface", { surfaceAuthority: "design-authority" }],
    ["- A `design-authority` surface", { surfaceAuthority: "constitutional" }],
    ["- A `design-authority` surface", { surfaceAuthority: "unverifiable-derived" }],
  ] as const)("states what the policy decides: %s %o", async (item, facts) => {
    const text = await composition();
    const start = text.indexOf(item);
    expect(start).toBeGreaterThan(-1);
    const stated = text.slice(start, text.slice(start + 1).search(/\n\s*(?:- |\n)/u) + start + 1);
    const decision = routed(facts);
    const added = decision.reasons.filter(reason => item.includes("routine") || item.includes("sensitive")
      || !routed({}).reasons.includes(reason));

    expect(stated).toContain(`\`${decision.obligation}\``);
    for (const reason of added) expect(stated).toContain(`\`${reason}\``);
    if (decision.retrigger === "full-final") expect(stated).toContain("`full-final`");
    else expect(stated).not.toContain("`full-final`");
  });
});
