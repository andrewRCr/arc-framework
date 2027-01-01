/** What a settled stack says of its reviews when the caller named a source. */
import { expect, it } from "vitest";
import { settledStackDetail } from "../../../../src/scripts/review-gate/status-judgment.js";

it.each([
  { named: "codex-pr", says: "Settled. `delegated-agent` settled the review of #41, #43; `coderabbit-pr` settled the review of #42. "
    + "Naming `codex-pr` does not reopen a settled review." },
  { named: "delegated-agent", says: "Settled. `coderabbit-pr` settled the review of #42. Naming `delegated-agent` does not reopen a settled review." },
  { named: undefined, says: "Settled." },
])("names each source other than $named with the pull requests whose review it settled", ({ named, says }) => {
  expect(settledStackDetail("Settled.", [{ pullRequest: 41, settledBy: "delegated-agent" }, { pullRequest: 42, settledBy: "coderabbit-pr" },
    { pullRequest: 43, settledBy: "delegated-agent" }, { pullRequest: 44 }], named)).toBe(says);
});
