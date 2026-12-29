/** Unit tests for the example a refused commit message is answered with. */

import { describe, expect, it } from "vitest";
import {
  COMMIT_CHECK_DEFAULTS,
  createCommitCheckContext,
  formatCommitCheckOutcome,
  validateCommitMessage,
} from "../../../src/lib/commit-check/index.js";
import type { CommitCheckConfiguration, CommitCheckContext } from "../../../src/lib/commit-check/index.js";

function contextFor(settings: Partial<CommitCheckConfiguration> = {}, role?: string): CommitCheckContext {
  return createCommitCheckContext({
    configuration: { ...COMMIT_CHECK_DEFAULTS, ...settings },
    mergeInProgress: false,
    ...(role === undefined ? {} : { role }),
    resolveArtifact: () => "found",
  });
}

async function exampleFor(message: string, context: CommitCheckContext): Promise<string | undefined> {
  const outcome = await validateCommitMessage(message, context);
  expect(outcome).toMatchObject({ kind: "validated", verdict: "fail" });
  return outcome.kind === "validated" ? outcome.example : undefined;
}

// breaks every rule set below: a dotted phase is refused whatever the format and footer settings say
const REFUSED = "Phase 1.2";

describe("accepted example for a refused commit message", () => {
  it.each([
    ["the default settings", {}, undefined, "docs: add setup instructions\n\nContext: standalone (documentation)"],
    ["a contributor", {}, "contributor", "docs: add setup instructions\n\nContext: contribution (setup instructions)"],
    ["a recommended footer", { "commit.context_footer": "recommended" }, undefined,
      "docs: add setup instructions\n\nContext: standalone (documentation)"],
    ["no footer", { "commit.context_footer": "disabled" }, undefined, "docs: add setup instructions"],
    ["a subject limit too short for a description", { "hooks.subject_max_length": "10" }, undefined,
      "docs: typo\n\nContext: standalone (documentation)"],
    ["any subject", { "commit.format": "any" }, undefined,
      "Add setup instructions\n\nContext: standalone (documentation)"],
    ["a pattern of its own that an example matches",
      { "commit.format": "custom", "commit.custom_pattern": "^docs: .+$", "commit.context_footer": "disabled" }, undefined,
      "docs: add setup instructions"],
  ] as const)("shows one that passes with no finding under %s", async (_name, settings, role, expected) => {
    const context = contextFor(settings, role);

    const example = await exampleFor(REFUSED, context);

    expect(example).toBe(expected);
    expect(await validateCommitMessage(example ?? "", context)).toEqual({ kind: "validated", verdict: "pass", findings: [] });
  });

  it.each([
    ["the project's subject pattern", { "commit.format": "custom", "commit.custom_pattern": "^[A-Z]+-[0-9]+ .+$" }],
    ["the project's footer pattern", { "commit.context_footer": "custom", "commit.context_pattern": "^Refs: #[0-9]+$" }],
    ["a line limit shorter than any footer", { "hooks.body_max_line_length": "20" }],
  ] as const)("shows none when %s refuses every built-in one", async (_name, settings) => {
    expect(await exampleFor(REFUSED, contextFor(settings))).toBeUndefined();
  });

  it("shows none for a message it accepts, with or without a warning", async () => {
    const accepted = "fix: handle an empty list";
    const passing = await validateCommitMessage(`${accepted}\n\nContext: standalone (maintenance)`, contextFor());
    const warned = await validateCommitMessage(accepted, contextFor({ "commit.context_footer": "recommended" }));

    expect(passing).toMatchObject({ verdict: "pass" });
    expect(warned).toMatchObject({ verdict: "pass-with-warnings" });
    expect(passing).not.toHaveProperty("example");
    expect(warned).not.toHaveProperty("example");
  });

  it("prints the example and where the rules are after the errors", async () => {
    const rendered = formatCommitCheckOutcome(await validateCommitMessage("Add ARC", contextFor()));

    expect(rendered.slice(rendered.indexOf("Commit validation FAILED"))).toBe([
      "Commit validation FAILED with 3 error(s) and 0 warning(s)",
      "",
      "A message that would pass:",
      "",
      "docs: add setup instructions",
      "",
      "Context: standalone (documentation)",
      "",
      "The rules are in .arc/system/methods/commit-format.md and .arc/system/methods/commit-footer.md.",
      "This project's settings for them are in .arc/system/arc-config.yml.",
    ].join("\n"));
  });

  it.each([undefined, "contributor"])("prints the example so that a copy of it passes (role: %s)", async role => {
    const context = contextFor({}, role);
    const rendered = formatCommitCheckOutcome(await validateCommitMessage("Add ARC", context));

    const copied = rendered.split("A message that would pass:\n\n")[1]?.split("\n\nThe rules are in")[0] ?? "";

    expect(await validateCommitMessage(copied, context)).toEqual({ kind: "validated", verdict: "pass", findings: [] });
  });

  it("still says where the rules are when no example passes or a setting is invalid", async () => {
    const unmatched = contextFor({ "commit.format": "custom", "commit.custom_pattern": "^[A-Z]+-[0-9]+ .+$" });
    const invalid = contextFor({ "commit.format": "strict" });

    for (const context of [unmatched, invalid]) {
      const rendered = formatCommitCheckOutcome(await validateCommitMessage("Add ARC", context));
      expect(rendered).not.toContain("A message that would pass:");
      expect(rendered).toContain("This project's settings for them are in .arc/system/arc-config.yml.");
    }
  });
});
