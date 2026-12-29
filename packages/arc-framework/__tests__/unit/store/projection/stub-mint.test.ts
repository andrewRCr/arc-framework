/** a new work item's metadata file is laid from the version its creation wrote, whatever landed on the record since */
import { expect, it } from "vitest";
import { createCountingStore } from "../../../helpers/store/counting-store.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { seed, success, update } from "../../../helpers/store/suite-tools.js";
import { readMintedProjectionBasis } from "../../../../src/lib/store/projection/stub-mint.js";

it("looks for the created version by name once another write has landed", async () => {
  const fixture = createReferenceFixture();
  const created = await seed(fixture, fixture.reference("work-item/meta"));
  success(await fixture.store.write(update(fixture, created)));
  const counted = createCountingStore(fixture.store);
  const root = { store: counted.store, checkout: ".", context: { verb: "save" as const } };
  expect(await readMintedProjectionBasis(root, { reference: created.reference, version: created.version }))
    .toMatchObject({ kind: "basis", content: created.content });
  expect(counted.observations().filter(call => call.operation === "history").map(call => call.input))
    .toEqual([{ reference: created.reference, through: { version: created.version } }]);
});
