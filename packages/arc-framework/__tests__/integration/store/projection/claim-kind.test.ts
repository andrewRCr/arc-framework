/** an Errand and a design unit sharing a slug: a checkout whose marker holds no UID tells its own by kind */
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createAdoptionFixture, createErrandAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { overrideEngineStore } from "../../../helpers/store/projection/engine-fixture.js";
import { seedProjection } from "../../../helpers/store/projection/seeded-projection.js";
import { plantRefPrimary } from "../../../helpers/store/ref-primary-plant.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { TransientIdentityRecordSchema } from "../../../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../../../../src/lib/store/identity.js";
import { resolveStoreViewTarget } from "../../../../src/handlers/view-store.js";
import { workItemArtifactPath } from "../../../../src/lib/store/lifecycle-storage.js";
import { workUnitMetaPath } from "../../../../src/lib/store/lifecycle-write.js";
import { commitProjectionIndex, readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { endProjection, startProjection } from "../../../../src/lib/store/projection/engine.js";

const OTHER = "ffffffff-ffff-4fff-8fff-ffffffffff99", ACTIVE = { kind: "active" } as const;
const OWN = ".arc/active/current", UNIT = ".arc/active/in-flight/design-units/alpha", ERRAND = ".arc/active/in-flight/errands/alpha";
const COMMANDS = [["an ordinary command", {}], ["a rebuild", { rebuildProjection: true }]] as const;

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

type Fixture = Pick<Awaited<ReturnType<typeof createErrandAdoptionFixture>>, "f" | "projected">;

async function errandCheckout() {
  const h = await createErrandAdoptionFixture();
  directories.push(h.f.root);
  expect(await command(h)).toEqual([]);
  return h;
}

function markPartialErrand(h: Fixture, slug: string): Promise<void> {
  return writeWorktreeMarker(h.f.root, { spawnedByArc: false, createdFor: { kind: "partial-errand", slug: SlugSchema.parse(slug), claimId: null },
    provisioning: "ready", spawningIdentity: "andrew", createdAt: new Date(0).toISOString() });
}

/** an Errand's folder holding the unit's files too, under an index with nothing left to lay */
async function mixedCheckout() {
  const h = await createErrandAdoptionFixture();
  directories.push(h.f.root);
  const unit = await plantUnit(h), draft = await seed(h.f, recordReferences["work-item/draft"](unit.owner), "# The unit's draft\n");
  await rm(join(h.projected.location.stateDir, "index"));
  await rm(join(h.f.root, OWN), { recursive: true });
  const { location, index } = await seedProjection({ store: h.f.store, checkout: h.f.root, files: [{ reference: h.description.reference, path: h.path },
    { reference: unit, path: `${OWN}/meta-alpha.md` }, { reference: draft.reference, path: `${OWN}/draft-alpha.md` }] });
  await commitProjectionIndex({ location, checkout: h.f.root, index: { ...index, projectedUnder: { ...index.projectedUnder, claim: SlugSchema.parse("alpha") } } });
  expect(await command(h)).toEqual([]);
  expect(await folder(h, OWN)).toEqual(["draft-alpha.md", "errand-alpha.md", "meta-alpha.md"]);
  return { h, unit };
}

/** a design unit's checkout whose marker names it by slug alone */
async function unboundUnitCheckout() {
  const h = await createAdoptionFixture({ placement: ACTIVE, ownLayout: "nested" });
  directories.push(h.f.root);
  await writeWorktreeMarker(h.f.root, { spawnedByArc: false, createdFor: { kind: "work-unit", name: "alpha" },
    spawningIdentity: "andrew", createdAt: new Date(0).toISOString() });
  expect(await command(h)).toEqual([]);
  return h;
}

/** the same slug, taken on another machine before either had synced */
function plantUnit(h: Fixture, owner = "andrew", name = "alpha"): Promise<RecordReference> {
  return plantRefPrimary(h.f, { kind: "work-item/meta", name, uid: OTHER, placement: ACTIVE, content: unitMeta(name, owner) });
}

function unitMeta(name: string, owner: string): string {
  return makeMetaFixture(name, { owner, state: "Active", workClass: "Light", priority: "P3", currentWorkflow: "process-task-loop" });
}

async function plantErrand(h: Fixture): Promise<RecordReference> {
  const errand = await plantRefPrimary(h.f, { kind: "work-item/record", name: "alpha", uid: OTHER, content: JSON.stringify(TransientIdentityRecordSchema.parse({
    version: 3, kind: "errand", purpose: "errand", slug: "alpha", claimId: "b".repeat(32), createdAt: "2026-11-02T00:00:00Z", updatedAt: "2026-11-02T00:00:00Z",
    intent: "Another correction", branch: "chore/alpha", owner: "andrew", origin: "description", originEntry: null, state: "open", savedHead: null, changeRequest: null })) });
  await seed(h.f, recordReferences["work-item/description"](errand.owner), "## Description\n\nThe Errand's own words.\n");
  return errand;
}

/** run one command and return everything it reported */
async function command(h: Fixture, options: { rebuildProjection?: boolean; store?: Store } = {}): Promise<readonly string[]> {
  const input = { checkout: h.f.root, store: h.f.store, ...options };
  expect(await startProjection(input)).toMatchObject({ kind: "ready" });
  await endProjection(input);
  return projectionProcessState().diagnostics.map(each => each.mark.reason);
}

async function update(h: Fixture, reference: RecordReference, edit: (before: string) => string): Promise<void> {
  const read = success(await h.f.store.read({ reference }));
  success(await h.f.store.write({ action: "put", reference, expected: read.version, content: edit(read.content),
    ...(reference.kind === "work-item/meta" ? { placement: ACTIVE } : {}), provenance: { verb: "save", lifecycleAction: "save" } }));
}

async function indexed(h: Fixture) {
  const read = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (read.kind !== "index") throw new Error("The projection index is unreadable");
  return read.index;
}

const file = (h: Fixture, path: string): Promise<string> => readFile(join(h.f.root, path), "utf8");
/** a file's stored content, without the notice an unbound marker writes above it */
const content = async (h: Fixture, path: string): Promise<string> => parseStampedFile(await file(h, path)).content;
const folder = async (h: Fixture, path: string): Promise<string[]> => (await readdir(join(h.f.root, path)).catch(() => [])).sort();
const settled = async (h: Fixture): Promise<void> => { expect((await indexed(h)).state).toBe(success(await h.f.store.version())); };

it("answers for each of two design units sharing a slug with the path its files were laid at", async () => {
  const h = await createAdoptionFixture({ placement: ACTIVE, ownLayout: "nested" });
  directories.push(h.f.root);
  const other = await plantUnit(h);
  expect(await command(h)).toEqual([]);
  for (const [reference, container] of [[h.primary.reference, OWN], [other, UNIT]] as const) {
    expect(await folder(h, container)).toEqual(["meta-alpha.md"]);
    expect(await workUnitMetaPath(h.f.root, success(await h.f.store.read({ reference })))).toBe(`${container}/meta-alpha.md`);
    const { uid } = reference.owner as { uid: string };
    expect(await resolveStoreViewTarget({ cwd: h.f.root, store: h.f.store, slug: uid }))
      .toMatchObject({ status: "resolved", metaPath: join(h.f.root, container, "meta-alpha.md") });
  }
});

describe("an Errand's checkout beside a design unit with its slug", () => {
  it.each(COMMANDS)("lays each in its own folder on %s", async (_name, options) => {
    const h = await errandCheckout(), before = await file(h, h.path), unit = await plantUnit(h);
    await seed(h.f, recordReferences["work-item/draft"](unit.owner), "# The unit's draft\n");
    for (const each of [options, {}, { rebuildProjection: true }]) {
      expect(await command(h, each)).toEqual([]);
      expect(await folder(h, OWN)).toEqual(["errand-alpha.md"]);
      expect(await file(h, h.path)).toBe(before);
      expect(await folder(h, UNIT)).toEqual(["draft-alpha.md", "meta-alpha.md"]);
      await settled(h);
    }
  });

  it("names the unit's files where they were laid", async () => {
    const h = await errandCheckout();
    await plantUnit(h);
    await command(h);
    const path = await workItemArtifactPath(h.f.root, { name: "alpha" }, "meta", ACTIVE, null);
    expect(path).toBe(`${UNIT}/meta-alpha.md`);
    expect(await file(h, path)).toContain("`P3`");
  });

  it("places what either one gains later, and still takes in other work", async () => {
    const h = await errandCheckout(), unit = await plantUnit(h);
    await command(h);
    await seed(h.f, recordReferences["work-item/draft"](unit.owner), "# The unit's draft\n");
    await update(h, h.description.reference, () => "## Description\n\nThe Errand's later words.\n");
    expect(await command(h)).toEqual([]);
    expect(await folder(h, UNIT)).toEqual(["draft-alpha.md", "meta-alpha.md"]);
    expect(await folder(h, OWN)).toEqual(["errand-alpha.md"]);
    expect(await file(h, h.path)).toContain("The Errand's later words.");
    await seed(h.f, recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "beta" })), unitMeta("beta", "andrew"), ACTIVE);
    expect(await command(h)).toEqual([]);
    expect(await folder(h, ".arc/active/in-flight/design-units/beta")).toEqual(["meta-beta.md"]);
    await settled(h);
  });

  it("takes in an edit to the unit's file", async () => {
    const h = await errandCheckout(), unit = await plantUnit(h), draft = await seed(h.f, recordReferences["work-item/draft"](unit.owner), "# The unit's draft\n");
    await command(h);
    await writeFile(join(h.f.root, UNIT, "draft-alpha.md"), `${await file(h, `${UNIT}/draft-alpha.md`)}\nAn edit made here.\n`);
    expect(await command(h)).toEqual([]);
    expect(success(await h.f.store.read({ reference: draft.reference })).content).toContain("An edit made here.");
  });

  it.each(COMMANDS)("leaves out another person's unit on %s", async (_name, options) => {
    const h = await errandCheckout();
    await plantUnit(h, "bob");
    expect(await command(h, options)).toEqual([]);
    expect(await folder(h, OWN)).toEqual(["errand-alpha.md"]);
    expect(await folder(h, UNIT)).toEqual([]);
  });

  it.each([["a rebuild", true], ["the unit's next metadata change", false]])("separates a folder that already mixes them on %s", async (_name, rebuildProjection) => {
    const { h, unit } = await mixedCheckout();
    if (!rebuildProjection) await update(h, unit, content => content.replace("`P3`", "`P2`"));
    expect(await command(h, { rebuildProjection })).toEqual([]);
    expect(await folder(h, OWN)).toEqual(["errand-alpha.md"]);
    expect(await folder(h, UNIT)).toEqual(["draft-alpha.md", "meta-alpha.md"]);
    await settled(h);
  });

  it("takes in a new file for a partial Errand's namesake before that unit's metadata is laid", async () => {
    const h = await createAdoptionFixture();
    directories.push(h.f.root);
    await markPartialErrand(h, "beta");
    expect(await command(h)).toEqual([]);
    const unit = await plantUnit(h, "andrew", "beta"), beta = ".arc/active/in-flight/design-units/beta";
    await mkdir(join(h.f.root, beta), { recursive: true });
    await writeFile(join(h.f.root, beta, "draft-beta.md"), "# A draft written here\n");
    expect(await command(h)).toEqual([]);
    expect(success(await h.f.store.read({ reference: recordReferences["work-item/draft"](unit.owner) })).content).toContain("A draft written here");
    expect(await folder(h, beta)).toEqual(["draft-beta.md", "meta-beta.md"]);
  });

  it.each(COMMANDS)("takes no stored item for a partial Errand's own on %s", async (_name, options) => {
    const h = await createErrandAdoptionFixture({ own: false });
    directories.push(h.f.root);
    await markPartialErrand(h, "alpha");
    await plantUnit(h);
    expect(await command(h, options)).toEqual([]);
    expect(await folder(h, OWN)).toEqual([]);
    expect(await folder(h, ERRAND)).toEqual(["errand-alpha.md"]);
    expect(await folder(h, UNIT)).toEqual(["meta-alpha.md"]);
  });
});

describe("a design unit's checkout with no UID in its marker, beside an Errand with its slug", () => {
  it.each(COMMANDS)("lays each in its own folder on %s", async (_name, options) => {
    const h = await unboundUnitCheckout(), before = await content(h, `${OWN}/meta-alpha.md`);
    await plantErrand(h);
    for (const each of [options, {}, { rebuildProjection: true }]) {
      expect(await command(h, each)).toEqual([]);
      expect(await folder(h, OWN)).toEqual(["meta-alpha.md"]);
      expect(await content(h, `${OWN}/meta-alpha.md`)).toBe(before);
      expect(await folder(h, ERRAND)).toEqual(["errand-alpha.md"]);
      await settled(h);
    }
  });

  it("keeps the Errand out of its folder while its own metadata cannot be listed", async () => {
    const h = await unboundUnitCheckout(), before = await content(h, `${OWN}/meta-alpha.md`), own = h.primary.reference.owner;
    await plantErrand(h);
    const store = overrideEngineStore(h.f.store, { list: async input => {
      const listing = await h.f.store.list(input);
      return listing.status === "ok" && listing.result.status === "complete" ? { ...listing, result: { ...listing.result, missed: true,
        records: listing.result.records.filter(({ reference }) => own.type === "person" || reference.owner.type === "person" || reference.owner.uid !== own.uid) } } : listing;
    } });
    await command(h, { rebuildProjection: true, store });
    expect(await folder(h, OWN)).toEqual(["meta-alpha.md"]);
    expect(await content(h, `${OWN}/meta-alpha.md`)).toBe(before);
    expect(await command(h)).toEqual([]);
    expect(await folder(h, OWN)).toEqual(["meta-alpha.md"]);
    expect(await folder(h, ERRAND)).toEqual(["errand-alpha.md"]);
  });
});
