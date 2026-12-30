/** the design copy's text and the boundary a singleton claims at the copy's commit */
import { expect, it } from "vitest";
import { recordReferences, RecordVersionSchema } from "../../../../../src/lib/store/identity.js";
import { prepareNativePublicationClaim } from "../../../../../src/lib/store/kinds/review/integration-boundary/publication.js";
import { deriveReviewReadinessBinding } from "../../../../../src/lib/store/kinds/review/integration-boundary/readiness.js";
import { SingletonPublicationBoundarySchema } from "../../../../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { createSingletonStandardReviewReservation } from "../../../../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { boundaryAtPublishedHead, composeDesignCopy } from "../../../../../src/scripts/review-gate/runtime/singleton-publication-copy.js";
import { createLifecycleHarness } from "../../../../helpers/store/lifecycle-harness.js";

const version = RecordVersionSchema.parse("record:1");
const reviewed = "a".repeat(40);
const copied = "c".repeat(40);
const ownerUid = "11111111-1111-4111-8111-111111111111";
const obligation = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: "standard-review/v1", rubricDigest: `sha256:${"d".repeat(64)}` } as const;

function ready(reserved: boolean, readinessBinding = `sha256:${"b".repeat(64)}`) {
  return SingletonPublicationBoundarySchema.parse({ schemaVersion: 3, mode: "integration-boundary", locus: "publication-ready",
    workUnit: "example", ownerUid, headSha: reviewed, readinessBinding, reservation: reserved ? createSingletonStandardReviewReservation({
      ownerUid, repository: "owner/repo", headSha: reviewed, sourceId: "codex-pr", sources: ["codex-pr"], obligation }) : null,
    nextAction: { kind: "publish", command: "arc publish example", interactionText: "Publish the design unit." } });
}

it("copies a spec as it is and a layered design as its PRD then its RFC", () => {
  expect(composeDesignCopy([{ part: "spec", version, content: "# Spec\n" }])).toBe("# Spec\n");
  expect(composeDesignCopy([{ part: "prd", version, content: "# PRD" }, { part: "rfc", version, content: "# RFC\n\n" }]))
    .toBe("# PRD\n\n# RFC\n");
});

it("pins a reserved hosted review to the copy's commit and leaves the reviewed head's boundary as it is", () => {
  const boundary = ready(true);
  if (boundary.locus !== "publication-ready") throw new Error("Expected a ready boundary");
  expect(boundaryAtPublishedHead(boundary, reviewed)).toBe(boundary);
  const published = boundaryAtPublishedHead(boundary, copied);
  expect(SingletonPublicationBoundarySchema.parse(published)).toEqual({ ...boundary, headSha: copied,
    reservation: createSingletonStandardReviewReservation({ ownerUid, repository: "owner/repo", headSha: copied,
      sourceId: "codex-pr", sources: ["codex-pr"], obligation }) });
  const unreserved = ready(false);
  if (unreserved.locus !== "publication-ready") throw new Error("Expected a ready boundary");
  expect(boundaryAtPublishedHead(unreserved, copied)).toEqual({ ...unreserved, headSha: copied });
});

it("claims the copy's commit over readiness stored at the reviewed head only when it names that head", async () => {
  const h = createLifecycleHarness();
  const { owner } = (await h.seedMeta("example")).reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected an exact design unit");
  const binding = deriveReviewReadinessBinding({ singletonFacts: [], inFlight: [],
    subjectOwner: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid } });
  if (binding.status !== "complete") throw new Error(binding.condition);
  const stored = { ...ready(false, binding.digest), ownerUid: owner.uid };
  const seeded = await h.seed(recordReferences["review/integration-boundary"](owner), JSON.stringify(stored));
  const claim = SingletonPublicationBoundarySchema.parse({ ...stored, headSha: copied, locus: "publication-claimed",
    nextAction: { kind: "continue-publication", command: "git push -u origin feat/example", interactionText: "Push it." } });
  const input = { store: h.store, cwd: "/unavailable", owner, expectedVersion: seeded.version, boundary: claim,
    readReadinessBinding: async () => ({ status: "complete" as const, digest: binding.digest }) };
  await expect(prepareNativePublicationClaim(input)).rejects.toMatchObject({
    condition: "The stored publication boundary does not name this design unit and head." });
  await expect(prepareNativePublicationClaim({ ...input, reviewedHead: reviewed })).resolves.toMatchObject({ action: "put",
    content: expect.stringContaining(`"headSha":"${copied}"`) });
});
