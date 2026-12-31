/** a list is reported once landed writes leave it over 80% of the size cap, by the name commands take */
import { describe, expect, it } from "vitest";
import { fillingListWarnings } from "../../../../src/lib/store/filling-lists.js";
import { OwnerIdentitySchema, recordReferences, RecordVersionSchema, type RecordReference } from "../../../../src/lib/store/identity.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../../../src/lib/store/limits.js";
import type { WriteResult } from "../../../../src/lib/store/write.js";
import { FILLING_LINE, fillingIn } from "../../../helpers/filling-lists.js";

const uid = "00000000-0000-4000-8000-000000000001", full = PROJECTED_RECORD_MAX_BYTES;
const personal = recordReferences["personal/inbox"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }));
const project = recordReferences["project-inbox/inbox"](OwnerIdentitySchema.parse({ type: "project", name: "project" }));
const unit = (name: string) => OwnerIdentitySchema.parse({ type: "work-item", name, uid });
const landed = (reference: RecordReference, bytes?: number): WriteResult => ({ reference, version: RecordVersionSchema.parse("v"), conflicts: [], ...(bytes === undefined ? {} : { bytes }) });
const filling = (...writes: WriteResult[]) => fillingIn({ warnings: fillingListWarnings({ writes }) });

describe("a list that is filling up", () => {
  it("is reported from the first byte over 80% of the cap", () => {
    expect(filling(landed(project, FILLING_LINE))).toEqual([]);
    expect(filling(landed(project, FILLING_LINE + 1))).toEqual([{ list: "project", bytes: FILLING_LINE + 1 }]);
  });

  it("is told how full it is, what comes next, and how to make room", () => {
    expect(fillingListWarnings({ writes: [landed(project, 900_000)] })).toEqual([{ code: "list-filling",
      reason: `The list project is 85% full: it holds 900000 of the ${full} bytes that one list can hold, and a write that would take it past that is refused. `
        + "Make room before then: `arc inbox project` lists its entries, `arc route` moves one elsewhere, and `arc entry remove` removes one." }]);
  });

  it("is told how to make room in the project's direction document with the commands that take it", () => {
    const direction = recordReferences["project-vector/direction"](project.owner);
    expect(fillingListWarnings({ writes: [landed(direction, 900_000)] })).toEqual([{ code: "list-filling",
      reason: `The project's direction document is 85% full: it holds 900000 of the ${full} bytes that one list can hold, and a write that would take it past that is refused. `
        + "Make room before then: `arc direction` shows its items, `arc direction tidy` removes each entry whose work has all shipped, and `arc entry remove --from project-direction` removes any other." }]);
  });

  it("is told so of a person's own direction document too, with the commands that act on that one", () => {
    const [warning] = fillingListWarnings({ writes: [landed(recordReferences["user-vector/direction"](personal.owner), 900_000)] });
    expect(warning?.reason).toMatch(/^Your own direction document is 85% full: [^]*`arc direction --personal` shows [^]*`arc direction tidy` [^]*`arc entry remove --from personal-direction` removes any other\.$/u);
    expect(warning?.reason).not.toContain("project");
  });

  it("goes by the name a command takes for it, which is the UID where a design unit shares the name of a list", () => {
    const inbound = recordReferences["work-item/inbound"];
    expect(filling(landed(personal, full), landed(project, full), landed(inbound(unit("target")), full)).map(({ list }) => list)).toEqual(["personal", "project", "target"]);
    expect(["personal", "project", "project-direction", "personal-direction"].flatMap(name => filling(landed(inbound(unit(name)), full))).map(({ list }) => list)).toEqual([uid, uid, uid, uid]);
  });

  it("is judged by the last of several writes to it", () => {
    expect(filling(landed(personal, full), landed(personal, 10))).toEqual([]);
    expect(filling(landed(personal, full), landed(personal, full - 1))).toEqual([{ list: "personal", bytes: full - 1 }]);
  });
});

it("reports no other record, no write of unknown size, and nothing where nothing landed", () => {
  expect(filling(landed(recordReferences["work-item/description"](unit("fix")), full), landed(recordReferences["work-item/meta"](unit("target")), full), landed(personal))).toEqual([]);
  expect([fillingListWarnings(null), fillingListWarnings(undefined)]).toEqual([[], []]);
});
