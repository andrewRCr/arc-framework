import { describe, expect, it } from "vitest";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../../../../src/lib/store/identity.js";
import { ungroupedInFlightMark } from "../../../../src/lib/store/projection/ungrouped-in-flight.js";

const owner = (name: string) => OwnerIdentitySchema.parse({ type: "work-item", name });
const held = (...references: RecordReference[]) => Object.fromEntries(references.map((reference, at) =>
  [`.arc/active/in-flight/held-${at}.md`, { kind: "record", reference }]));
const remedy = (entries: ReturnType<typeof held>, path: string) => ungroupedInFlightMark(entries, path)?.remedy.text;

describe("ungroupedInFlightMark", () => {
  it("names the Errands folder for an Errand holding an inbound list", () => {
    const entries = held(recordReferences["work-item/inbound"](owner("repair")), recordReferences["work-item/description"](owner("repair")));
    expect(remedy(entries, ".arc/active/in-flight/repair/inbound-repair.md"))
      .toBe("Move it to `.arc/active/in-flight/errands/repair/inbound-repair.md`, then run the command again.");
  });

  it("names the design units folder for a unit holding an inbound list, keeping nested paths", () => {
    const entries = held(recordReferences["work-item/inbound"](owner("beta")), recordReferences["work-item/meta"](owner("beta")));
    expect(remedy(entries, ".arc/active/in-flight/beta/notes/extra.txt"))
      .toBe("Move it to `.arc/active/in-flight/design-units/beta/notes/extra.txt`, then run the command again.");
  });

  it("names both groups when the index holds nothing for the folder", () => {
    expect(remedy({}, ".arc/active/in-flight/gamma/new.txt")).toBe("Move it to the work item's folder under "
      + "`.arc/active/in-flight/design-units/` or `.arc/active/in-flight/errands/`, then run the command again.");
  });

  it("leaves grouped paths and paths outside the in-flight folders alone", () => {
    for (const path of [".arc/active/in-flight/design-units/beta/notes-beta.md", ".arc/active/in-flight/errands/repair/x.md",
      ".arc/active/current/notes-current.md", ".arc/active/in-flight/loose.md"]) expect(ungroupedInFlightMark({}, path)).toBeNull();
  });
});
