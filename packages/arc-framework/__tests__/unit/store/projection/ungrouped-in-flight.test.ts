import { describe, expect, it } from "vitest";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../../../../src/lib/store/identity.js";
import { ungroupedInFlightMark } from "../../../../src/lib/store/projection/ungrouped-in-flight.js";

const owner = (name: string) => OwnerIdentitySchema.parse({ type: "work-item", name });
const IN_FLIGHT = ".arc/active/in-flight";
type Entries = Parameters<typeof ungroupedInFlightMark>[0];
const record = (reference: RecordReference) => ({ kind: "record", reference });
const remedy = (entries: Entries, path: string) => ungroupedInFlightMark(entries, path)?.remedy.text;

const repair = owner("repair"), beta = owner("beta");
const errand = { [`${IN_FLIGHT}/errands/repair/errand-repair.md`]: record(recordReferences["work-item/description"](repair)) };
const unit = { [`${IN_FLIGHT}/design-units/beta/meta-beta.md`]: record(recordReferences["work-item/meta"](beta)) };

describe("ungroupedInFlightMark", () => {
  const carry = (grouped: string) => `Carry its edit into \`${grouped}\`, where the projection lays the current version with any `
    + "change saved elsewhere, then delete it here and run the command again.";

  it("names carrying an edit to a held record into its group, for a unit as for an Errand", () => {
    const shared = `${IN_FLIGHT}/beta/shared.txt`, inbound = `${IN_FLIGHT}/repair/inbound-repair.md`;
    expect(remedy({ ...unit, [shared]: record(recordReferences["work-item/companion"](beta, "shared.txt")) }, shared))
      .toBe(carry(`${IN_FLIGHT}/design-units/beta/shared.txt`));
    expect(remedy({ ...errand, [inbound]: record(recordReferences["work-item/inbound"](repair)) }, inbound))
      .toBe(carry(`${IN_FLIGHT}/errands/repair/inbound-repair.md`));
  });

  it("names carrying a new file's content into a record already laid at its grouped path", () => {
    const grouped = `${IN_FLIGHT}/design-units/beta/notes-beta.md`;
    expect(remedy({ ...unit, [grouped]: record(recordReferences["work-item/notes"](beta)) }, `${IN_FLIGHT}/beta/notes-beta.md`))
      .toBe(carry(grouped));
  });

  it("names moving a new file into a unit's group, keeping nested paths", () => {
    expect(remedy(unit, `${IN_FLIGHT}/beta/notes/extra.txt`))
      .toBe(`Move it to \`${IN_FLIGHT}/design-units/beta/notes/extra.txt\`, then run the command again.`);
  });

  it("sends a new file for an Errand, refused before or not, to the Errand's own checkout", () => {
    const path = `${IN_FLIGHT}/repair/inbound-repair.md`;
    const text = "A new file for an Errand is added from the Errand's own checkout: copy it there, then delete it here.";
    expect(remedy(errand, path)).toBe(text);
    expect(remedy({ ...errand, [path]: { kind: "ownerless" } }, path)).toBe(text);
  });

  it("names both groups when the index holds no record telling the work item's kind", () => {
    const both = `Move it to the work item's folder under \`${IN_FLIGHT}/design-units/\` or \`${IN_FLIGHT}/errands/\`, `
      + "then run the command again.";
    expect(remedy({}, `${IN_FLIGHT}/gamma/new.txt`)).toBe(both);
    const inbound = `${IN_FLIGHT}/repair/inbound-repair.md`;
    expect(remedy({ [inbound]: record(recordReferences["work-item/inbound"](repair)) }, inbound)).toBe(both);
  });

  it("leaves grouped paths and paths outside the in-flight folders alone", () => {
    for (const path of [`${IN_FLIGHT}/design-units/beta/notes-beta.md`, `${IN_FLIGHT}/errands/repair/x.md`,
      ".arc/active/current/notes-current.md", `${IN_FLIGHT}/loose.md`]) expect(ungroupedInFlightMark({}, path)).toBeNull();
  });
});
