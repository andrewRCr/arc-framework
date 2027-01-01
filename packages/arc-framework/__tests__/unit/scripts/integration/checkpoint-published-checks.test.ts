/** Checkpoint approval from live pull-request checks. */
import { expect, it } from "vitest";
import { checkpointIntegration } from "../../../../src/scripts/integration/checkpoint.js";
import { HEAD_CHECKS_UNREPORTED_NOTE as unreported, observeRequiredChecks } from "../../../../src/scripts/review-gate/checks-await.js";
import { createGhRequiredChecksPort } from "../../../../src/scripts/review-gate/hosts/github/checks-await.js";
import { createGhHostHoldPorts } from "../../../../src/scripts/review-gate/hosts/github/host-hold-ports.js";
import { rereadHeadChecks } from "../../../../src/scripts/review-gate/hosts/github/published-check-observation.js";
import { checkpointDependencies, checkSummary } from "../../../helpers/integration-checkpoint.js";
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
    const readChecks = async () => {
      const later = await rereadHeadChecks(publishedTarget, host);
      return { checkReading: later, summary: checkSummary(later) };
    };
    return { ...result, readChecks, statusSummary: { ...result.statusSummary, ...checkSummary(checks),
      hostReview: { state: "approval-required" } } };
  };
  deps.hostMerge = { openPorts: head => createGhHostHoldPorts(host, head), readMergeLock: async () => "none" };
  return checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, deps);
}

it("asks for approval with a note where it finds no required status check and the head's checks have not reported", async () => {
  const host = publishedCheckHost({ runs: () => [] });
  const result = await checkpoint(host);
  expect(result).toMatchObject({
    state: "ready", nextAction: "request-approval", payload: {
      statusSummary: { requiredChecks: "unreported", requiredChecksDetail: unreported, checkEvidence: [] },
      interlockSurface: { machineEvidence: { state: "exceptions" } },
    },
  });
  if (result.state !== "ready") throw new Error("expected a ready checkpoint");
  expect(result.payload.interlockSurface.machineEvidence.text).toContain(`- Required checks: The host allows the merge. ${unreported}`);
});

it("holds approval while a configured required check has not reported and resumes when the pull request runs", async () => {
  let reports = false;
  const host = publishedCheckHost({
    contexts: ["CI"],
    rows: () => reports ? [{ name: "CI", state: "SUCCESS", bucket: "pass",
      link: "https://github.com/owner/repo/actions/runs/151/job/123" }] : [],
    runs: () => reports ? [pullRequestRun()] : [],
    mergeState: () => reports ? "clean" : "blocked",
  });
  await expect(checkpoint(host)).resolves.toMatchObject({
    state: "blocked", reason: "host-rules-unmet", payload: { verdict: "held", findings: [{ kind: "check-unfinished" }] },
    remedy: { argv: ["arc", "integrate", "checkpoint", "example"] },
    reviewFacts: { hostReview: { state: "approval-required" } },
  });
  reports = true;
  await expect(checkpoint(host)).resolves.toMatchObject({
    state: "ready", nextAction: "request-approval", payload: {
      statusSummary: { requiredChecks: "green", checkEvidence: [{ name: "CI", witness: { ...publishedTarget, event: "pull_request" } }] },
    },
  });
});
