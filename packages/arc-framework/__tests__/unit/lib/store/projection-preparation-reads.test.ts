/** Projection preparation selects through individually observed and checked results. */
import { expect, it, onTestFinished, vi } from "vitest";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { newPersonalAdmission } from "../../../helpers/store/projection/admission-request.js";
import { seed } from "../../../helpers/store/suite-tools.js";
import { planProjectionWrite } from "../../../../src/lib/store/projection/admission-planner.js";
import * as selection from "../../../../src/lib/store/projection/admission-selection.js";
import * as preparation from "../../../../src/lib/store/projection/preparation-view.js";
import { createKindRegistry } from "../../../../src/lib/store/registry.js";
import { StoreRefusalError, type StoreRefusal } from "../../../../src/lib/store/refusal.js";
import { revalidateLifecycleRecords } from "../../../../src/lib/work-unit/prepared-lifecycle-write.js";

it("omits batches from the view that records preparation evidence", async () => {
  const fixture = createReferenceFixture();
  const record = await seed(fixture, fixture.reference("personal/document"), "Observed content.\n");
  const before = Object.assign(fixture.store, { readMany: async () => [], lookupSlugs: async () => [] });
  const view = preparation.createProjectionPreparationView(before, "sha1");
  expect(view.store).not.toHaveProperty("readMany");
  expect(view.store).not.toHaveProperty("lookupSlugs");
  expect(await view.store.read({ reference: record.reference })).toMatchObject({ status: "ok" });
  expect(view.observations()).toEqual([{ reference: record.reference, expected: { version: record.version, conflicts: [] } }]);
});

it("checks each result through the selector view and throws on a later native refusal", async () => {
  const fixture = createReferenceFixture();
  const first = await seed(fixture, fixture.reference("personal/document", "first"), "First content.\n");
  const second = await seed(fixture, fixture.reference("personal/document", "second"), "Second content.\n");
  const refusal: StoreRefusal = { code: "state-unresolvable", class: "recoverable", reference: second.reference,
    historyRefs: [], condition: "The second record cannot be read.", remedy: { text: "Restore its history." } };
  const view = preparation.createProjectionPreparationView(fixture.store, "sha1");
  const read = vi.fn(async ({ reference }: Parameters<typeof view.store.read>[0]) => reference === second.reference
    ? { status: "refused" as const, refusal } : view.store.read({ reference }));
  const readMany = vi.fn(async () => []), lookupSlugs = vi.fn(async () => []);
  const prepared = vi.spyOn(preparation, "createProjectionPreparationView").mockReturnValueOnce({
    ...view, store: { ...view.store, read, readMany, lookupSlugs },
  });
  const select = vi.spyOn(selection, "selectProjectionAdmissionSubject").mockImplementationOnce(async store => {
    expect(store).not.toHaveProperty("readMany");
    expect(store).not.toHaveProperty("lookupSlugs");
    const checked = revalidateLifecycleRecords(store, [first, second]);
    await expect(checked).rejects.toBeInstanceOf(StoreRefusalError);
    await checked;
    return { status: "ok", result: first.reference };
  });
  onTestFinished(() => { select.mockRestore(); prepared.mockRestore(); });
  const request = newPersonalAdmission(fixture.reference("personal/working-memory"), "Proposed content.\n");
  expect(await planProjectionWrite(fixture.store, request, createKindRegistry())).toEqual({ status: "refused", refusal });
  expect(read.mock.calls).toEqual([[{ reference: first.reference }], [{ reference: second.reference }]]);
  expect(readMany).not.toHaveBeenCalled();
  expect(lookupSlugs).not.toHaveBeenCalled();
});
