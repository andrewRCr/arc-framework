import { expect, it } from "vitest";
import { decodeReviewIntegrationBoundary } from "../../../../../../../src/lib/store/kinds/review/integration-boundary/parser.js";
import { prepareNativePublicationClaim } from "../../../../../../../src/lib/store/kinds/review/integration-boundary/publication.js";
import { deriveReviewReadinessBinding } from "../../../../../../../src/lib/store/kinds/review/integration-boundary/readiness.js";
import { SingletonPublicationBoundarySchema } from "../../../../../../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { recordReferences } from "../../../../../../../src/lib/store/identity.js";
import { createLifecycleHarness } from "../../../../../../helpers/store/lifecycle-harness.js";

it("decodes a publication boundary bound to the singleton generation and head", () => {
  const boundary = {
    schemaVersion: 3, mode: "integration-boundary", locus: "publication-ready",
    workUnit: "example", ownerUid: "11111111-1111-4111-8111-111111111111",
    headSha: "a".repeat(40), readinessBinding: `sha256:${"b".repeat(64)}`,
    reservation: null,
    nextAction: { kind: "publish", command: "arc publish example", interactionText: "Publish the design unit." },
  };
  expect(decodeReviewIntegrationBoundary(JSON.stringify(boundary))).toEqual({ success: true, data: boundary });
});

it("prepares a native singleton claim and refuses it after live readiness changes", async () => {
  const h = createLifecycleHarness();
  const { owner } = (await h.seedMeta("example")).reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected an exact design unit");
  const binding = deriveReviewReadinessBinding({ singletonFacts: [], inFlight: [],
    subjectOwner: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid } });
  if (binding.status !== "complete") throw new Error(binding.condition);
  const ready = {
    schemaVersion: 3, mode: "integration-boundary", locus: "publication-ready", workUnit: owner.name,
    ownerUid: owner.uid, headSha: "a".repeat(40), readinessBinding: binding.digest, reservation: null,
    nextAction: { kind: "publish", command: "arc publish example", interactionText: "Publish the design unit." },
  };
  const { version } = await h.seed(recordReferences["review/integration-boundary"](owner), JSON.stringify(ready));
  const claimed = { ...ready, locus: "publication-claimed",
    nextAction: { kind: "continue-publication", command: "arc publish example", interactionText: "Continue publication." } };
  const input = { store: h.store, cwd: "/unavailable", owner, expectedVersion: version, boundary: SingletonPublicationBoundarySchema.parse(claimed),
    readReadinessBinding: async () => ({ status: "complete" as const, digest: ready.readinessBinding }) };
  await expect(prepareNativePublicationClaim(input)).resolves.toMatchObject({ action: "put", expected: version,
    content: expect.stringContaining('"locus":"publication-claimed"') });
  await expect(prepareNativePublicationClaim({ ...input,
    readReadinessBinding: async () => ({ status: "complete", digest: `sha256:${"c".repeat(64)}` }) }))
    .rejects.toMatchObject({ remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
});
