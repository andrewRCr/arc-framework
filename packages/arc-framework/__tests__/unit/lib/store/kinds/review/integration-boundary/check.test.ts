import { describe, expect, it } from "vitest";
import { checkReviewIntegrationBoundary } from "../../../../../../../src/lib/store/kinds/review/integration-boundary/check.js";
import { OwnerIdentitySchema, StoreRecordSchema, recordReferences } from "../../../../../../../src/lib/store/index.js";
import { ruleView } from "../../../../../../helpers/store/rule-view.js";
import { boundaryV1Fixture, boundaryV2Fixture } from "../../../../../../fixtures/review-boundary.js";

import { canonicalDigest } from "../../../../../../../src/lib/kernel/index.js";
import { deriveReviewReadinessBinding } from "../../../../../../../src/lib/store/kinds/review/integration-boundary/readiness.js";
import { reviewDecisionKey } from "../../../../../../../src/lib/store/kinds/review/decision/key.js";
import { extraPassDecision } from "../../../../../../fixtures/review-decision.js";
import { reviewEvidenceRootSelectionKey } from "../../../../../../../src/lib/store/kinds/review/evidence-root-selection/key.js";

const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "example" });
async function check(value: unknown) {
  return checkReviewIntegrationBoundary({ reference: recordReferences["review/integration-boundary"](owner),
    next: { content: JSON.stringify(value), fields: value }, observations: [], writer: { kind: "verb", verb: "review-resolve" },
    before: ruleView(), after: ruleView() });
}
describe("publication boundary write check", () => {
  it("refuses retained version one on write and admits current version two", async () => {
    expect(await check(boundaryV1Fixture())).toEqual(expect.arrayContaining([
      expect.objectContaining({ rule: "review.integration-boundary.version",
        remedy: expect.objectContaining({ argv: ["arc", "review", "pre-publication", boundaryV1Fixture().workUnit] }) }),
    ]));
    expect(await check(boundaryV2Fixture())).toEqual([]);
  });
});

it("refuses a singleton publication claim after its selected evidence root changes", async () => {
  const ownerUid = "11111111-1111-4111-8111-111111111111";
  const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "example", uid: ownerUid });
  const [first, second] = [canonicalDigest("first"), canonicalDigest("second")].sort();
  const selector = { schemaVersion: 1, producerId: "producer", outcomeKey: "outcome", resultDigest: canonicalDigest("result"),
    roots: [first, second], selectedRoot: first, decidedBy: "owner", decidedAt: "2026-10-19T13:00:00Z", reason: "Resolve competing roots" };
  const reference = recordReferences["review/evidence-root-selection"](owner, reviewEvidenceRootSelectionKey(owner, selector.producerId));
  const selection = (selectedRoot: unknown) => StoreRecordSchema.parse({ reference, version: "fact", formatVersion: 1,
    placement: { kind: "active" }, conflicts: [], content: JSON.stringify({ ...selector, selectedRoot }) });
  const previous = deriveReviewReadinessBinding({ subjectOwner: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: ownerUid },
    singletonFacts: [selection(first)], inFlight: [] });
  if (previous.status !== "complete") throw new Error(previous.condition);
  const boundary = {
    schemaVersion: 3, mode: "integration-boundary", workUnit: owner.name, ownerUid, headSha: "a".repeat(40),
    locus: "publication-claimed", reservation: null, readinessBinding: previous.digest,
    nextAction: { kind: "continue-publication", command: "arc publish example", interactionText: "Continue publication." },
  };
  const check = (selectedRoot: unknown) => checkReviewIntegrationBoundary({
    reference: recordReferences["review/integration-boundary"](owner), next: { content: JSON.stringify(boundary), fields: boundary },
    observations: [], writer: { kind: "verb", verb: "publish" }, before: ruleView([selection(first)]),
    after: ruleView([selection(selectedRoot)]),
  });
  expect(await check(first)).toEqual([]);
  expect(await check(second)).toEqual([expect.objectContaining({ rule: "review.integration-boundary.publication-readiness" })]);
});

it("refuses a ready write when a decision is added to its proposed durable view", async () => {
  const ownerUid = "11111111-1111-4111-8111-111111111111";
  const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "example", uid: ownerUid });
  const subjectOwner = { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: ownerUid } as const;
  const readiness = deriveReviewReadinessBinding({ singletonFacts: [], subjectOwner, inFlight: [] });
  if (readiness.status !== "complete") throw new Error(readiness.condition);
  const headSha = "a".repeat(40);
  const extra = extraPassDecision();
  const decision = { ...extra, subject: { lineage: { ...subjectOwner, headSha }, headSha, subjectDigest: null } };
  const stored = StoreRecordSchema.parse({ reference: recordReferences["review/decision"](owner, reviewDecisionKey(decision)),
    version: "new", content: JSON.stringify(decision), formatVersion: 1, conflicts: [], placement: { kind: "active" } });
  const ready = { schemaVersion: 3, mode: "integration-boundary", workUnit: owner.name, ownerUid, headSha,
    locus: "publication-ready", readinessBinding: readiness.digest, reservation: null,
    nextAction: { kind: "publish", command: "arc publish example", interactionText: "Publish." } };
  const observed = await checkReviewIntegrationBoundary({
    reference: recordReferences["review/integration-boundary"](owner), next: { content: JSON.stringify(ready), fields: ready },
    observations: [], writer: { kind: "verb", verb: "review-pre-publication" }, before: ruleView(), after: ruleView([stored]),
  });
  expect(observed).toEqual([expect.objectContaining({ rule: "review.integration-boundary.publication-readiness" })]);
});
