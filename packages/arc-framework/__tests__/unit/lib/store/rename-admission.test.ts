/** Rename admission passes a fixed before view to its planner. */
import { expect, it, onTestFinished, vi } from "vitest";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { seed } from "../../../helpers/store/suite-tools.js";
import { checkPreparedRename } from "../../../../src/lib/store/rename-admission.js";
import * as rename from "../../../../src/lib/store/lifecycle-rename.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";

it("replays rename planning through individual reads even when the before store offers batches", async () => {
  const fixture = createReferenceFixture();
  const reference = fixture.reference("work-item/meta");
  const prior = await seed(fixture, reference, fixture.content(reference));
  const name = SlugSchema.parse("renamed");
  const next = { ...prior, reference: { ...prior.reference, owner: { ...prior.reference.owner, name } } };
  const before = Object.assign(fixture.store, {
    readMany: async () => [], lookupSlugs: async () => [],
  });
  const after = { read: async () => ({ status: "ok" as const, result: next }),
    list: before.list.bind(before), lookup: before.lookup.bind(before) };
  const planner = vi.spyOn(rename, "planStoreRename").mockRejectedValueOnce(new Error("End of rename planning test."));
  onTestFinished(() => { planner.mockRestore(); });
  const rules = await checkPreparedRename({ reference: prior.reference, writer: { kind: "verb", verb: "rename" },
    before, after, prior: { content: prior.content }, next: { content: next.content, fields: undefined }, observations: [] });
  expect(rules).toMatchObject([{ condition: "End of rename planning test." }]);
  expect(planner).toHaveBeenCalledTimes(1);
  const view = planner.mock.calls[0]?.[0];
  expect(view).toBeDefined();
  expect(view).not.toHaveProperty("readMany");
  expect(view).not.toHaveProperty("lookupSlugs");
});
