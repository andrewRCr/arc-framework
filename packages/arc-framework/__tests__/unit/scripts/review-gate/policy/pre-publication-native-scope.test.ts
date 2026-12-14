import { expect, it, vi } from "vitest";

import { createReviewDecisionPort } from "../../../../../src/lib/store/kinds/review/decision/access.js";
import { createReviewTarget } from "../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import {
  composePrePublicationReviewRequest,
  type PrePublicationCompositionDependencies,
} from "../../../../../src/scripts/review-gate/policy/pre-publication-request.js";
import { resolveNativeExtraPassJudgment } from "../../../../../src/scripts/review-gate/runtime/native-extra-pass.js";
import { resolveNativeReviewTerminus } from "../../../../../src/scripts/review-gate/runtime/native-terminus.js";
import { prepareNativeReviewTerminus } from "../../../../../src/scripts/review-gate/runtime/native-terminus-write.js";
import { createReviewHarness } from "../../../../helpers/store/review-harness.js";

const HEAD = "a".repeat(40);
const REPOSITORY = "arc-framework/example";
const CANDIDATE_ID: `sha256:${string}` = `sha256:${"c".repeat(64)}`;
const assurance = { workContext: "work-unit", workClass: "Heavy" } as const;
const activity = { selfReview: true, frontlineReview: false };
const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
  repositoryId: REPOSITORY, baseRef: "main", diffBaseSha: "c".repeat(40), diffBaseTree: "d".repeat(40), headSha: HEAD,
  headTree: "e".repeat(40) });
async function nativeFixture() {
  const h = createReviewHarness(), owner = (await h.seedMeta("example")).reference.owner;
  const facts = { decisions: createReviewDecisionPort(h.store, owner), readProjectId: async () => REPOSITORY };
  const now = "2026-10-31T12:00:00Z";
  const dependencies: PrePublicationCompositionDependencies = {
    stateOffBranch: true,
    resultReader: { readResult: vi.fn(async () => { throw new Error("unexpected result read"); }) },
    dispositionStore: { readDispositionRecord: vi.fn(async () => null) },
    readResponsePerformance: vi.fn(async () => null),
    confirmIncrementalApplicability: vi.fn(async () => "applicable" as const),
    confirmPriorProducerApplicability: vi.fn(async () => "applicable" as const),
    readCandidate: vi.fn(async () => ({ status: "current" as const, candidateId: CANDIDATE_ID, headSha: HEAD,
      subjectDigest: `sha256:${"d".repeat(64)}` as const, implementationChanged: false,
      convergenceVerification: "satisfied" as const, convergenceScope: null, lineageHeadShas: [HEAD] })),
    readAssurance: vi.fn(async () => ({ status: "resolved" as const, assurance, activity })),
    resolveTarget: vi.fn(async () => ({ status: "resolved" as const,
      target: { repository: REPOSITORY, pullRequest: null, headSha: HEAD } })),
    readReservationTarget: vi.fn(async (_workUnit, singleton) => ({ status: "resolved" as const,
      target: { kind: "pinned-head" as const, ...singleton } })),
    readDeliveryReviewTargets: vi.fn(async () => ({ status: "absent" as const })),
    deriveImmutableTarget: vi.fn(async () => ({ status: "resolved" as const, target })),
    readOwnerTerminusAuthority: vi.fn(async () => ({ status: "authorized" as const, ownerIdentity: "andrew" })),
    readLaneProgress: vi.fn(async () => ({ status: "recorded" as const, completedPasses: 2, completePasses: 2, attempts: [] })),
    readLanePolicy: vi.fn(async () => ({ sources: ["codex-pr"], maxPasses: 2 })),
    resolveExtraPassJudgment: async context => (await resolveNativeExtraPassJudgment({ ...context, facts,
      repositoryId: context.repositoryId ?? REPOSITORY, actor: "andrew", now })).judgment,
    resolveNativeTerminus: async context => resolveNativeReviewTerminus({ facts, ...context }),
    prepareNativeTerminusDecision: async context => prepareNativeReviewTerminus({ facts, ...context, now }),
  };
  const listDecisions = async () => {
    const listing = await facts.decisions.list();
    if (listing.status !== "complete") throw new Error(listing.reason);
    return listing.records;
  };
  return { h, dependencies, listDecisions };
}

const grants = [
  ["ceilingOverride", { exhaustedPassCount: 2, nextPass: 3 }, "ceiling"],
  ["additionalPassAuthorization", { headSha: HEAD, precedingProducerId: "producer-2", completedPasses: 2, nextPass: 3 },
    "additional"],
] as const;

it.each(grants)("records the standard %s and terminus, then composes with both on re-entry",
  async (field, grant, precondition) => {
    const { h, dependencies, listDecisions } = await nativeFixture();
    const pending = await composePrePublicationReviewRequest({ workUnit: "example", lanes: {
      standard: { [field]: grant, terminus: { mode: "owner-accepted" } },
    } }, dependencies);

    expect(pending, JSON.stringify(pending)).toMatchObject({ status: "composed", request: { selfReview: "pending" },
      terminusDecision: { key: expect.stringMatching(/^sha256:/u), put: { action: "put" } } });
    expect((await listDecisions()).map(({ value }) => value)).toEqual([expect.objectContaining({ lane: "standard",
      choice: expect.objectContaining({ kind: "extra-pass", passCount: 2, precondition: expect.objectContaining({
        kind: precondition }) }) })]);
    if (pending.status !== "composed" || pending.terminusDecision?.put === undefined) return;
    await h.store.write({ ...pending.terminusDecision.put, provenance: { verb: "review", lifecycleAction: "edit" } });

    const resumed = await composePrePublicationReviewRequest({ workUnit: "example",
      selfReview: "settled" }, dependencies);
    expect(resumed, JSON.stringify(resumed)).toMatchObject({ status: "composed", request: { standard: {
      [field]: { nextPass: 3, decisionKey: expect.stringMatching(/^sha256:/u) },
      terminus: { kind: "owner-accepted", completedPasses: 2, decisionKey: pending.terminusDecision.key },
    } } });
  });
