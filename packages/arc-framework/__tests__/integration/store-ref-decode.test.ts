import { describe, expect, it } from "vitest";
import { OwnerIdentitySchema, RecordReferenceSchema, type RecordReference } from "../../src/lib/store/identity.js";
import { KIND_REGISTRY, type KindDefinition } from "../../src/lib/store/registry.js";
import { canonicalize } from "../../src/lib/kernel/canonical/canonical-json.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { plantRef, type PlantTreeEntry } from "../helpers/store/ref-plant.js";
import { inRepoContent } from "../helpers/store/in-repo-fixture.js";
import { createReferenceFixture } from "../helpers/store/reference-fixture.js";
import { writeRoutingReceipt } from "../../src/lib/store/kinds/routing-receipt.js";
import { writeCutMapRecord } from "../../src/lib/store/kinds/cut-map/index.js";
import { writeAutonomyGrant, writeEntryGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import { wholeEntryGrant, wholeGrant } from "../fixtures/autonomy-grant.js";
import { cutMapFixture, rebindCutFixture } from "../fixtures/decompose-v4.js";
import { storedCutMapFixture } from "../fixtures/stored-cut-map.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { candidateRecordFixture } from "../fixtures/review-candidate.js";
import { boundaryV2Fixture } from "../fixtures/review-boundary.js";
import { reviewEvidenceFixture } from "../fixtures/review-evidence.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { terminusDecision } from "../fixtures/review-decision.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { reviewOutcomeKey } from "../../src/lib/store/kinds/review/outcome/key.js";
import { reviewOutcomeResultDigest } from "../../src/lib/store/kinds/review/outcome/result.js";
import { ReviewEvidenceRootSelectionSchema } from "../../src/lib/store/kinds/review/evidence-root-selection/schema.js";
import { reviewEvidenceRootSelectionKey } from "../../src/lib/store/kinds/review/evidence-root-selection/key.js";

const uid = "12345678-1234-4234-8234-123456789abc";
const retiredUid = "abcdef12-1234-4234-8234-123456789abc";
const owner = { type: "work-item", name: "alpha", uid } as const;
const launchId = "ab49e5a0-7261-40c4-8bef-6957d3b142b0";
const rootSelection = rootSelectionContent();
const REVIEW_CONTENT: Partial<Record<RecordReference["kind"], () => unknown>> = {
  "review/candidate": () => candidateRecordFixture().record, "review/integration-boundary": () => boundaryV2Fixture(),
  "review/evidence": () => reviewEvidenceFixture(), "review/outcome": () => localOutcome(),
  "review/decision": terminusDecision, "review/adversarial-pass": () => adversarialPassFixture(),
  "review/evidence-root-selection": () => rootSelection,
  "review/launch": () => ({
    schemaVersion: 1, id: launchId, repositoryId: "34567890-1234-4234-8234-123456789abc",
    recordedAt: "2026-11-03T10:00:00Z",
    binding: { kind: "singleton", singleton: { workUnit: owner.name, uid, headSha: "a".repeat(40) } },
    artifacts: { design: [{ part: "spec", version: "spec-version" }], taskList: "task-list-version" },
    criteria: [],
  }),
};
function rootSelectionContent() {
  const outcome = ReviewOutcomeSchema.parse(localOutcome({ outcome: "findings", findings: [{ findingId: "finding-1",
    severity: "major", locus: "src/main.ts:1", evidenceUrlOrId: "finding:1", sourceOrdinal: 1 }] }));
  const roots = (["fix", "defer"] as const)
    .map(disposition => reviewEvidenceFixture(outcome, disposition).dispositionSet.dispositionSetId).sort();
  return ReviewEvidenceRootSelectionSchema.parse({ schemaVersion: 1, producerId: outcome.attemptId,
    outcomeKey: reviewOutcomeKey(outcome), resultDigest: reviewOutcomeResultDigest(outcome), roots, selectedRoot: roots[0],
    decidedBy: "andrew", decidedAt: "2026-11-03T10:00:00Z", reason: "Retain the selected response in the raw codec fixture." });
}
function machineContent(reference: RecordReference): string | undefined {
  if (reference.kind === "work-item/cut-map") {
    const map = cutMapFixture();
    map.machine.origin = { slug: SlugSchema.parse(reference.owner.name), uid };
    rebindCutFixture(map);
    return writeCutMapRecord(storedCutMapFixture(map));
  }
  if (reference.kind === "work-item/autonomy-grant") return writeAutonomyGrant(wholeGrant());
  if (reference.kind === "personal/autonomy-grant") return writeEntryGrant(wholeEntryGrant());
  const review = REVIEW_CONTENT[reference.kind];
  if (review) return JSON.stringify(review());
  if (reference.kind.endsWith("/routing-receipt")) return writeRoutingReceipt({ entryId: "12345678",
    source: null, destination: { list: reference.kind === "personal/routing-receipt" ? "personal/inbox" : "project-inbox/inbox",
      ...(reference.owner.type === "person" ? { identity: reference.owner.name } : {}) }, time: "2026-01-01T00:00:00Z" });
  return undefined;
}
const metadata = { formatVersion: 1, slug: "alpha", formats: {},
  primary: { role: "work-item/meta", placement: { kind: "active" } } };

describe.each(["files", "reftable"] as const)("registered ref decode (%s)", (format) => {
  it("round-trips every registered ref home through read and list", async () => {
    const f = await createRefReadFixture(format);
    const referenceFixture = createReferenceFixture();
    const groups = new Map<string, Map<string, PlantTreeEntry>>();
    const references: RecordReference[] = [];
    const expected: { kind: string; key?: unknown; owner: { type: string; name: string; uid?: string } }[] = [];
    for (const kind of Object.values(KIND_REGISTRY).filter((kind) => kind.ref)) {
      const origin = kind.family === "lineage";
      const errand = kind.id === "work-item/record";
      const recordOwner = kind.owner === "person" ? { type: "person", name: "andrew" }
        : kind.owner === "project" ? { type: "project", name: "project" }
          : { type: kind.owner, name: origin ? "retired" : errand ? "errand" : "alpha",
            uid: origin ? retiredUid : errand ? "23456789-1234-4234-8234-123456789abc"
              : kind.owner === "cohort" ? "56789012-1234-4234-8234-123456789abc" : uid };
      const key = kind.id === "review/evidence-root-selection" ? reviewEvidenceRootSelectionKey(OwnerIdentitySchema.parse(owner), rootSelection.producerId)
        : kind.id === "review/launch" ? launchId
          : kind.key === "pass" ? { activity: "design", number: 2 } : kind.id === "claims/groom" ? "groom-one"
        : kind.id === "personal/document" ? "extra.svg" : "one";
      const reference = RecordReferenceSchema.parse({ owner: recordOwner, kind: kind.id, ...(kind.key === null ? {} : { key }) });
      references.push(reference);
      expected.push({ kind: kind.id, ...(kind.key === null ? {} : { key }), owner: {
        type: recordOwner.type, name: recordOwner.name, ...("uid" in recordOwner ? { uid: recordOwner.uid } : {}),
      } });
      const home = expandStoredPath(reference);
      let entries = groups.get(home.ref);
      if (!entries) { entries = new Map(); groups.set(home.ref, entries); }
      const groupMetadata = { formatVersion: 1, formats: {}, ...(kind.owner === "cohort" ? { slug: "alpha" }
        : home.ref.startsWith("refs/arc/work/") ? { slug: recordOwner.name, primary: {
          role: errand ? "work-item/record" : "work-item/meta", placement: { kind: "active" } } }
          : home.ref === "refs/arc/project/registry" ? { lineage: { [retiredUid]: "retired" } } : {}) };
      entries.set(home.metadataPath, { path: home.metadataPath, content: canonicalize(groupMetadata) });
      const producer = PRODUCTION_REGISTRATIONS.some((registration) => registration.kind === kind.id)
        || kind.id === "review/candidate" || kind.id === "review/integration-boundary" || kind.family === "claims";
      const content = kind.id === "project-registry/identity" ? canonicalize({ projectId: "34567890-1234-4234-8234-123456789abc" })
        : machineContent(reference) ?? (producer && !kind.id.endsWith("/conflict-record") ? inRepoContent(reference) : referenceFixture.content(reference));
      entries.set(home.path, { path: home.path, content });
    }
    for (const [ref, entries] of groups) await plantRef(f.root, ref, [...entries.values()]);
    const reads = await Promise.allSettled(references.map((reference) => f.store.read({ reference })));
    const decoded = reads.map((result) => result.status === "fulfilled" && result.value.status === "ok" ? result.value.result.reference : result);
    expect(decoded).toMatchObject(expected);
    for (const family of new Set(references.map((reference) => KIND_REGISTRY[reference.kind].family))) {
      const listed = await f.store.list({ family });
      expect(listed, family).toMatchObject({ status: "ok", result: { status: "complete", diagnostics: [], missed: false } });
      if (listed.status !== "ok" || listed.result.status !== "complete") throw new Error("No complete listing");
      expect(listed.result.records.map((record) => record.reference.kind).sort()).toEqual(
        references.filter((reference) => KIND_REGISTRY[reference.kind].family === family).map((reference) => reference.kind).sort());
    }
  });
  it("keeps paired spec halves and hyphenated companion names distinct", async () => {
    const f = await createRefReadFixture(format);
    await plantRef(f.root, `refs/arc/work/${uid}`, [{ path: `metadata-${uid}.json`, content: canonicalize(metadata) },
      ...["spec-alpha-prd.md", "spec-alpha-rfc.md", "notes-extra-alpha.md"].map((path) => ({ path, content: "design" }))]);
    const listed = await f.store.list({ family: "work-item" });
    expect(listed).toMatchObject({ status: "ok", result: { status: "complete", records: expect.arrayContaining([
      expect.objectContaining({ reference: expect.objectContaining({ kind: "work-item/companion", key: "spec-prd" }) }),
      expect.objectContaining({ reference: expect.objectContaining({ kind: "work-item/companion", key: "spec-rfc" }) }),
      expect.objectContaining({ reference: expect.objectContaining({ kind: "work-item/companion", key: "notes-extra" }) }),
    ]), diagnostics: [], missed: false } });
    for (const key of ["spec-prd", "spec-rfc", "notes-extra"]) expect(await f.store.read({
      reference: RecordReferenceSchema.parse({ owner, kind: "work-item/companion", key }),
    })).toMatchObject({ status: "ok", result: { content: "design" } });
  });
  it("diagnoses fixed forms naming another slug or UID beside valid records", async () => {
    const f = await createRefReadFixture(format);
    const bad = ["meta-beta.md", `errand-${retiredUid}.json`, `review/candidate-${retiredUid}.json`];
    await plantRef(f.root, `refs/arc/work/${uid}`, [{ path: `metadata-${uid}.json`, content: canonicalize(metadata) },
      { path: "extra-alpha.md", content: "kept" }, ...bad.map((path) => ({ path, content: "{}" }))]);
    const listed = await f.store.list({ family: "work-item" });
    expect(listed).toMatchObject({ status: "ok", result: { status: "complete", records: [expect.objectContaining({ content: "kept" })],
      diagnostics: expect.arrayContaining(bad.map((key) => expect.objectContaining({ key, kind: "key-mismatch" }))), missed: true } });
  });
  it("diagnoses a personal path naming another person beside valid records", async () => {
    const f = await createRefReadFixture(format);
    await plantRef(f.root, "refs/arc/user/andrew/personal", [
      { path: "andrew/metadata-andrew.json", content: canonicalize({ formatVersion: 1, formats: {} }) },
      { path: "andrew/extra.txt.andrew", content: "kept" }, { path: "bea/extra.txt.bea", content: "wrong owner" },
    ]);
    expect(await f.store.list({ family: "personal" })).toMatchObject({ status: "ok", result: { status: "complete",
      records: [expect.objectContaining({ content: "kept" })],
      diagnostics: [expect.objectContaining({ key: "bea/extra.txt.bea", kind: "key-mismatch" })], missed: true } });
  });
  it.each([
    ["bea/work/SESSION-NOTES.md.bea", ["personal/document", "personal/session-context"]],
    ["bea/work/deeper/SESSION-NOTES.md.bea", ["personal/document", "personal/session-context"]],
    ["andrew/errand-queue-bea.md.andrew", ["personal/document", "personal/errand-queue"]],
  ] as const)("reports another person's %s to each kind whose path form it fits", async (key, kinds) => {
    const f = await createRefReadFixture(format);
    await plantRef(f.root, "refs/arc/user/andrew/personal", [
      { path: "andrew/metadata-andrew.json", content: canonicalize({ formatVersion: 1, formats: {} }) }, { path: key, content: "wrong owner" },
    ]);
    for (const kind of kinds) {
      expect(await f.store.list({ family: "personal", kind })).toMatchObject({ status: "ok",
        result: { status: "complete", diagnostics: [expect.objectContaining({ key, kind: "key-mismatch" })], missed: true } });
    }
    expect(await f.store.list({ family: "personal", kind: "personal/inbox" })).toMatchObject({ status: "ok", result: { status: "absent" } });
  });
  it("keeps raw companions while diagnosing unknown review and reserved subtree paths", async () => {
    const f = await createRefReadFixture(format);
    const valid = ["diagram.svg", "sub/notes.md", "README-alpha.md", "lineage/note.svg"];
    const bad = ["review/unknown.json", "conflicts/notes.md", "receipts/notes.md"];
    await plantRef(f.root, `refs/arc/work/${uid}`, [{ path: `metadata-${uid}.json`, content: canonicalize(metadata) },
      ...valid.map((path) => ({ path, content: "kept" })), ...bad.map((path) => ({ path, content: "{}" }))]);
    const listed = await f.store.list({ family: "work-item" });
    expect(listed).toMatchObject({ status: "ok", result: { status: "complete", records: expect.arrayContaining(valid.map((key) =>
      expect.objectContaining({ reference: expect.objectContaining({ kind: "work-item/companion", key }) }))),
      diagnostics: expect.arrayContaining(bad.map((key) => expect.objectContaining({ key, kind: "malformed" }))), missed: true } });
    if (listed.status !== "ok" || listed.result.status !== "complete") throw new Error("No listing");
    expect(listed.result.records).toHaveLength(valid.length);
  });
  it("diagnoses a root review file that cannot encode a companion reference", async () => {
    const f = await createRefReadFixture(format);
    await plantRef(f.root, `refs/arc/work/${uid}`, [{ path: `metadata-${uid}.json`, content: canonicalize(metadata) },
      { path: "review", content: "invalid" }, { path: "extra-alpha.md", content: "kept" }]);
    expect(await f.store.list({ family: "work-item" })).toMatchObject({ status: "ok", result: { status: "complete",
      records: [expect.objectContaining({ content: "kept" })],
      diagnostics: [expect.objectContaining({ key: "review", kind: "malformed" })], missed: true } });
  });
  it("diagnoses an unregistered cohort path instead of turning it into a companion", async () => {
    const f = await createRefReadFixture(format);
    await plantRef(f.root, `refs/arc/cohort/${uid}`, [{ path: `metadata-${uid}.json`, content: canonicalize({ formatVersion: 1, slug: "alpha", formats: {} }) },
      { path: "cohort-alpha.md", content: "# Cohort\n" }, { path: "diagram.svg", content: "unknown" }]);
    expect(await f.store.list({ family: "cohort" })).toMatchObject({ status: "ok", result: { status: "complete",
      records: [expect.objectContaining({ reference: expect.objectContaining({ kind: "cohort/document" }) })],
      diagnostics: [expect.objectContaining({ key: "diagram.svg", kind: "malformed" })], missed: true } });
  });
  it("rejects control characters, multi-segment IDs, and reserved role keys", async () => {
    const f = await createRefReadFixture(format);
    const workPaths = ["sub/bad\nnotes.md", "cohort-alpha.md", `review/evidence-bad/key-${uid}.json`,
      `review/adversarial-pass-bad/act-2-${uid}.json`];
    await plantRef(f.root, `refs/arc/work/${uid}`, [{ path: `metadata-${uid}.json`, content: canonicalize(metadata) },
      { path: "extra-alpha.md", content: "kept" }, ...workPaths.map((path) => ({ path, content: "{}" }))]);
    expect(await f.store.list({ family: "work-item" })).toMatchObject({ status: "ok", result: { status: "complete",
      records: [expect.objectContaining({ content: "kept" })], diagnostics: expect.arrayContaining(workPaths.map((key) =>
        expect.objectContaining({ key, kind: "malformed" }))), missed: true } });
  });
  it("rejects derived and machine-local personal keys while keeping nested status documents", async () => {
    const f = await createRefReadFixture(format);
    const personalPaths = ["andrew/STATUS.USER.md.andrew", "andrew/.internal/note.txt.andrew", "andrew/work/.internal/note.txt.andrew",
      "andrew/conflicts/note.txt.andrew", "andrew/receipts/note.txt.andrew"];
    await plantRef(f.root, "refs/arc/user/andrew/personal", [
      { path: "andrew/metadata-andrew.json", content: canonicalize({ formatVersion: 1, formats: {} }) },
      { path: "andrew/scratch/STATUS.USER.md.andrew", content: "kept" }, ...personalPaths.map((path) => ({ path, content: "{}" })),
    ]);
    expect(await f.store.list({ family: "personal" })).toMatchObject({ status: "ok", result: { status: "complete",
      records: [expect.objectContaining({ content: "kept" })], diagnostics: expect.arrayContaining(personalPaths.map((key) =>
        expect.objectContaining({ key, kind: "malformed" }))), missed: true } });
  });
});

type PathOwner = { type: string; name: string; uid?: string };
const PATH_OWNERS: Partial<Record<KindDefinition["owner"], readonly [PathOwner, PathOwner]>> = {
  "work-item": [owner, { type: "work-item", name: "beta", uid: retiredUid }],
  cohort: [{ type: "cohort", name: "alpha", uid }, { type: "cohort", name: "beta", uid: retiredUid }],
  person: [{ type: "person", name: "andrew" }, { type: "person", name: "bea" }],
};
const PATH_KEYS = ["design", "meta", "nested/design", "SESSION-NOTES.md", "nested/SESSION-NOTES.md", "errand-queue-bea.md"];

/** a kind's stored form with each owner coordinate taken from the owner picked for its position */
function fillOwners(kind: KindDefinition, pick: (position: number) => PathOwner): string {
  let position = 0;
  return (kind.ref?.path ?? "").replace(/<(slug|uid|person)>/gu, (_token, coordinate: string) => {
    const named = pick(position++);
    return coordinate === "uid" ? named.uid ?? "" : named.name;
  });
}
/** whether the holder's record of this kind would be stored at the path */
function storesAt(kind: KindDefinition, holder: PathOwner, path: string): boolean {
  const [before = "", after] = fillOwners(kind, () => holder).split("<key>");
  if (after === undefined) return path === before;
  const reference = RecordReferenceSchema.safeParse({ owner: holder, kind: kind.id, key: path.slice(before.length, -after.length) });
  return reference.success && expandStoredPath(reference.data).path === path;
}
it("reports every wrong-owner path to each kind that could hold it", async () => {
  const f = await createRefReadFixture("files");
  const groups = new Map<string, { metadata: PlantTreeEntry; owners: readonly [PathOwner, PathOwner]; kinds: KindDefinition[]; paths: Set<string> }>();
  for (const kind of Object.values(KIND_REGISTRY)) {
    const owners = PATH_OWNERS[kind.owner];
    if (!kind.ref || !owners || kind.family === "lineage") continue;
    const [own, other] = owners;
    const home = expandStoredPath(RecordReferenceSchema.parse({ owner: own, kind: kind.id,
      ...(kind.key === null ? {} : { key: kind.key === "pass" ? { activity: "design", number: 2 } : "design" }) }));
    const content = canonicalize(kind.owner === "work-item" ? metadata : { formatVersion: 1, formats: {}, ...(kind.owner === "cohort" ? { slug: "alpha" } : {}) });
    const group = groups.get(home.ref) ?? { metadata: { path: home.metadataPath, content }, owners, kinds: [], paths: new Set<string>() };
    groups.set(home.ref, group);
    group.kinds.push(kind);
    const coordinates = kind.ref.path.match(/<(?:slug|uid|person)>/gu)?.length ?? 0;
    for (let wrong = 1; wrong < 2 ** coordinates; wrong += 1) for (const key of PATH_KEYS) {
      group.paths.add(fillOwners(kind, position => wrong & 1 << position ? other : own).replace("<key>", key));
    }
  }
  for (const [ref, { metadata: ownerMetadata, owners, kinds, paths }] of groups) {
    await plantRef(f.root, ref, [ownerMetadata, ...[...paths].map(path => ({ path, content: "wrong owner" }))]);
    const mismatched = async (family: KindDefinition["family"], kind?: KindDefinition["id"]): Promise<string[]> => {
      const listed = await f.store.list({ family, ...(kind ? { kind } : {}) });
      if (listed.status !== "ok" || listed.result.status === "unreadable") throw new Error(`No ${kind ?? family} listing`);
      return listed.result.status === "absent" ? [] : listed.result.diagnostics.filter(entry => entry.kind === "key-mismatch").map(entry => entry.key);
    };
    const reported = (await Promise.all([...new Set(kinds.map(kind => kind.family))].map(family => mismatched(family)))).flat();
    expect(reported, ref).not.toEqual([]);
    for (const kind of kinds) {
      const holdable = reported.filter(path => owners.some(holder => storesAt(kind, holder, path)));
      expect(await mismatched(kind.family, kind.id), kind.id).toEqual(expect.arrayContaining(holdable));
    }
  }
});
