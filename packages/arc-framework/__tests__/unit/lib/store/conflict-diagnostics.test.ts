/** the commands named for a conflicted design unit follow where its record sits */
import { expect, it } from "vitest";
import { describeConflictExit } from "../../../../src/lib/store/conflict-diagnostics.js";
import { RecordReferenceSchema } from "../../../../src/lib/store/identity.js";

const uid = "36c46f30-0bee-4913-8e16-1a12cd05dfdf", first = "72196b45-962c-40d1-816c-a68bcbb6c9e3", second = "0f3c8b8a-3c35-4506-8b08-00d02651ffe4";
const conflict = (key: string, owner: object = { type: "work-item", name: "design", uid }) =>
  RecordReferenceSchema.parse({ owner, kind: "work-item/conflict-record", key });
const archived = { kind: "completed", quarter: "2026-q4", sequence: "01" } as never;

const token = (key: string) => `work-item/work-item/design/${key}`;
const discard = (key: string) => `arc store conflict ${uid} work-item/conflict-record ${key} --discard`;

it("offers an archived unit's other versions two ways out, naming every one", () => {
  expect(describeConflictExit({ conflicts: [conflict(first), conflict(second)], placement: archived })).toBe("The unit is archived."
    + ` View both versions: arc status --conflicts ${token(first)}; arc status --conflicts ${token(second)}.`
    + ` To keep the archive as it is, run ${discard(first)}; ${discard(second)} and arc sync.`
    + ` To change it, run arc edit on its meta file, make the change, then run arc save --resolve ${token(first)}; arc save --resolve ${token(second)} and arc sync.`);
});

it.each([
  { placement: { kind: "active" }, place: "the unit's own checkout", gone: ` If no checkout holds the unit, keep any text you need, run ${discard(first)},`
    + " arc sync and arc materialize design, then edit the file there." },
  { placement: { kind: "backlog", commitment: "planned" }, place: "the primary checkout", gone: "" },
])("asks for a chosen result when the unit is $placement.kind, where its file can be edited", ({ placement, place, gone }) => {
  expect(describeConflictExit({ conflicts: [conflict(first)], placement: placement as never })).toBe(
    `View both versions: arc status --conflicts ${token(first)}. In ${place}, edit its meta file to the result you want,`
    + ` then run arc save --resolve ${token(first)} and arc sync.${gone}`);
});

it("names no command when a conflict lacks its owner's UID", () => {
  expect(describeConflictExit({ conflicts: [conflict(first), conflict(second, { type: "work-item", name: "design" })], placement: archived })).toBe("");
});
