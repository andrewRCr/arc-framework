/** Checkpoint approval from live pull-request checks. */
import { expect, it } from "vitest";
import { checkpointIntegration } from "../../../../src/scripts/integration/checkpoint.js";
import { observeRequiredChecks } from "../../../../src/scripts/review-gate/checks-await.js";
import { createGhRequiredChecksPort } from "../../../../src/scripts/review-gate/hosts/github/checks-await.js";
import { checkpointDependencies } from "../../../helpers/integration-checkpoint.js";
import { publishedCheckHost, publishedTarget, pullRequestRun } from "../../../helpers/github-published-checks.js";

function checkpoint(host: ReturnType<typeof publishedCheckHost>) {
  const deps = checkpointDependencies(), readDrift = deps.readDrift, composeReady = deps.composeReady;
  deps.readDrift = async workUnit => {
    const drift = await readDrift(workUnit);
    if (drift.verdict !== "reconcile") throw new Error("expected healthy drift");
    return { ...drift, movement: "disjoint", overlap: { status: "available", substantivePaths: [], regenerablePaths: [] } };
  };
  deps.composeReady = async input => {
    const result = await composeReady(input);
    const checks = await observeRequiredChecks(publishedTarget, {
      port: createGhRequiredChecksPort(host, publishedTarget.headSha),
      signal: new AbortController().signal, waitForFirstReport: async () => {},
    });
    if (checks.state === "stale-target" || checks.state === "target-mismatch") throw new Error("head moved");
    return { ...result, statusSummary: { ...result.statusSummary, requiredChecks: checks.state,
      requiredChecksDetail: "detail" in checks ? checks.detail : undefined, checkEvidence: checks.checks } };
  };
  return checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, deps);
}

it("holds approval while the head's checks have not reported and resumes when the pull request runs", async () => {
  let reports = false;
  const host = publishedCheckHost({ runs: () => reports ? [pullRequestRun()] : [] });
  await expect(checkpoint(host)).resolves.toMatchObject({
    state: "blocked", detail: "This head's checks have not reported.",
  });
  reports = true;
  await expect(checkpoint(host)).resolves.toMatchObject({
    state: "ready", nextAction: "request-approval", payload: {
      statusSummary: { requiredChecks: "green", checkEvidence: [{ name: "CI", witness: { ...publishedTarget, event: "pull_request" } }] },
    },
  });
});
