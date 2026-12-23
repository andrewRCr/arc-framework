/** what a hosted wait reports about the head it waited on, read afresh on each call */
import { describe, expect, it } from "vitest";
import { observeAwaitedHead } from "../../../../../src/scripts/review-gate/hosted/await-checks.js";
import { createHostedHandleFixture } from "../../../../fixtures/hosted-review.js";
import { publishedCheckHost, publishedTarget, pullRequestRun } from "../../../../helpers/github-published-checks.js";

const handle = createHostedHandleFixture({ target: publishedTarget });
const readSettings = async () => ({ "review.checks_await_timeout_seconds": "30", "review.checks_await_initial_poll_interval_seconds": "1" });
const lint = (bucket: "pass" | "pending") => ({ name: "Lint", state: bucket === "pass" ? "SUCCESS" : "IN_PROGRESS", bucket,
  link: "https://github.com/owner/repo/actions/runs/151/job/123" });

describe("the waited head's checks", () => {
  it("reads the required checks of the head it waited on, again on each call", async () => {
    let running = true;
    const runner = publishedCheckHost({ rows: () => [lint(running ? "pending" : "pass")],
      runs: () => [pullRequestRun(running ? { status: "in_progress", conclusion: null } : {})] });
    await expect(observeAwaitedHead(handle, { runner, readSettings })).resolves.toMatchObject({ requiredChecks: "pending" });
    running = false;
    await expect(observeAwaitedHead(handle, { runner, readSettings })).resolves.toMatchObject({ requiredChecks: "green" });
  });

  it("says the checks are unavailable for a head the pull request moved past", async () => {
    const runner = publishedCheckHost({ rows: () => [lint("pass")], runs: () => [pullRequestRun()], head: () => "d".repeat(40) });
    await expect(observeAwaitedHead(handle, { runner, readSettings })).resolves.toMatchObject({ requiredChecks: "unavailable",
      requiredChecksDetail: expect.stringContaining("d".repeat(40)) });
  });

  it("reports the host's own review apart from the checks, and unavailable where it cannot be read", async () => {
    const runner = publishedCheckHost({ rows: () => [lint("pass")], runs: () => [pullRequestRun()] });
    await expect(observeAwaitedHead(handle, { runner, readSettings })).resolves.toMatchObject({ requiredChecks: "green",
      hostReview: { state: "unavailable", detail: expect.stringContaining("graphql") } });
  });
});
