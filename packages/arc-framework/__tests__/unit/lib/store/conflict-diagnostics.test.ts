/** the commands named for a conflicted design unit follow where its record sits */
import { expect, it } from "vitest";
import { describeConflictExit } from "../../../../src/lib/store/conflict-diagnostics.js";
import { RecordReferenceSchema } from "../../../../src/lib/store/identity.js";

const uid = "36c46f30-0bee-4913-8e16-1a12cd05dfdf", first = "72196b45-962c-40d1-816c-a68bcbb6c9e3", second = "0f3c8b8a-3c35-4506-8b08-00d02651ffe4";
const conflict = (key: string, owner: object = { type: "work-item", name: "design", uid }) =>
  RecordReferenceSchema.parse({ owner, kind: "work-item/conflict-record", key });
const archived = { kind: "completed", quarter: "2026-q4", sequence: "01" } as never;

it("sends an archived unit's other versions to inspection and discard, naming every one and the way to correct the archive", () => {
  const text = describeConflictExit({ conflicts: [conflict(first), conflict(second)], placement: archived });
  expect(text).toContain(`arc store conflict ${uid} work-item/conflict-record ${first}; arc store conflict ${uid} work-item/conflict-record ${second}`);
  expect(text).toMatch(/Keep any text you still need, run the same command with --discard, then arc sync\..*arc edit and arc save/u);
  expect(text).not.toContain("--resolve");
});

it.each([
  { placement: { kind: "active" }, place: "In the unit's own checkout, edit" },
  { placement: { kind: "backlog", commitment: "planned" }, place: "In any checkout, edit" },
])("asks for a chosen result when the unit is $placement.kind, where its file can be edited, never a discard", ({ placement, place }) => {
  const text = describeConflictExit({ conflicts: [conflict(first)], placement: placement as never });
  expect(text).toContain(place);
  expect(text).toContain(`arc status --conflicts work-item/work-item/design/${first}`);
  expect(text).toContain(`arc save --resolve work-item/work-item/design/${first} and arc sync`);
  expect(text).not.toContain("--discard");
});

it("names no command when a conflict lacks its owner's UID", () => {
  expect(describeConflictExit({ conflicts: [conflict(first), conflict(second, { type: "work-item", name: "design" })], placement: archived })).toBe("");
});
