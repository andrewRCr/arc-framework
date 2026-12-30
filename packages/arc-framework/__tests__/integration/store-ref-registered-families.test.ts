/** the store's own answers to whose a record is, asked about each family that has a ref */
import { describe, expect, it } from "vitest";
import { createRefStore } from "../../src/lib/store/create.js";
import { FAMILY_IDS, FAMILY_REGISTRY, KIND_SHAPES, OwnerIdentitySchema, familyOf, type FamilyId, type KindId } from "../../src/lib/store/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { seed, success } from "../helpers/store/suite-tools.js";

const withRef = FAMILY_IDS.filter(family => FAMILY_REGISTRY[family].ref !== null);
/** families with a ref of their own, which leaves out the two whose records stand inside another family's */
const holders = withRef.filter(family => "pattern" in (FAMILY_REGISTRY[family].ref ?? {}));
const recordsOf = (family: FamilyId) => (Object.keys(KIND_SHAPES) as KindId[]).filter(kind => familyOf(kind) === family && !kind.endsWith("/conflict-record"));

async function fixture(family: FamilyId) {
  const f = await createRefFixture(), kind = recordsOf(family)[0];
  if (kind === undefined) throw new Error(`Expected a record kind of ${family}`);
  if (family !== "project-registry") await seed(f, f.reference("project-registry/identity"));
  return { ...f, kind, record: await seed(f, f.reference(kind)) };
}

describe.each(withRef)("a record of the %s family", family => {
  it("is listed as its owner's", async () => {
    const f = await fixture(family), listing = success(await f.store.list({ family }));
    expect(listing).toMatchObject({ status: "complete", missed: false, diagnostics: [] });
    const { owner } = f.record.reference;
    expect(owner.type).toBe(KIND_SHAPES[f.kind].owner);
    if (owner.type === "project") expect(owner.uid).toMatch(/^[0-9a-f-]{36}$/u);
    expect(listing.status === "complete" && listing.records.map(({ reference }) => reference)).toContainEqual(f.record.reference);
  });
});

describe.each(holders)("the ref of the %s family", family => {
  it("is listed for this project alone where the project owns its records", async () => {
    const f = await fixture(family), { owner } = f.record.reference;
    if (owner.type !== "project") return;
    const other = OwnerIdentitySchema.parse({ ...owner, uid: "00000000-0000-4000-8000-000000000099" });
    expect(await f.store.list({ family, owner: other })).toMatchObject({ status: "refused", refusal: { code: "identity-mismatch",
      expected: { kind: expect.stringMatching(new RegExp(`^${family}/`, "u")), owner: other } } });
    expect(await f.store.list({ family, owner })).toMatchObject({ status: "ok", result: { status: "complete" } });
  });

  it("is measured for growth, unless its records end with their work", async () => {
    const f = await fixture(family), { ref } = expandStoredPath(f.record.reference, { registry: f.ports.registry });
    const measured = success(await f.store.maintain()).measurements?.map(each => each.ref);
    expect(measured?.includes(ref)).toBe(FAMILY_REGISTRY[family].retention === "permanent");
  });

  it("can keep a saved version for a record of its owner", async () => {
    const f = await fixture(family), { registry } = f.ports;
    const singleton = recordsOf(family).find(kind => KIND_SHAPES[kind].key === null);
    if (singleton === undefined || registry === undefined) return;
    const store = createRefStore({ ...f.ports, registry: { ...registry, [singleton]: { ...registry[singleton], anchorFields: ["at"] } } });
    expect((await store.version()).status).toBe("ok");
  });
});
