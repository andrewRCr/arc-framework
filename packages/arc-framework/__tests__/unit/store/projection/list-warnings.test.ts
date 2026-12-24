/** a save's own writes go in its result, and every write that result cannot hold becomes a notice */
import { expect, it } from "vitest";
import type { Store } from "../../../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences, RecordVersionSchema } from "../../../../src/lib/store/identity.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../../../src/lib/store/limits.js";
import { recordListWrite, takeSavedListWarnings } from "../../../../src/lib/store/projection/list-warnings.js";
import { beginProjectionCommand } from "../../../../src/lib/store/projection/process-state.js";
import type { WriteResult } from "../../../../src/lib/store/write.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { fillingIn } from "../../../helpers/filling-lists.js";

const OWN = "/checkouts/own", SIBLING = "/checkouts/sibling";
const store: Store = createReferenceFixture().store;
const landed = (bytes: number): WriteResult => ({ reference: recordReferences["personal/inbox"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" })),
  version: RecordVersionSchema.parse("v"), bytes, conflicts: [] });
const named = (notices: readonly string[]) => fillingIn({ warnings: notices.map(reason => ({ code: "list-filling", reason })) }).map(({ bytes }) => bytes);

it("holds a save's own writes for its result, and prints a sibling checkout's and any that land once it has answered", () => {
  const full = PROJECTED_RECORD_MAX_BYTES, state = beginProjectionCommand();
  state.command = { store, checkout: OWN, mode: "save" };
  recordListWrite(OWN, landed(full - 1));
  recordListWrite(SIBLING, landed(full - 2));
  expect(named(state.notices)).toEqual([full - 2]);
  expect(named(takeSavedListWarnings().map(({ reason }) => reason))).toEqual([full - 1]);
  recordListWrite(OWN, landed(full - 3));
  expect(named(state.notices)).toEqual([full - 2, full - 3]);
  expect(takeSavedListWarnings()).toEqual([]);
});

it("prints any other command's write at once", () => {
  const state = beginProjectionCommand();
  state.command = { store, checkout: OWN, mode: "write-back" };
  recordListWrite(OWN, landed(PROJECTED_RECORD_MAX_BYTES));
  expect(named(state.notices)).toEqual([PROJECTED_RECORD_MAX_BYTES]);
});
