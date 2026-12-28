/** the command a published singleton's checkpoint names while its reserved or owed hosted review is still owed */
import { describe, expect, it } from "vitest";
import { owedHostedReadRemedy, singletonHostedReviewRemedy } from "../../../../src/scripts/integration/checkpoint-hosted-remedy.js";
import type { HostedReservationDischarge } from "../../../../src/scripts/review-gate/policy/hosted-reservation-support.js";
import { createHostedHandleFixture } from "../../../fixtures/hosted-review.js";

const target = { repository: "owner/repo", pullRequest: 42, headSha: "c".repeat(40) };
const owed: HostedReservationDischarge = { discharged: false, detail: "The reserved hosted source `codex-pr` has produced no verdict-bearing review.",
  nextSource: "codex-pr", requestCoverage: "complete" };

describe("the remedy for a singleton's owed hosted review", () => {
  it("requests the reserved read where no request was made, carrying the request it takes", () => {
    expect(singletonHostedReviewRemedy(owed, target)).toMatchObject({
      argv: ["arc", "review", "hosted", "request", "-"],
      stdin: { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete" },
    });
    expect(singletonHostedReviewRemedy({ ...owed, invocation: { mode: "force", sourceId: "codex-pr" } }, target))
      .toMatchObject({ stdin: { invocation: { mode: "force", sourceId: "codex-pr" } } });
  });

  it("awaits a pending request by the handle it was given", () => {
    const awaitAction = { schemaVersion: 1 as const, handle: createHostedHandleFixture({ provider: "codex-pr", target }) };
    expect(singletonHostedReviewRemedy({ ...owed, awaitAction }, target)).toEqual(expect.objectContaining({
      argv: ["arc", "review", "hosted", "await", "-"], stdin: awaitAction }));
  });

  it("names no hosted command for a discharged reservation, or one whose next step is not a hosted read", () => {
    expect(singletonHostedReviewRemedy({ ...owed, discharged: true }, target)).toBeUndefined();
    expect(singletonHostedReviewRemedy({ ...owed, localResumeAction: { schemaVersion: 1, operationId: "local-read" } }, target))
      .toBeUndefined();
    expect(singletonHostedReviewRemedy({ ...owed, applicabilityAuthority: "decision-required" }, target)).toBeUndefined();
    expect(singletonHostedReviewRemedy({ ...owed, nextSource: "delegated-agent" }, target)).toBeUndefined();
    expect(singletonHostedReviewRemedy({ ...owed, requestCoverage: "incremental" }, target)).toBeUndefined();
  });
});

describe("the remedy for the read a singleton's closure owes on its pull request", () => {
  const launchId = "5f0c2b8e-3c55-4f43-9a52-2c8f5a0b7d11";
  const blocker = { launchId, headSha: target.headSha, kind: "code-read-owed" as const, remedy: "Run the owed review." };
  const closure = { blockers: [blocker], retired: [], owedOnPullRequest: { launchId, headSha: target.headSha, sources: ["codex-pr"] } };
  const changeRequest = { repository: target.repository, changeRequest: target.pullRequest };

  it("requests the owed read on the checkpoint's change request, as a follow-up of the launch that owes it", () => {
    expect(owedHostedReadRemedy(closure, changeRequest, target.headSha)).toMatchObject({
      argv: ["arc", "review", "hosted", "request", "-"],
      stdin: { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete",
        launch: { schemaVersion: 1, purpose: "follow-up", marks: [] } },
    });
  });

  it("names the status that asks for the approval where the review limit is used up", () => {
    const approvalAt = { headRef: "feat/landed-unit" };
    const remedy = owedHostedReadRemedy(closure, changeRequest, target.headSha, { sources: ["codex-pr"], approvalAt });
    expect(remedy).toMatchObject({ argv: ["arc", "review", "status", "--target", expect.any(String)] });
    expect(JSON.parse(remedy?.argv.at(-1) ?? "")).toEqual({ repository: target.repository, headRef: approvalAt.headRef, headSha: target.headSha });
    expect(remedy).not.toHaveProperty("stdin");
  });

  it("names no request while another blocker comes first, or where the read is owed at an earlier head", () => {
    const pending = { launchId: "6a1d3c9f-4d66-4a54-8b63-3d9a6b1c8e22", headSha: target.headSha, kind: "code-read-pending" as const,
      requestId: `sha256:${"a".repeat(64)}` as const, remedy: "Finish the pending hosted look with arc review hosted await." };
    expect(owedHostedReadRemedy({ ...closure, blockers: [pending, blocker] }, changeRequest, target.headSha)).toBeUndefined();
    expect(owedHostedReadRemedy(closure, changeRequest, "d".repeat(40))).toBeUndefined();
    expect(owedHostedReadRemedy(undefined, changeRequest, target.headSha)).toBeUndefined();
  });
});
