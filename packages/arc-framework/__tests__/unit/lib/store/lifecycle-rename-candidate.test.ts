/** Rename uses stored Candidate ownership even when legacy metadata has no publication field. */
import { expect, it } from "vitest";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { candidateFixture } from "../../../helpers/store/tracked-write-fixture.js";
import { readStoreRenameSubject } from "../../../../src/lib/store/lifecycle-rename.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { SingletonPublicationBoundarySchema } from "../../../../src/lib/store/kinds/review/integration-boundary/singleton.js";

it.each(["Active", "Shipped"] as const)("refuses an attested %s owner without changing its records, then admits rename after removal", async state => {
  const h = createReviewHarness();
  const primary = await h.seedMeta("example", { state, currentWorkflow: state === "Shipped" ? null : "process-task-loop" },
    state === "Shipped" ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } : { kind: "active" });
  const candidate = await h.seedCandidate(primary.reference.owner, candidateFixture());
  const version = lifecycleSuccess(await h.store.version());
  const request = { primary, operand: "example", targetSlug: "renamed" };
  expect(await readStoreRenameSubject(h.store, request)).toMatchObject({ status: "refused",
    refusal: { condition: expect.stringContaining("Candidate publication state"), remedy: { text: expect.any(String) } } });
  expect(lifecycleSuccess(await h.store.version())).toBe(version);
  lifecycleSuccess(await h.store.write({ action: "remove", reference: candidate.reference, expected: candidate.version,
    provenance: { verb: "remove-candidate", lifecycleAction: "edit" } }));
  expect(await readStoreRenameSubject(h.store, request)).toMatchObject({ status: "ok", result: { primary, resuming: false } });
});

it("refuses an owner whose publication boundary names it without a Candidate, then admits rename after removal", async () => {
  const h = createReviewHarness();
  const primary = await h.seedMeta("example", { state: "Active" }, { kind: "active" });
  const { owner } = primary.reference;
  if (owner.type !== "work-item") throw new Error("expected a design unit");
  const boundary = await h.seed(recordReferences["review/integration-boundary"](owner), JSON.stringify(SingletonPublicationBoundarySchema.parse({
    schemaVersion: 3, mode: "integration-boundary", locus: "review-pending", workUnit: owner.name, ownerUid: owner.uid,
    headSha: "a".repeat(40), readinessBinding: null, reservation: null,
    nextAction: { kind: "continue-review", command: "arc review pre-publication example", interactionText: "Complete the review." },
  })));
  const request = { primary, operand: "example", targetSlug: "renamed" };
  expect(await readStoreRenameSubject(h.store, request)).toMatchObject({ status: "refused",
    refusal: { condition: expect.stringContaining("publication boundary"), remedy: { text: expect.any(String) } } });
  lifecycleSuccess(await h.store.write({ action: "remove", reference: boundary.reference, expected: boundary.version,
    provenance: { verb: "remove-boundary", lifecycleAction: "edit" } }));
  expect(await readStoreRenameSubject(h.store, request)).toMatchObject({ status: "ok", result: { primary, resuming: false } });
});
