/** the commit message a fix round's release prints, checked by the project's own commit-message rules */
import { describe, expect, it } from "vitest";
import { createCommitCheckContext, readCommitCheckConfiguration, validateCommitMessage }
  from "../../../../../src/lib/commit-check/index.js";
import { parseArcConfig } from "../../../../../src/lib/config/index.js";
import { reviewFixCommitMessage } from "../../../../../src/scripts/review-gate/core/review-fix-commit-message.js";

const set = (rationale: string) => ({ dispositionSetId: `sha256:${"b".repeat(64)}`, findings: [
  { findingId: "report:F1", title: "Correct the default", disposition: "fix" as const, verifiedSeverity: "minor" as const,
    sourceVerification: "verified" as const, rationale },
  { findingId: "report:F2", title: "Keep the old name", disposition: "reject" as const, verifiedSeverity: null,
    sourceVerification: "not-supported" as const, rationale: "The source shows it is meant." },
] });

async function check(message: string) {
  const context = createCommitCheckContext({ configuration: readCommitCheckConfiguration(parseArcConfig("")),
    mergeInProgress: false, role: "maintainer", resolveArtifact: () => Promise.resolve("found") });
  return validateCommitMessage(message, context);
}

describe("a fix round's commit message", () => {
  it("records the approved set and names the task list for code review", async () => {
    const message = reviewFixCommitMessage({ context: "tasks-fixed-unit.md", dispositionSet: set("The default is wrong.") });
    expect(message).toBe([
      "fix: correct the default", "", `Review disposition set: sha256:${"b".repeat(64)}`,
      "- report:F1: minor / fix — The default is wrong.",
      "- report:F2: not-supported / reject — The source shows it is meant.", "",
      "Context: tasks-fixed-unit.md (code review)",
    ].join("\n"));
    expect(await check(message)).toMatchObject({ verdict: "pass" });
  });

  it("wraps a long rationale and names criteria fixes and an Errand's standalone context", async () => {
    const message = reviewFixCommitMessage({ context: "standalone", dispositionSet: set("word ".repeat(900).trim()),
      criteria: { pass: 2, findingIds: ["coverage:F1"] } });
    const lines = message.split("\n");
    expect(lines[0]).toBe("fix: apply 2 approved review fixes");
    // the set's identity is one unbroken line; every wrapped bullet stays within the subject's width
    expect(lines.filter(line => !line.startsWith("Review disposition set:")).every(line => line.length <= 72)).toBe(true);
    expect(lines.filter(line => line.startsWith("  word")).length).toBeGreaterThan(40);
    expect(lines).toContain("Criteria pass 2:");
    expect(lines).toContain("- coverage:F1: criteria / fix");
    expect(lines.at(-1)).toBe("Context: standalone (code review)");
    expect(await check(message)).toMatchObject({ verdict: expect.stringMatching(/^pass/u) });
  });
});
