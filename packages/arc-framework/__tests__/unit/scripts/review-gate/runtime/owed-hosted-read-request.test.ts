/** a read a launch owes on the pull request: the head it is owed at, whether it reads a fix, and the request that runs it */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { launchOwedReadAt, type ReviewClosure } from "../../../../../src/scripts/review-gate/review-closure-schema.js";
import { laterCodeReadBasis, owesLaterReadOnPullRequest } from "../../../../../src/scripts/review-gate/runtime/review-closure.js";
import { composeOwedHostedReadRequest } from "../../../../../src/scripts/review-gate/runtime/owed-hosted-read-request.js";
import { readReviewLaunchRouting } from "../../../../../src/scripts/review-gate/runtime/review-launch-routing.js";
import { ReviewLaunchBasisSchema } from "../../../../../src/scripts/review-gate/core/review-launch-basis.js";
import { ReviewLaunchRequestSchema } from "../../../../../src/scripts/review-gate/core/review-launch-command-schema.js";

const headSha = "c".repeat(40);
const target = { repository: "owner/repo", pullRequest: 42, headSha };
const owed = { launchId: "5f0c2b8e-3c55-4f43-9a52-2c8f5a0b7d11", headSha, sources: ["codex-pr", "coderabbit-pr"] };
const launch = { schemaVersion: 1, purpose: "follow-up", marks: [], scope: "whole-target" };

const later = "d".repeat(40);
const held = { decisionKey: `sha256:${"e".repeat(64)}` as const, headSha, sources: ["codex-pr"] };
const fixOwed: ReviewClosure["blockers"] = [{ kind: "code-fix-read-owed", launchId: owed.launchId, headSha,
  dispositionSetId: `sha256:${"f".repeat(64)}`, remedy: "Read the fix.",
  laterRead: { kind: "hosted", sources: ["codex-pr"], scope: "whole-target", coverage: "complete" } }];
const closure = (members: Partial<ReviewClosure>): ReviewClosure => ({ blockers: [], retired: [], ...members });

describe("a launch's read owed on the pull request", () => {
  it("belongs to the launch's own head, and a held pass is owed by no launch", () => {
    expect(launchOwedReadAt(owed, headSha)).toEqual(owed);
    expect(launchOwedReadAt(owed, later)).toBeUndefined();
    expect(launchOwedReadAt(held, headSha)).toBeUndefined();
    expect(launchOwedReadAt(undefined, headSha)).toBeUndefined();
  });

  it("runs a fix's or a difference's read as a pass of its own once a launch at that head owes it", () => {
    const comparison = { kind: "difference" as const, trees: ["a".repeat(40), "b".repeat(40)] as [string, string], conflictedPaths: [],
      startingHeadSha: later, currentHeadSha: headSha };
    for (const following of [{ blockers: fixOwed }, { comparison }]) {
      const routed = closure({ ...following, owedOnPullRequest: owed });
      expect(owesLaterReadOnPullRequest(routed, headSha)).toBe(true);
      // the launch chose the reader, so the read is not routed again
      expect(laterCodeReadBasis(routed)).toBeUndefined();
      expect(owesLaterReadOnPullRequest(routed, later)).toBe(false);
      expect(owesLaterReadOnPullRequest(closure({ ...following, owedOnPullRequest: held }), headSha)).toBe(false);
      expect(owesLaterReadOnPullRequest(closure(following), headSha)).toBe(false);
    }
    expect(owesLaterReadOnPullRequest(closure({ owedOnPullRequest: owed }), headSha)).toBe(false);
  });
});

describe("the request for a read owed on the pull request", () => {
  it("validates the owed source order even after configuration turns new code review off", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "arc-owed-launch-route-"));
    onTestFinished(() => rm(cwd, { recursive: true, force: true }));
    const config = join(cwd, ".arc", "system");
    await mkdir(config, { recursive: true });
    await writeFile(join(config, "arc-config.yml"), "review.standard_sources: []\n");
    const request = ReviewLaunchRequestSchema.parse(launch);
    const basis = ReviewLaunchBasisSchema.parse({ kind: "errand", branch: "chore/example",
      owner: { type: "work-item", name: "example", uid: owed.launchId } });
    const sizing = { state: "below-threshold" } as const;
    expect(await readReviewLaunchRouting(cwd, basis, request, sizing, owed.sources))
      .toEqual({ skippedReads: [], owedCodeRead: { sources: owed.sources } });
    expect(await readReviewLaunchRouting(cwd, basis, request, sizing))
      .toEqual({ skippedReads: [{ read: "code", reason: "review-off" }] });
  });

  it("requests the first listed source at the owing launch's head, recording the read as its follow-up", () => {
    expect(composeOwedHostedReadRequest(owed, { target })?.stdin)
      .toEqual({ schemaVersion: 1, target, provider: "codex-pr", coverage: "complete", launch });
  });

  it("keeps what the caller's own request carries", () => {
    const invocation = { mode: "force" as const, sourceId: "coderabbit-pr" };
    expect(composeOwedHostedReadRequest(owed, { schemaVersion: 1, target, provider: "coderabbit-pr", coverage: "complete",
      invocation })?.stdin).toEqual({ schemaVersion: 1, target, provider: "coderabbit-pr", coverage: "complete", invocation, launch });
  });

  it("composes nothing where the follow-up would not record the owed read", () => {
    expect(composeOwedHostedReadRequest(undefined, { target })).toBeUndefined();
    expect(composeOwedHostedReadRequest(owed, { target: { ...target, headSha: "d".repeat(40) } })).toBeUndefined();
    expect(composeOwedHostedReadRequest({ ...owed, sources: ["codex-pr"] }, { target, provider: "coderabbit-pr" }))
      .toBeUndefined();
    expect(composeOwedHostedReadRequest(owed, { target, coverage: "incremental" })).toBeUndefined();
    expect(composeOwedHostedReadRequest({ ...owed, sources: ["delegated-agent"] }, { target })).toBeUndefined();
    expect(composeOwedHostedReadRequest({ decisionKey: `sha256:${"e".repeat(64)}`, headSha, sources: ["codex-pr"] },
      { target })).toBeUndefined();
  });
});
