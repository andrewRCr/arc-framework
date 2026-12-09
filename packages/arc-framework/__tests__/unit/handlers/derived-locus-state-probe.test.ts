import { describe, expect, it, onTestFinished, vi } from "vitest";

import { projectDeliveryEntryCorrection, readDerivedLocusStateSnapshot } from
  "../../../src/handlers/derived-locus-state-probe.js";
import type { DeliveryEntryInspectionResult } from
  "../../../src/lib/delivery/entry-inspection.js";
import type { DeliveryCorrectionProjection } from
  "../../../src/lib/locus/subject-meta.js";
import * as evidence from "../../../src/lib/locus/derived-evidence.js";
import { revalidateLifecycleRecords } from "../../../src/lib/work-unit/prepared-lifecycle-write.js";
import { createReferenceFixture } from "../../helpers/store/reference-fixture.js";
import { seed } from "../../helpers/store/suite-tools.js";

const EXPECTED_CORRECTION_BY_ENTRY_STATUS = {
  "not-applicable": "none",
  "authoring-required": "none",
  "canonicalize-provisional": "none",
  "validate-canonical": "none",
  "resume-bound": "none",
  "correction-routing-required": "authoring-required",
  "review-fix-verification-required": "scoped-verification-required",
  "candidate-renewal-required": "candidate-renewal-required",
  "candidate-verification-required": "verification-required",
  "correction-route-ambiguous": "refused",
  "continue-publication": "none",
  "resolve-delivery-status": "none",
  "reopen-permitted": "none",
  "reopen-bound": "none",
  refused: "refused",
} as const satisfies Record<
  DeliveryEntryInspectionResult["status"],
  DeliveryCorrectionProjection["status"]
>;

describe("delivery-entry correction projection", () => {
  it.each(Object.entries(EXPECTED_CORRECTION_BY_ENTRY_STATUS))(
    "projects %s to %s",
    (entryStatus, correctionStatus) => {
      const recommendedActionText = `Remedy ${entryStatus}.`;
      const projected = projectDeliveryEntryCorrection({
        status: entryStatus as DeliveryEntryInspectionResult["status"],
        recommendedActionText,
      });

      expect(projected).toEqual(correctionStatus === "refused"
        ? { status: "refused", message: recommendedActionText }
        : { status: correctionStatus });
    },
  );
});

it("revalidates one record at a time at the pinned version and stops at the first refusal", async () => {
  const fixture = createReferenceFixture();
  const first = await seed(fixture, fixture.reference("personal/document", "first"), "First at the pin.\n");
  const third = await seed(fixture, fixture.reference("personal/document", "third"), "Also at the pin.\n");
  const stateVersion = await fixture.settle();
  const second = await seed(fixture, fixture.reference("personal/document", "second"), "Written after the pin.\n");
  const readMany = vi.fn(async () => []), lookupSlugs = vi.fn(async () => []);
  const store = Object.assign(fixture.store, { readMany, lookupSlugs });
  const read = vi.spyOn(store, "read");
  const acquire = vi.spyOn(evidence, "acquireDerivedLocusEvidence").mockImplementationOnce(async ({ io }) => {
    if (io.store === undefined) throw new Error("Missing the snapshot store");
    expect(io.store).not.toHaveProperty("readMany");
    expect(io.store).not.toHaveProperty("lookupSlugs");
    const result = await revalidateLifecycleRecords(io.store, [first, second, third]);
    expect(result).toMatchObject({ status: "refused", refusal: { code: "not-found", reference: second.reference } });
    return { kind: "error", code: "git-topology-unavailable", message: "End of pinned evidence test." };
  });
  onTestFinished(() => { acquire.mockRestore(); });
  const exec = vi.fn(async () => { throw new Error("Unexpected Git call"); });
  await expect(readDerivedLocusStateSnapshot({ cwd: "/unused", store, identity: "test-user",
    baseBranch: "main", archiveCadence: "manual", exec }, async () => stateVersion)).rejects.toThrow("End of pinned evidence test.");
  expect(read.mock.calls).toEqual([[{ reference: first.reference, asOf: stateVersion }], [{ reference: second.reference, asOf: stateVersion }]]);
  expect(readMany).not.toHaveBeenCalled();
  expect(lookupSlugs).not.toHaveBeenCalled();
  expect(exec).not.toHaveBeenCalled();
});
