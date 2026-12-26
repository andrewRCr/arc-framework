/** the checkpoint states the review facts it read, and which an earlier exit left unread */
import { describe, expect, it } from "vitest";
import type { IntegrationCheckpointDependencies } from "../../../../src/scripts/integration/checkpoint.js";
import { runIntegrationCheckpoint } from "../../../../src/scripts/integration/checkpoint-reconcile.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import type { HostReviewStatus } from "../../../../src/scripts/review-gate/host-review.js";
import { checkpointDependencies } from "../../../helpers/integration-checkpoint.js";
import { unavailableBaseDrift } from "../../../../src/lib/git/base-distance.js";

type Drift = Awaited<ReturnType<IntegrationCheckpointDependencies["readDrift"]>>;

const oid = (character: string): string => character.repeat(40);
const KEY = `sha256:${"7".repeat(64)}` as const;
const CHANGES_REQUESTED: HostReviewStatus = { state: "changes-requested",
  blockingReviews: [{ reviewId: 7, author: "reviewer", commitSha: oid("c"), submittedAt: "2026-12-01T00:00:00Z" }] };

/** a published singleton at a clean base, whose closure and host review the case sets */
function singleton(closure: ReviewClosure, hostReview: HostReviewStatus = { state: "clear" },
  requiredChecks: "green" | "pending" = "green"): IntegrationCheckpointDependencies {
  const deps = checkpointDependencies();
  const readDrift = deps.readDrift;
  return { ...deps, boundarySchemaVersion: 2,
    readDrift: async workUnit => ({ ...await readDrift(workUnit), verdict: "clean", movement: "disjoint" }) as Drift,
    readCandidate: async () => { throw new Error("a singleton reads no Candidate"); },
    readClosure: async () => closure,
    readLandingReads: async () => null,
    readLandingFixes: async () => [{ fixId: "fix-after-publication", shippedOutcomeChanged: true, addsDeferral: false }],
    readSingleton: async () => ({ readBoundary: async head => ({ composeReady: async (lifecycle, approvedBase) => ({
      approvedHead: head, approvedBase, requirementSummary: { conclusion: "satisfied", requirements: [] },
      statusSummary: { lifecycle, requiredChecks, hostReview,
        ...(requiredChecks === "pending" ? { checkEvidence: [{ name: "build", state: "pending" as const }] } : {}),
        changeRequest: { repository: "owner/repo",
        pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: head, state: "open" } },
    }) }) }) };
}

const run = (deps: IntegrationCheckpointDependencies) => runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, deps);

describe("the checkpoint's review facts", () => {
  it("states closure, the comparison's verdict, the host's own review and the fixes that change the landing at a ready head", async () => {
    const result = await run(singleton({ blockers: [], retired: [], comparison: { kind: "carries" } }, CHANGES_REQUESTED));
    expect(result).toMatchObject({ state: "ready", reviewFacts: {
      closure: { state: "closed" }, comparison: { state: "read", verdict: "carries" }, heldPass: { state: "none" },
      hostReview: CHANGES_REQUESTED,
      landingFixes: { state: "read", fixes: [{ fixId: "fix-after-publication", shippedOutcomeChanged: true, addsDeferral: false }] },
    } });
  });

  it("states a pass held on the pull request at a ready head", async () => {
    const result = await run(singleton({ blockers: [], retired: [], comparison: { kind: "none" },
      owedOnPullRequest: { decisionKey: KEY, headSha: oid("c"), sources: ["delegated-agent"] } }));
    expect(result).toMatchObject({ state: "ready", reviewFacts: {
      comparison: { state: "read", verdict: "none" }, heldPass: { state: "held", decisionKey: KEY, owed: "on-pull-request" } } });
  });

  it("states an open closure and its held pass, and leaves the host's review and the fixes unevaluated", async () => {
    const result = await run(singleton({ retired: [], blockers: [{ kind: "additional-pass-owed", headSha: oid("c"),
      decisionKey: KEY, remedy: "Run the held pass, then retry." }] }));
    expect(result).toMatchObject({ state: "blocked", reason: "review-closure-open", reviewFacts: {
      closure: { state: "open", blockers: ["additional-pass-owed"] }, comparison: { state: "not-compared" },
      heldPass: { state: "held", decisionKey: KEY, owed: "now" },
      hostReview: { state: "unevaluated" }, landingFixes: { state: "unevaluated" } } });
  });

  it.each(["checks pending", "later policy read failed"] as const)("retains observed review facts when %s", async stop => {
    const hostReview = { state: "approval-required" } as const;
    const deps = singleton({ blockers: [], retired: [], comparison: { kind: "carries" } }, hostReview,
      stop === "checks pending" ? "pending" : "green");
    if (stop === "later policy read failed") deps.resolveMergeMethod = async () => { throw new Error("Merge policy is unavailable."); };
    const result = await run(deps);
    expect(result).toMatchObject({ state: "blocked", reason: "composition-unavailable",
      coordinates: { observedBaseOid: oid("b"), observedHeadOid: oid("c") },
      remedy: { argv: ["arc", "integrate", "checkpoint", "example"], text: expect.not.stringContaining("Candidate") },
      reviewFacts: { closure: { state: "closed" }, comparison: { state: "read", verdict: "carries" },
        heldPass: { state: "none" }, hostReview, landingFixes: { state: "unevaluated" } } });
  });

  it("says every fact is unevaluated where the checkpoint stopped before reading closure", async () => {
    const deps = singleton({ blockers: [], retired: [] });
    deps.readDrift = async () => unavailableBaseDrift("fetch-timeout", "main", "The fetch was bounded at 30 s.");
    const result = await run(deps);
    expect(result).toMatchObject({ state: "blocked", reason: "drift-unavailable", reviewFacts: {
      closure: { state: "unevaluated", detail: expect.stringContaining("before") }, comparison: { state: "unevaluated" },
      heldPass: { state: "unevaluated" }, hostReview: { state: "unevaluated" }, landingFixes: { state: "unevaluated" } } });
  });
});
