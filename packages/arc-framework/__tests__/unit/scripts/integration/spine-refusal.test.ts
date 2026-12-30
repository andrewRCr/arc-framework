/** Every integration-spine refusal names its failed invariant and one corrective command. */

import { describe, expect, it } from "vitest";

import {
  IntegrationCheckpointResultSchema,
  CHECKPOINT_BLOCKED_REASONS,
  checkpointAmbiguousBaseRemedy,
  checkpointRebaselineRemedy,
  checkpointRemedy,
} from "../../../../src/scripts/integration/checkpoint.js";
import { CHECKPOINT_HOST_REASONS } from "../../../../src/scripts/integration/checkpoint-host-merge.js";
import { createRunConvergenceVerificationAction } from
  "../../../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import {
  IntegrationMergeResultSchema,
  MERGE_REFUSAL_REASONS,
  mergeRemedy,
} from "../../../../src/scripts/integration/merge.js";
import { MergeLockTransitionRequestSchema } from "../../../../src/scripts/review-gate/merge-lock.js";
import { checkpointUnrelatedBaseRemedy, SpineRemedySchema, spineRemedy } from "../../../../src/scripts/integration/spine-refusal.js";
import {
  REVIEW_PRE_PUBLICATION_REFUSAL_CODES,
  ReviewCommandErrorEnvelopeSchema,
  prePublicationRemedy,
  prePublicationTargetRemedy,
} from "../../../../src/scripts/review-gate/core/review-command-envelope.js";

describe("spine refusal remedies", () => {
  it("derives its reason coverage from the refusal schemas", () => {
    expect(CHECKPOINT_BLOCKED_REASONS).toHaveLength(19);
    expect(MERGE_REFUSAL_REASONS).toHaveLength(23);
    expect(REVIEW_PRE_PUBLICATION_REFUSAL_CODES).toHaveLength(12);
    expect(new Set(CHECKPOINT_BLOCKED_REASONS).size).toBe(CHECKPOINT_BLOCKED_REASONS.length);
    expect(new Set(MERGE_REFUSAL_REASONS).size).toBe(MERGE_REFUSAL_REASONS.length);
    expect(CHECKPOINT_BLOCKED_REASONS).toContain("review-closure-open");
    expect(MERGE_REFUSAL_REASONS).toContain("review-closure-open");
    expect(REVIEW_PRE_PUBLICATION_REFUSAL_CODES).toContain("review-closure-open");
    expect(new Set(REVIEW_PRE_PUBLICATION_REFUSAL_CODES).size)
      .toBe(REVIEW_PRE_PUBLICATION_REFUSAL_CODES.length);
  });

  type HostReason = typeof CHECKPOINT_HOST_REASONS[number];
  const stopsOnTheHost = (reason: string): reason is HostReason => CHECKPOINT_HOST_REASONS.some(own => own === reason);

  it("names an invariant and one corrective command for every checkpoint refusal", () => {
    for (const reason of CHECKPOINT_BLOCKED_REASONS) {
      // some refusals answer with something the workUnit-keyed table cannot build. The convergence arm carries a
      // composed action, and an absent ancestor is joined by Git rather than by any `arc` verb. A stop on the host's
      // answer says what that answer found. Each is asserted on its own.
      if (reason === "candidate-convergence-pending" || reason === "base-unrelated" || stopsOnTheHost(reason)) continue;
      const remedy = SpineRemedySchema.parse(checkpointRemedy(reason, "example"));

      expect(remedy.invariant, reason).toMatch(/\.$/u);
      expect(remedy.argv[0], reason).toBe("arc");
      expect(remedy.text, reason).toContain(remedy.invariant);
      expect(remedy.text, reason).toContain(remedy.argv.join(" "));
    }
  });

  it("answers an absent common ancestor with the join no `arc` verb performs", () => {
    const baseOid = "d".repeat(40);
    const remedy = SpineRemedySchema.parse(checkpointUnrelatedBaseRemedy(baseOid));

    expect(remedy.invariant).toMatch(/\.$/u);
    expect(remedy.argv).toEqual(["git", "merge", "--allow-unrelated-histories", baseOid]);
    expect(remedy.text).toContain(remedy.invariant);
    expect(remedy.text).toContain(remedy.argv.join(" "));
  });

  /**
   * The two pairs an ambiguous history can be, each answered by the act that reaches it.
   *
   * Both revisions of the first pair can move, so the merge that collapses two ancestors to one precedes an
   * ordinary resume. The second pair's baseline is pinned and its base is observed, so that merge moves
   * neither, and only a re-pinned baseline changes the shape — which is why neither remedy is the other's.
   */
  it.each([
    [checkpointAmbiguousBaseRemedy("example"), ["arc", "integrate", "checkpoint", "example"]],
    [checkpointRebaselineRemedy("example"), ["arc", "attest", "example", "--new-root"]],
  ])("answers an ambiguous pair with the act that reaches it %#", (composed, argv) => {
    const remedy = SpineRemedySchema.parse(composed);

    expect(remedy.invariant).toMatch(/\.$/u);
    expect(remedy.argv).toEqual(argv);
    expect(remedy.text).toContain(remedy.invariant);
    expect(remedy.text).toContain(remedy.argv.join(" "));
  });

  it("names an invariant and one corrective command for every merge refusal", () => {
    for (const reason of MERGE_REFUSAL_REASONS) {
      // a stop on the host's answer says what that answer found, and is asserted with it
      if (stopsOnTheHost(reason)) continue;
      const remedy = SpineRemedySchema.parse(mergeRemedy(
        reason,
        "example",
        reason === "relock-failed" ? MergeLockTransitionRequestSchema.parse({
            schemaVersion: 1,
            treeRoot: "/candidate",
            target: { repository: "owner/repo", pullRequest: 42, headSha: "a".repeat(40) },
            vehicle: { kind: "work-unit", slug: "example", archiveCadence: "with-integration" },
          })
          : undefined,
        reason === "host-pending" || reason === "merge-outcome-unknown" || reason === "base-observation-changed"
          ? `checkpoint-v1:${"c".repeat(40)}:sha256:${"e".repeat(64)}`
          : undefined,
        reason === "base-reconcile-required" ? { expectedBase: "b".repeat(40), expectedHead: "c".repeat(40) } : undefined,
      ));

      expect(remedy.invariant, reason).toMatch(/\.$/u);
      expect(remedy.argv[0], reason).toBe("arc");
      expect(remedy.text, reason).toContain(remedy.argv.join(" "));
      if (reason === "relock-failed") expect(remedy.stdin).toBeDefined();
    }
  });

  it("names an invariant and one corrective command for every pre-publication refusal", () => {
    for (const code of REVIEW_PRE_PUBLICATION_REFUSAL_CODES) {
      const remedy = SpineRemedySchema.parse(prePublicationRemedy(code, "example"));

      expect(remedy.invariant, code).toMatch(/\.$/u);
      expect(remedy.argv[0], code).toBe("arc");
      expect(remedy.text, code).toContain(remedy.invariant);
      expect(remedy.text, code).toContain(remedy.argv.join(" "));
    }
  });

  it("points a refusal whose own operand never resolved at work-unit discovery", () => {
    const remedy = SpineRemedySchema.parse(prePublicationTargetRemedy());

    expect(remedy.argv).toEqual(["arc", "status", "--project", "--json"]);
    expect(remedy.text).toContain(remedy.invariant);
  });

  it("routes an unexplained delta to the two-step escape rather than a re-attempt that blocks again", () => {
    const checkpoint = checkpointRemedy("candidate-unexplained-delta", "example");
    const prePublication = prePublicationRemedy("candidate-unexplained-delta", "example");

    for (const remedy of [checkpoint, prePublication]) {
      expect(remedy.argv).toEqual(["arc", "attest", "example", "--new-root"]);
      expect(remedy.text).toMatch(/full verification/iu);
    }
  });

  it("interpolates the refused work unit into slug-bearing commands", () => {
    expect(createRunConvergenceVerificationAction("example", "full", {
      reviewedHead: "a".repeat(40),
      nextAction: {
        kind: "continue-pre-publication-review",
        command: "arc review pre-publication example",
        interactionText: "Resume pre-publication review.",
      },
      projectionDisposition: "keep-staged-until-publication",
    }).attestArgv)
      .toEqual([
        "arc", "attest", "example", "--scope", "full",
        "--verification-evidence-ref", "{verificationEvidenceRef}", "--json",
      ]);
    expect(mergeRemedy("head-mismatch", "example").argv)
      .toEqual(["arc", "integrate", "checkpoint", "example"]);
    expect(mergeRemedy(
      "base-currentness-required",
      "example",
      undefined,
      undefined,
      { expectedBase: "b".repeat(40), expectedHead: "c".repeat(40) },
    ).argv).toEqual([
      "arc", "base", "merge",
      "--expected-base", "b".repeat(40),
      "--expected-head", "c".repeat(40),
    ]);
    expect(prePublicationRemedy("corrupt-state", "example").argv)
      .toEqual(["arc", "review", "pre-publication", "example"]);
  });

  it("renders argv with shell-safe quoting while retaining structured arguments", () => {
    const remedy = spineRemedy("The target is exact.", "Retry", [
      "arc", "review", "status", "--target", "owner's target with spaces", ]);

    expect(remedy.argv[4]).toBe("owner's target with spaces");
    expect(remedy.text).toContain("'owner'\"'\"'s target with spaces'");
  });

  it("rejects a checkpoint refusal envelope carrying no remedy", () => {
    expect(() => IntegrationCheckpointResultSchema.parse({
      schemaVersion: 1,
      mode: "integrate-checkpoint",
      workUnit: "example",
      state: "blocked",
      nextAction: "stop",
      reason: "candidate-missing",
      payload: { workUnit: "example" },
    })).toThrow();
  });

  it("rejects a merge refusal envelope carrying no remedy", () => {
    expect(() => IntegrationMergeResultSchema.parse({
      schemaVersion: 1,
      mode: "integrate-merge",
      workUnit: "example",
      state: "invalidated",
      nextAction: "checkpoint",
      reason: "head-mismatch",
      payload: {},
    })).toThrow();
  });

  it("rejects a base-reconcile continuation that is not bound to its published coordinates", () => {
    expect(() => IntegrationMergeResultSchema.parse({
      schemaVersion: 1,
      mode: "integrate-merge",
      workUnit: "example",
      state: "invalidated",
      nextAction: "reconcile-base",
      reason: "base-currentness-required",
      detail: "The host requires the current base.",
      coordinates: {
        approvedTarget: {
          repository: "owner/repo",
          pullRequest: 42,
          baseRef: "main",
          headRef: "feat/example",
          headSha: "c".repeat(40),
        },
        observedTarget: null,
        observedBaseOid: "b".repeat(40),
      },
      remedy: mergeRemedy("base-currentness-required", "example"),
      payload: {},
    })).toThrow(/exact observed base and approved head/iu);
  });

  it("rejects a pre-publication refusal envelope carrying no remedy", () => {
    const refusal = {
      schemaVersion: 1,
      mode: "review-pre-publication",
      diagnostics: [],
      error: { code: "corrupt-state", message: "the durable record is unreadable" },
    };

    expect(() => ReviewCommandErrorEnvelopeSchema.parse(refusal)).toThrow();
    expect(ReviewCommandErrorEnvelopeSchema.parse({
      ...refusal,
      remedy: prePublicationRemedy("corrupt-state", "example"),
    })).toMatchObject({ remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
  });

  it("leaves the other review-family refusal envelopes unchanged", () => {
    expect(ReviewCommandErrorEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-reduce",
      diagnostics: [],
      error: { code: "corrupt-state", message: "the durable record is unreadable" },
    })).toMatchObject({ mode: "review-reduce" });
    expect(() => ReviewCommandErrorEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-reduce",
      diagnostics: [],
      error: { code: "candidate-unexplained-delta", message: "the Candidate is stale" },
    })).toThrow();
  });
});
