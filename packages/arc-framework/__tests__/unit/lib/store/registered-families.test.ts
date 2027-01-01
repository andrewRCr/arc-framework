/** every part of a checkout, and of what names a ref, that decides whose a record is, asked about each family that has a
 * ref. `store-ref-registered-families.test.ts` asks the store itself. */
import { dirname, posix } from "node:path";
import { describe, expect, it } from "vitest";
import { reportHandoffTripwires } from "../../../../src/lib/handoff/tripwires.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { identifyArcFileAddress } from "../../../../src/lib/layout/index.js";
import { FAMILY_IDS, KIND_SHAPES, familyOf, type FamilyId, type KindId } from "../../../../src/lib/store/catalog.js";
import { fillingListWarnings } from "../../../../src/lib/store/filling-lists.js";
import { RecordReferenceSchema, RecordVersionSchema, type RecordReference } from "../../../../src/lib/store/identity.js";
import { readRecordLinkViolations } from "../../../../src/lib/store/kinds/record-links.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../../../src/lib/store/limits.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import { FAMILY_REGISTRY, KIND_REGISTRY, UNLAID_LIST_KINDS } from "../../../../src/lib/store/registry.js";
import { RemovalRecordSchema } from "../../../../src/lib/store/removal-record.js";
import { projectionRecordPath } from "../../../../src/lib/store/projection/desired-paths.js";
import type { ProjectionRootState } from "../../../../src/lib/store/projection/process-state.js";
import { readProjectionEditRights } from "../../../../src/lib/store/projection/rights.js";
import type { ProjectionViewSelection } from "../../../../src/lib/store/projection/view-selection.js";
import { expandStoredPath } from "../../../../src/lib/store/stored-path.js";
import { classifyStoreAddress } from "../../../../src/lib/store/target-classification.js";
import { ReferenceBackend } from "../../../helpers/store/reference-backend.js";

const uid = "12345678-1234-4234-8234-123456789abc", identity = SlugSchema.parse("andrew");
const withRef = FAMILY_IDS.filter(family => FAMILY_REGISTRY[family].ref !== null);
/** families with a ref of their own, which leaves out the two whose records stand inside another family's */
const holders = withRef.filter(family => "pattern" in (FAMILY_REGISTRY[family].ref ?? {}));
const kindsOf = (family: FamilyId) => (Object.keys(KIND_SHAPES) as KindId[]).filter(kind => familyOf(kind) === family);

function reference(kind: KindId): RecordReference {
  const { owner, key } = KIND_SHAPES[kind];
  return RecordReferenceSchema.parse({ kind, owner: owner === "person" ? { type: owner, name: identity }
    : { type: owner, name: owner === "project" ? "project" : "alpha", uid },
  ...(key === null ? {} : { key: key === "pass" ? { activity: "design", number: 1 } : kind === "personal/document" ? "scratch/note.md" : "extra" }) });
}

/** the family's kinds that a checkout shows as a file without asking which work item is its own */
const laidKinds = (family: FamilyId) => kindsOf(family).filter(kind => KIND_REGISTRY[kind].projection !== "never"
  && !UNLAID_LIST_KINDS.includes(kind) && ["project", "person"].includes(KIND_SHAPES[kind].owner));

function pathOf(kind: KindId): string | null {
  const root = { identity, claim: null, layoutActive: "nested", location: { primary: false } } as Partial<ProjectionRootState> as ProjectionRootState;
  const record: StoreRecord = { reference: reference(kind), content: "", fields: {}, version: RecordVersionSchema.parse("v"), formatVersion: 1, conflicts: [] };
  const selection: ProjectionViewSelection = { kind: "selected", references: [], missingPins: [] };
  return projectionRecordPath(root, record, [], null, selection, () => false);
}

describe.each(holders)("the ref of the %s family", family => {
  const ref = expandStoredPath(reference(kindsOf(family)[0] ?? "project-registry/identity")).ref;
  it("names its metadata as no other family's ref does", () => {
    const names = holders.map(other => expandStoredPath(reference(kindsOf(other)[0] ?? "project-registry/identity")))
      .map(home => home.metadataPath.replace(uid, home.ref));
    expect(new Set(names).size).toBe(holders.length);
  });

  it("is reported when it grows, unless its records end with their work", () => {
    const { growth } = reportHandoffTripwires({ maintenance: { measurements: [{ ref, commits: 1_000_000, diskBytes: 0 }] } });
    expect(growth.map(report => report.ref)).toEqual(FAMILY_REGISTRY[family].retention === "permanent" ? [ref] : []);
  });
});

describe.each(withRef)("a record of the %s family", family => {
  it("stands in one file of a checkout, which leads back to it, and which its owner may edit", async () => {
    for (const kind of laidKinds(family)) {
      const path = pathOf(kind), address = path === null ? null : identifyArcFileAddress(path);
      expect(address && classifyStoreAddress(address)?.kind, kind).toBe(kind);
      expect(await readProjectionEditRights({ store: new ReferenceBackend(), reference: reference(kind), identity, checkout: "unused" }), kind)
        .toMatchObject({ status: "ok", result: { kind: "editable" } });
    }
  });

  it("has the links in its text read from where its file stands", () => {
    for (const kind of laidKinds(family)) {
      const target = ".arc/backlog/planned/topic/draft-topic.md", url = posix.relative(dirname(pathOf(kind) ?? ""), target);
      expect(readRecordLinkViolations(reference(kind), `[x](${url})`), kind).toMatchObject([{ rule: "links.into-projection", key: target }]);
    }
  });

  it("is reported when it is a list of entries that fills up, by a list a person can add to", () => {
    const lists = kindsOf(family).filter(kind => kind !== "work-item/description" && RemovalRecordSchema.shape.list.safeParse(reference(kind)).success);
    for (const kind of lists) {
      expect(fillingListWarnings({ writes: [{ reference: reference(kind), version: RecordVersionSchema.parse("v"), conflicts: [], bytes: PROJECTED_RECORD_MAX_BYTES }] }), kind).toHaveLength(1);
    }
  });
});

it("walks the files that a checkout lays outside any work item", () => {
  expect(withRef.flatMap(laidKinds)).toEqual(expect.arrayContaining(["project-inbox/inbox", "project-vector/direction", "personal/inbox", "user-vector/direction"]));
});
